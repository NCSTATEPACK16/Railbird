// One solver worker: runs every board with a given (c0, c1) prefix, keeps its
// own accumulators, and hands them back (transferred, not copied) at the end.
import { parentPort } from 'node:worker_threads';
import { createAccumulators, createRiverStats, createScratch, runBoard } from './boardPass';

export type ToWorker = { type: 'task'; c0: number; c1: number } | { type: 'finish' };
export type FromWorker =
  | { type: 'done'; boards: number }
  | { type: 'result'; acc: ReturnType<typeof createAccumulators>; stats: ReturnType<typeof createRiverStats> };

const port = parentPort!;
const acc = createAccumulators();
const stats = createRiverStats();
const scratch = createScratch();
const board = new Int32Array(5);

port.on('message', (m: ToWorker) => {
  if (m.type === 'task') {
    board[0] = m.c0;
    board[1] = m.c1;
    let boards = 0;
    for (let c2 = m.c1 + 1; c2 < 50; c2++) {
      board[2] = c2;
      for (let c3 = c2 + 1; c3 < 51; c3++) {
        board[3] = c3;
        for (let c4 = c3 + 1; c4 < 52; c4++) {
          board[4] = c4;
          runBoard(board, acc, stats, scratch);
          boards++;
        }
      }
    }
    port.postMessage({ type: 'done', boards } satisfies FromWorker);
  } else {
    const buffers = [acc.d2, acc.c2, acc.checkOpt2, acc.checkBasic2, stats.states, stats.disagree, stats.cost2].map(
      (a) => a.buffer as ArrayBuffer,
    );
    port.postMessage({ type: 'result', acc, stats } satisfies FromWorker, buffers);
    port.close();
  }
});
