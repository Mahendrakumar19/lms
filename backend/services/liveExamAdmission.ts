import { timed } from '../config/requestTiming';
import { pool, withDatabaseConnection } from '../config/database';
import type { Response } from 'express';

export class LiveExamBusy extends Error {
  constructor() {
    super('Exam service is busy. Please retry.');
  }
}

export class LiveExamQueue {
  private active = 0;
  private waiting = new Map<symbol, () => void>();

  constructor(private concurrency: number, private capacity: number, private waitMs: number) {}

  async run<T>(signal: AbortSignal, work: () => Promise<T>, timing = 'submitQueueWait'): Promise<T> {
    await timed(timing, () => this.acquire(signal));
    try {
      signal.throwIfAborted();
      return await work();
    } finally {
      const next = this.waiting.values().next();
      if (next.done) this.active--;
      else next.value();
    }
  }

  private async acquire(signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    if (this.active < this.concurrency) {
      this.active++;
      return;
    }
    if (this.waiting.size >= this.capacity) throw new LiveExamBusy();

    return new Promise((resolve, reject) => {
      const key = Symbol();
      const cleanup = () => {
        this.waiting.delete(key);
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
      };
      const abort = () => {
        cleanup();
        reject(signal.reason);
      };
      const timeout = setTimeout(() => {
        cleanup();
        reject(new LiveExamBusy());
      }, this.waitMs);
      signal.addEventListener('abort', abort, { once: true });
      this.waiting.set(key, () => { cleanup(); resolve(); });
    });
  }
}

// Start, autosave and submit share a budget and leave connections for other traffic.
const examQueue = new LiveExamQueue(Math.max(1, Math.floor(pool.options.max * 2 / 3)), 8192, 45000);

export async function withLiveExamAdmission<T>(res: Response, phase: 'start' | 'save' | 'submit', work: () => Promise<T>): Promise<T> {
  const disconnected = new AbortController();
  const abort = () => disconnected.abort();
  res.once('close', abort);
  try {
    if (res.destroyed) abort();
    return await examQueue.run(disconnected.signal, () => withDatabaseConnection(work, disconnected.signal), `${phase}QueueWait`);
  } finally {
    res.off('close', abort);
  }
}
