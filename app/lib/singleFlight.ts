/**
 * Wraps an async job so only one runs at a time. A call made while a run is in progress
 * schedules exactly one more run after it (so a change made mid-sync is still uploaded),
 * and resolves when that follow-up run finishes.
 */
export function singleFlight(job: () => Promise<void>): () => Promise<void> {
  let running: Promise<void> | null = null;
  let next: Promise<void> | null = null;

  const start = (): Promise<void> => {
    const p = job().finally(() => {
      if (running === p) running = null;
    });
    running = p;
    return p;
  };

  return () => {
    if (!running) return start();
    next ??= running
      .catch(() => {})
      .then(() => {
        next = null;
        return start();
      });
    return next;
  };
}
