import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { awaitWorker } from '../../solver/workerPool';

describe('awaitWorker', () => {
  it('resolves once the handler sees the final message', async () => {
    const w = new EventEmitter();
    const seen: string[] = [];
    const done = awaitWorker<string>(w, (m) => {
      seen.push(m);
      return m === 'result';
    });
    w.emit('message', 'done');
    w.emit('message', 'result');
    w.emit('exit', 0);
    await expect(done).resolves.toBeUndefined();
    expect(seen).toEqual(['done', 'result']);
  });

  it('rejects on a worker error', async () => {
    const w = new EventEmitter();
    const done = awaitWorker(w, () => false);
    w.emit('error', new Error('boom'));
    await expect(done).rejects.toThrow('boom');
  });

  it('rejects, instead of hanging, when a worker exits before its result', async () => {
    const w = new EventEmitter();
    const done = awaitWorker(w, () => false);
    w.emit('exit', 0);
    await expect(done).rejects.toThrow(/exited.*before/);
  });
});
