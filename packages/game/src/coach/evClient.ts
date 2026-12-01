// Main-thread side of the EV worker. Preflop (a table lookup) and river (~1k evaluations) answer
// inline; the flop goes to the worker. If workers are unavailable, the flop answers inline too.
import { answer, type EvRequest, type EvResponse } from './ev';

export class EvClient {
  private worker: Worker | null = null;

  constructor(private readonly onAnswer: (res: EvResponse) => void) {
    try {
      this.worker = new Worker(new URL('./ev.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<EvResponse>) => this.onAnswer(e.data);
      this.worker.onerror = () => {
        this.worker?.terminate();
        this.worker = null;
      };
    } catch {
      this.worker = null;
    }
  }

  request(req: EvRequest): void {
    if (req.street === 'flop' && this.worker) {
      this.worker.postMessage(req);
      return;
    }
    // Answer on a microtask so callers see the same async shape either way.
    queueMicrotask(() => this.onAnswer(answer(req)));
  }

  destroy(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}
