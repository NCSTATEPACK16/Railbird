// The EV for a Climb decision when Peek is showing a dealer card (docs/specs/2026-12-02-climb-floors.md §2).
// Flop and river only, exact, and cheap enough for the main thread (~46k evaluations at the flop), so these
// answer inline; anything else goes to the usual EV worker.
import { flopEvPeek, riverEvPeek, type Card } from '@railbird/core';
import { EvClient } from '../coach/evClient';
import type { EvRequest, EvResponse } from '../coach/ev';
import type { DecisionEv } from '../coach/session';

/** The peek-aware EV for a request, or null when the request isn't a peek decision. */
export function peekEvFor(req: EvRequest, peek: Card | null): DecisionEv | null {
  if (peek === null) return null;
  if (req.street === 'flop') return flopEvPeek(req.hole, req.board.slice(0, 3), peek);
  if (req.street === 'river') return riverEvPeek(req.hole, req.board, peek);
  return null;
}

/** An EvClient that answers peek decisions itself, on a microtask like the inline answers. */
export class PeekEvClient extends EvClient {
  constructor(
    private readonly reply: (res: EvResponse) => void,
    private readonly peek: () => Card | null,
  ) {
    super(reply);
  }

  override request(req: EvRequest): void {
    let ev: DecisionEv | null;
    try {
      ev = peekEvFor(req, this.peek());
    } catch {
      ev = null;
    }
    if (ev === null) {
      super.request(req);
      return;
    }
    const res = { id: req.id, ev };
    queueMicrotask(() => this.reply(res));
  }
}
