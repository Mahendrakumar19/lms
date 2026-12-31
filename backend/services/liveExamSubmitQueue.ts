import { timed } from '../config/requestTiming';

export class LiveExamSubmitBusy extends Error {
  constructor() {
    super('Submission service is busy. Retry to confirm your submission.');
  }
}

export class LiveExamSubmitQueue {
  private active = 0;
  private waiting = new Map<symbol, () => void>();

  constructor(private concurrency: number, private capacity: number, private waitMs: number) {}

  async run<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
    await timed('submitQueueWait', () => this.acquire(signal));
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
    if (this.waiting.size >= this.capacity) throw new LiveExamSubmitBusy();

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
        reject(new LiveExamSubmitBusy());
      }, this.waitMs);
      signal.addEventListener('abort', abort, { once: true });
      this.waiting.set(key, () => { cleanup(); resolve(); });
    });
  }
}
