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

/** Bound downstream work as well as the number of requests released per event-loop turn. */
export function createExamIntake(waitingLimit = 8192, batchSize = 48, inFlightLimit = 192) {
  const waiting = new Map<Response, () => void>();
  let draining = false;
  let active = 0;

  function scheduleDrain() {
    if (draining || !waiting.size || active >= inFlightLimit) return;
    draining = true;
    setImmediate(drain);
  }

  function drain() {
    for (let index = 0; index < batchSize && waiting.size && active < inFlightLimit; index++) {
      const [response, resume] = waiting.entries().next().value!;
      waiting.delete(response);
      resume();
    }
    draining = false;
    scheduleDrain();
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
    let admitted = false;
    const release = () => {
      waiting.delete(res);
      res.off('close', release);
      res.off('finish', release);
      if (admitted) {
        admitted = false;
        active--;
        scheduleDrain();
      }
    };
    res.once('close', release);
    waiting.set(res, AsyncResource.bind(() => {
      if (res.destroyed) {
        release();
        return;
      }
      admitted = true;
      active++;
      res.once('finish', release);
      // A completed response can still wait behind a previous HTTP/1 response
      // on the socket. Release the work slot when the application ends it.
      const end = res.end;
      if (typeof end === 'function') {
        res.end = function (this: Response, ...args: Parameters<Response['end']>) {
          try {
            return end.apply(this, args);
          } finally {
            release();
          }
        } as Response['end'];
      }
      next();
    }, 'ExamIntake'));
    scheduleDrain();
  };
}
