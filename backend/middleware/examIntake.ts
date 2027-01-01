import { AsyncResource } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';

const starts = /^\/api\/exams\/modules\/[^/]+\/sessions\/[^/]+\/conduct\/?$/i;
const autosaves = /^\/api\/exams\/live\/[^/]+\/answers\/?$/i;
const submits = /^\/api\/exams\/live\/[^/]+\/submit\/?$/i;
const submitTimes = new WeakMap<Request, Date>();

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
    const isSubmit = req.method === 'POST' && submits.test(req.path);
    const isStart = req.method === 'POST' && starts.test(req.path);
    const isAutosave = req.method === 'PUT' && autosaves.test(req.path);
    if (!isSubmit && !isStart && !isAutosave) return next();
    if (res.destroyed) return;
    if (waiting.size >= waitingLimit) {
      res.setHeader('Retry-After', '2');
      res.status(503).json({ success: false, code: 'EXAM_INTAKE_BUSY', error: 'Exam service is busy. Please retry.' });
      return;
    }
    if (isSubmit) submitTimes.set(req, new Date());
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
