import type { EventEmitter } from 'node:events';

/** A worker_threads Worker, or any EventEmitter standing in for one in tests. */
export type WorkerEvents = Pick<EventEmitter, 'on'>;

/**
 * Settles when `handle` returns true for a message (the worker's final one).
 * Rejects on an error, and on an exit before that message, so a worker that
 * dies quietly can't leave the solve waiting forever.
 */
export function awaitWorker<T>(worker: WorkerEvents, handle: (m: T) => boolean): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let finished = false;
    worker.on('message', (m: T) => {
      if (finished) return;
      try {
        if (handle(m)) {
          finished = true;
          resolve();
        }
      } catch (e) {
        finished = true;
        reject(e);
      }
    });
    worker.on('error', (e: Error) => {
      if (!finished) {
        finished = true;
        reject(e);
      }
    });
    worker.on('exit', (code: number) => {
      if (!finished) {
        finished = true;
        reject(new Error(`solver worker exited (code ${code}) before sending its result`));
      }
    });
  });
}
