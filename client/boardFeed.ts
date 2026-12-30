import { endpoint, showcase } from './transport';
import { freshCalls, type Board, type Call } from '../shared/display';
import { subscribeRevisions } from './revisions';

// This page deliberately never opens the staff database or the staff API.
// Notifications invalidate the snapshot. Coalescing prevents a slow poll
// from overwriting a newer update or playing the same call twice.
export function followBoard(render: (board: Board | null, fresh: Call[]) => void) {
  let closed = false,
    running = false,
    dirty = false;
  let last: number | null = null;
  let pending: AbortController | undefined, stream: ReturnType<typeof subscribeRevisions> | undefined;
  function offline() {
    pending?.abort();
    stream?.close();
    stream = undefined;
    last = null;
    if (!closed) render(null, []);
  }
  async function refresh() {
    if (closed || !navigator.onLine) return;
    if (running) {
      dirty = true;
      return;
    }
    running = true;
    const controller = new AbortController();
    pending = controller;
    try {
      const response = await endpoint('display', {
        cache: 'no-store',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(showcase ? 60000 : 5000)]),
      });
      if (!response.ok) throw new Error('No connection');
      const board: Board = await response.json();
      if (closed || controller.signal.aborted) return;
      const fresh = freshCalls(last, board);
      last = board.revision;
      render(board, fresh);
      if (!stream) {
        stream = subscribeRevisions((revision) => {
          if (revision === null || revision > (last ?? 0)) void refresh();
        });
      }
    } catch {
      if (!controller.signal.aborted) offline();
    } finally {
      running = false;
      if (dirty) {
        dirty = false;
        void refresh();
      }
    }
  }
  const interval = window.setInterval(refresh, 6000);
  window.addEventListener('offline', offline);
  window.addEventListener('online', refresh);
  if (navigator.onLine) void refresh();
  else offline();
  return () => {
    closed = true;
    offline();
    clearInterval(interval);
    window.removeEventListener('offline', offline);
    window.removeEventListener('online', refresh);
  };
}
