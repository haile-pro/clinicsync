type Invalidation = (revision: number | null) => void;
const name = 'clinicsync:revisions:v1';

// One browser can run all five desks and a lobby without consuming six
// long-lived HTTP connections. The lock passes to a follower when the
// active tab closes. No visit data crosses the broadcast channel.
export function subscribeRevisions(invalidate: Invalidation) {
  let dispose: (() => void) | undefined;
  function start() {
    if (dispose) return;
    const abort = new AbortController();
    const { signal } = abort;
    let timer: number | undefined;
    let channel: BroadcastChannel | undefined;
    const poll = () => {
      if (!signal.aborted && timer === undefined)
        timer = window.setInterval(() => invalidate(null), 4000);
    };
    dispose = () => {
      abort.abort();
      channel?.close();
      clearInterval(timer);
    };
    if (import.meta.env.MODE === 'showcase') {
      channel = new BroadcastChannel('clinicsync:showcase:changed');
      channel.onmessage = ({ data }) => {
        if (Number.isSafeInteger(data)) invalidate(data);
      };
      invalidate(null);
      return;
    }
    if (!navigator.locks || !window.BroadcastChannel || !window.EventSource) {
      poll();
      return;
    }
    try {
      const bus = new BroadcastChannel(name);
      channel = bus;
      bus.onmessage = ({ data }) => {
        if (!signal.aborted && (data === null || Number.isSafeInteger(data))) invalidate(data);
      };
      // Read again after subscribing so a change during the first read is not missed.
      invalidate(null);
      void navigator.locks
        .request(
          name,
          { signal },
          () =>
            new Promise<void>((release) => {
              if (signal.aborted) {
                release();
                return;
              }
              const source = new EventSource('/api/changes');
              const send = (revision: number | null) => {
                if (signal.aborted) return;
                bus.postMessage(revision);
                invalidate(revision);
              };
              source.onopen = () => send(null);
              source.onerror = () => {
                if (source.readyState === EventSource.CLOSED) poll();
                send(null);
              };
              source.onmessage = (event) => {
                const { revision } = JSON.parse(event.data);
                if (Number.isSafeInteger(revision)) send(revision);
              };
              signal.addEventListener(
                'abort',
                () => {
                  source.close();
                  release();
                },
                { once: true },
              );
            }),
        )
        .catch(poll);
    } catch {
      poll();
    }
  }
  function stop() {
    dispose?.();
    dispose = undefined;
  }
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', start);
  start();
  return {
    close() {
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('pageshow', start);
      stop();
    },
  };
}
