import { AsyncResource } from 'node:async_hooks';
import { raw, type NextFunction, type Request, type RequestHandler, type Response } from 'express';

const starts = /^\/api\/exams\/modules\/[^/]+\/sessions\/[^/]+\/conduct\/?$/i;
const autosaves = /^\/api\/exams\/live\/[^/]+\/answers\/?$/i;
const submits = /^\/api\/exams\/live\/[^/]+\/submit\/?$/i;
const utf8Json = /^application\/json(?:\s*;\s*charset\s*=\s*(?:"utf-8"|utf-8))?\s*$/i;
const submitTimes = new WeakMap<Request, Date>();

function examPhase(req: Request) {
  if (req.method === 'POST' && submits.test(req.path)) return 'submit';
  if (req.method === 'POST' && starts.test(req.path)) return 'start';
  if (req.method === 'PUT' && autosaves.test(req.path)) return 'save';
}

export class ExamBodyError extends Error {
  readonly status = 400;
  constructor() { super('Invalid exam JSON body.'); }
}

/** Keep answer drafts as bytes until the request gets a database slot. */
export function createExamBodyParser(json: RequestHandler, limit: number, byteBudget = 128 * 1024 * 1024): RequestHandler {
  const read = raw({ type: () => true, limit, inflate: false });
  let pendingBytes = 0;
  return (req, res, next) => {
    const length = Number(req.headers['content-length']);
    const phase = examPhase(req);
    if ((phase !== 'save' && phase !== 'submit') || !utf8Json.test(req.headers['content-type'] ?? '') ||
        (req.headers['content-encoding'] && req.headers['content-encoding'].toLowerCase() !== 'identity') ||
        !Number.isSafeInteger(length) || length <= 0 || length > limit) {
      json(req, res, next);
      return;
    }
    if (pendingBytes + length > byteBudget) {
      res.setHeader('Retry-After', '2');
      res.status(503).json({ success: false, code: 'EXAM_INTAKE_BUSY', error: 'Exam service is busy. Please retry.' });
      return;
    }
    pendingBytes += length;
    function release() {
      pendingBytes -= length;
      res.off('close', release);
      res.off('finish', release);
    }
    res.once('close', release);
    res.once('finish', release);
    read(req, res, next);
  };
}

export function decodeExamBody(req: Request): unknown {
  if (!Buffer.isBuffer(req.body)) return req.body;
  const body = req.body.toString('utf8').replace(/^\uFEFF/, '');
  try {
    if (body && !/^[\x20\x09\x0a\x0d]*[\[{]/.test(body)) throw new SyntaxError();
    req.body = body ? JSON.parse(body) : {};
    return req.body;
  } catch {
    throw new ExamBodyError();
  }
}

export function examSubmitReceivedAt(req: Request): Date {
  return submitTimes.get(req) ?? new Date();
}

/** Yield between bounded batches of parsed exam requests so HTTP sockets keep draining. */
export function createExamIntake(waitingLimit = 8192, batchSize = 48) {
  const waiting = new Map<Response, () => void>();
  let draining = false;

  function drain() {
    for (let index = 0; index < batchSize && waiting.size; index++) {
      const [response, resume] = waiting.entries().next().value!;
      waiting.delete(response);
      resume();
    }
    if (waiting.size) setImmediate(drain);
    else draining = false;
  }

  return (req: Request, res: Response, next: NextFunction) => {
    const phase = examPhase(req);
    if (!phase) return next();
    if (res.destroyed) return;
    if (waiting.size >= waitingLimit) {
      res.setHeader('Retry-After', '2');
      res.status(503).json({ success: false, code: 'EXAM_INTAKE_BUSY', error: 'Exam service is busy. Please retry.' });
      return;
    }
    if (phase === 'submit') submitTimes.set(req, new Date());
    const disconnect = () => waiting.delete(res);
    res.once('close', disconnect);
    waiting.set(res, AsyncResource.bind(() => {
      res.off('close', disconnect);
      if (!res.destroyed) next();
    }, 'ExamIntake'));
    if (!draining) {
      draining = true;
      setImmediate(drain);
    }
  };
}
