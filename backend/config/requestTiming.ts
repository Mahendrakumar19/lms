import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';

export const requestTiming = new AsyncLocalStorage<Record<string, number>>();

export async function timed<T>(label: string, work: () => Promise<T>): Promise<T> {
  const timing = requestTiming.getStore();
  if (!timing) return work();
  const start = performance.now();
  try {
    return await work();
  } finally {
    timing[label] = (timing[label] ?? 0) + performance.now() - start;
    timing[`${label}Count`] = (timing[`${label}Count`] ?? 0) + 1;
  }
}
