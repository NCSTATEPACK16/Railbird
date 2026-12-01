// Main-thread side of the EV worker. Preflop (a table lookup) and river (~1k evaluations) answer
// inline; the flop goes to the worker. If workers are unavailable, the flop answers inline too.
import { answer, type EvRequest, type EvResponse } from './ev';

export class EvClient {
  private worker: Worker | null = null;
  /** The request the worker is working on, answered inline if the worker dies first. */
  private inFlight: EvRequest | null = null;

  constructor(private readonly onAnswer: (res: EvResponse) => void) {
    try {
      this.worker = new Worker(new URL('./ev.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<EvResponse>) => {
        if (this.inFlight?.id === e.data.id) this.inFlight = null;
        this.onAnswer(e.data);
      };
      this.worker.onerror = () => {
        this.worker?.terminate();
        this.worker = null;
        const lost = this.inFlight;
        this.inFlight = null;
        if (lost) this.request(lost);
      };
    } catch {
      this.worker = null;
    }
  }

  request(req: EvRequest): void {
    if (req.street === 'flop' && this.worker) {
      this.inFlight = req;
      this.worker.postMessage(req);
      return;
    }
    // Answer on a microtask so callers see the same async shape either way.
    queueMicrotask(() => this.onAnswer(answer(req)));
  }

  destroy(): void {
    this.worker?.terminate();
    this.worker = null;
    this.inFlight = null;
  }
}
