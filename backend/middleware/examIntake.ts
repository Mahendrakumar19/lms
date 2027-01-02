import { AsyncResource } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';
import { finished } from 'node:stream';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

const starts = /^\/api\/exams\/modules\/[^/]+\/sessions\/[^/]+\/conduct\/?$/i;
const autosaves = /^\/api\/exams\/live\/[^/]+\/answers\/?$/i;
const submits = /^\/api\/exams\/live\/[^/]+\/submit\/?$/i;
const utf8Json = /^application\/json(?:\s*;\s*charset\s*=\s*(?:"utf-8"|utf-8))?\s*$/i;
const submitTimes = new WeakMap<Request, Date>();
const phaseKey = Symbol('examPhase');
type ExamPhase = 'start' | 'save' | 'submit';
type ExamRequest = Request & { [phaseKey]?: ExamPhase | null };

function classifyExamPhase(req: Request): ExamPhase | null {
  if (req.method === 'POST' && submits.test(req.path)) return 'submit';
  if (req.method === 'POST' && starts.test(req.path)) return 'start';
  if (req.method === 'PUT' && autosaves.test(req.path)) return 'save';
  return null;
}

export class ExamBodyError extends Error {
  readonly status = 400;
  constructor() { super('Invalid exam JSON body.'); }
}

/** Keep answer drafts as bytes until the request gets a database slot. */
export function createExamBodyParser(json: RequestHandler, limit: number, byteBudget = 128 * 1024 * 1024): RequestHandler {
  let pendingBytes = 0;
  return (req: ExamRequest, res, next) => {
    const length = Number(req.headers['content-length']);
    const phase = req[phaseKey] = classifyExamPhase(req);
    if ((phase !== 'save' && phase !== 'submit') || !utf8Json.test(req.headers['content-type'] ?? '') ||
        (req.headers['content-encoding'] && req.headers['content-encoding'].toLowerCase() !== 'identity') ||
        req.headers['transfer-encoding'] || !Number.isSafeInteger(length) || length <= 0 || length > limit) {
      json(req, res, next);
      return;
    }
    if (pendingBytes + length > byteBudget) {
      res.setHeader('Retry-After', '2');
      res.status(503).json({ success: false, code: 'EXAM_INTAKE_BUSY', error: 'Exam service is busy. Please retry.' });
      return;
    }
    if (res.destroyed) return;
    pendingBytes += length;
    function release() {
      pendingBytes -= length;
      res.off('close', release);
      res.off('finish', release);
    }
    res.once('close', release);
    res.once('finish', release);
    // Copy directly into the reserved buffer instead of retaining chunks and
    // allocating another buffer to concatenate them at end of stream.
    let bytes: Buffer | undefined = Buffer.allocUnsafe(length);
    let received = 0;
    const collect = (chunk: Buffer) => {
      if (bytes && Buffer.isBuffer(chunk) && received + chunk.length <= length) {
        chunk.copy(bytes, received);
        received += chunk.length;
      } else {
        bytes = undefined;
      }
    };
    finished(req, { readable: true, writable: false }, error => {
      req.off('data', collect);
      const body = bytes;
      bytes = undefined;
      if (res.destroyed) return;
      if (error || !body || received !== length) {
        next(new ExamBodyError());
        return;
      }
      req.body = body;
      next();
    });
    req.on('data', collect);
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
  let cursor: IterableIterator<[Response, () => void]> | undefined;
  let draining = false;
  let active = 0;

  function scheduleDrain() {
    if (draining || !waiting.size || active >= inFlightLimit) return;
    draining = true;
    setImmediate(drain);
  }

  function drain() {
    // Reuse the FIFO cursor across batches. A new Map iterator for each
    // request repeatedly scans entries deleted earlier in the same burst.
    cursor ??= waiting.entries();
    const deadline = performance.now() + 2;
    for (let index = 0; index < batchSize && waiting.size && active < inFlightLimit; index++) {
      const [response, resume] = cursor.next().value!;
      waiting.delete(response);
      resume();
      // Give incoming HTTP reads a turn even if synchronous route work is expensive.
      if (performance.now() >= deadline) break;
    }
    if (!waiting.size) cursor = undefined;
    draining = false;
    scheduleDrain();
  }

  return (req: ExamRequest, res: Response, next: NextFunction) => {
    const phase = req[phaseKey] === undefined ? classifyExamPhase(req) : req[phaseKey];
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
      if (!waiting.size && !draining) cursor = undefined;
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
