export interface ConcurrentPoolOptions {
  /** Optional signal to stop pulling new items from the queue (e.g. job timeout or shutdown). */
  signal?: AbortSignal;
  /** Optional small delay (ms) multiplied by initial slot index to avoid burst spikes on slot 0..N-1. */
  staggerMs?: number;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

/**
 * Executes `fn` across `items` using a sliding concurrency pool of size `concurrency`.
 * As soon as any active slot finishes, it immediately pulls the next queued item
 * without waiting for other slots in the pool.
 */
export async function runConcurrentPool<T, R>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
  options?: ConcurrentPoolOptions
): Promise<R[]> {
  if (items.length === 0) return [];

  const signal = options?.signal;
  const staggerMs = options?.staggerMs ?? 0;
  const results = new Array<R | undefined>(items.length);
  let nextIndex = 0;

  async function worker(slotIndex: number): Promise<void> {
    if (staggerMs > 0 && slotIndex > 0) {
      await sleep(slotIndex * staggerMs, signal);
    }

    while (!signal?.aborted) {
      const current = nextIndex++;
      if (current >= items.length) break;

      const item = items[current];
      if (item !== undefined) {
        results[current] = await fn(item, current);
      }
    }
  }

  const poolSize = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: poolSize }, (_, slot) => worker(slot)));

  return results.filter((result): result is R => result !== undefined);
}
