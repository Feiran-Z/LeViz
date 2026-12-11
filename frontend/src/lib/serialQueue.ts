export interface SerialQueue {
  request(job: () => Promise<void>): Promise<void>;
  idle(): Promise<void>;
}

/**
 * Runs persistence jobs one at a time. Requests that arrive while a job is
 * running coalesce into a single rerun, which executes the most recently
 * requested job. Waiters resolve only after the job that covers their request
 * has finished, so `await save()` still means "the latest state was written".
 */
export function createSerialQueue(): SerialQueue {
  let active = false;
  let nextJob: (() => Promise<void>) | null = null;
  let nextWaiters: Array<() => void> = [];
  let idleWaiters: Array<() => void> = [];

  const run = async (job: () => Promise<void>) => {
    try {
      await job();
    } catch {
      // Jobs record their own failure. A rejection must not wedge the queue;
      // the store's save job already converts errors into `saveState`.
    }
  };

  const settleIdle = () => {
    if (active || nextJob) return;
    const waiters = idleWaiters;
    idleWaiters = [];
    for (const resolve of waiters) resolve();
  };

  const drain = () => {
    if (active || !nextJob) return;
    const job = nextJob;
    const waiters = nextWaiters;
    nextJob = null;
    nextWaiters = [];
    active = true;
    void run(job).then(() => {
      active = false;
      for (const resolve of waiters) resolve();
      drain();
      settleIdle();
    });
  };

  return {
    request(job) {
      return new Promise<void>((resolve) => {
        if (!active) {
          active = true;
          void run(job).then(() => {
            active = false;
            resolve();
            drain();
            settleIdle();
          });
          return;
        }
        nextJob = job;
        nextWaiters.push(resolve);
      });
    },

    idle() {
      if (!active && !nextJob) return Promise.resolve();
      return new Promise<void>((resolve) => {
        idleWaiters.push(resolve);
      });
    },
  };
}
