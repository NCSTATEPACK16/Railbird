// Web Worker: the flop EV walks ~1.07M evaluations (~40 ms), so it runs off the main thread.
import { answer, type EvRequest, type EvResponse } from './ev';

interface WorkerScope {
  onmessage: ((e: MessageEvent<EvRequest>) => void) | null;
  postMessage(message: EvResponse): void;
}

const scope = self as unknown as WorkerScope;
scope.onmessage = (e) => scope.postMessage(answer(e.data));
