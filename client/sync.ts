import { endpoint, showcase } from './transport';
import Dexie, { liveQuery, type Table } from 'dexie';
import { useSyncExternalStore } from 'react';
import { subscribeRevisions } from './revisions';
import {
  desks,
  empty,
  type Command,
  type Desk,
  type Registration,
  type Snapshot,
  type Ticket,
  type Transition,
} from '../shared/queue';

const requested = new URLSearchParams(location.search).get('desk');
export const desk: Desk =
  requested && Object.hasOwn(desks, requested) ? (requested as Desk) : 'reception';
const key = 'clinic:offline:' + desk;
class BrowserDatabase extends Dexie {
  snapshots!: Table<Snapshot, Desk>;
  outbox!: Table<Registration, string>;
  constructor() {
    super(showcase ? 'clinic-showcase-desks-v1' : 'clinic-demo-v1');
    this.version(1).stores({ snapshots: '', outbox: 'id,station' });
  }
}
const db = new BrowserDatabase();
const pending = () => db.outbox.where('station').equals(desk).sortBy('arrived');
const temporary = (r: Registration): Ticket => ({
  id: r.id,
  name: r.name,
  service: r.service,
  arrived: r.arrived,
  number: 0,
  owner: null,
  called: null,
  finished: null,
  status: 'waiting',
  version: 0,
});

export class Refused extends Error {
  constructor(
    message: string,
    readonly status = 409,
  ) {
    super(message);
  }
}
async function request<T>(path: string, body?: Command): Promise<T> {
  const res = await endpoint(path, {
    signal: AbortSignal.timeout(showcase ? 60000 : 7500),
    ...(body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {}),
  });
  if (res.status >= 400 && res.status < 500) throw new Refused((await res.json()).message, res.status);
  if (!res.ok) throw new Error('Service temporarily unavailable');
  return res.json();
}

interface State extends Snapshot {
  ready: boolean;
  simulated: boolean;
  online: boolean;
  syncing: boolean;
  pending: number;
  error: string;
}
let state: State = {
  ...empty,
  ready: false,
  simulated: localStorage.getItem(key) === '1',
  online: false,
  syncing: false,
  pending: 0,
  error: '',
};
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function update(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}
export function useQueue() {
  return useSyncExternalStore(subscribe, () => state);
}

// The local snapshot and the outbox are observed together. Replaying the
// server's own copy of a pending UUID must never draw a second row.
liveQuery(async () =>
  db.transaction('r', db.snapshots, db.outbox, async () => {
    const snapshot = (await db.snapshots.get(desk)) ?? empty;
    const queued = await pending();
    // Reconciliation removes confirmed entries atomically. A conflicting
    // registration must stay visible even if its ID matches an existing visit.
    const local = queued.map((r) => ({ ...temporary(r), id: 'local:' + r.id }));
    return { ...snapshot, tickets: [...snapshot.tickets, ...local], pending: local.length };
  }),
).subscribe({
  next: (data) => update({ ...data, ready: true }),
  error: () =>
    update({ error: 'Browser storage unavailable. Enable site storage and reload.', ready: true }),
});

let stream: ReturnType<typeof subscribeRevisions> | undefined;
let timer: number | undefined;
let retry = 1000;
let running = false,
  requestedSync = false;
const available = () => !state.simulated && navigator.onLine;

async function refresh() {
  const snapshot = await request<Snapshot>('queue');
  if (!available()) return;
  await db.transaction('rw', db.snapshots, db.outbox, async () => {
    const cached = await db.snapshots.get(desk);
    if (cached && cached.generation === snapshot.generation && cached.revision > snapshot.revision)
      return;
    await db.snapshots.put(snapshot, desk);
    const received = new Map(snapshot.tickets.map((t) => [t.id, t]));
    const registered = new Set(
      snapshot.events.filter((e) => e.action === 'register' && e.station === desk).map((e) => e.ticket),
    );
    const sent = (await pending()).filter((r) => {
      const visit = received.get(r.id);
      return (
        registered.has(r.id) &&
        visit?.name === r.name &&
        visit.arrived === r.arrived &&
        visit.service === r.service
      );
    });
    await db.outbox.bulkDelete(sent.map((r) => r.id));
  });
}

async function deliver() {
  let refused = 0;
  try {
    for (const entry of await pending()) {
      if (!available()) return 0;
      try {
        await request('commands', entry);
      } catch (err) {
        // An individual validation failure or ID conflict must not strand
        // unrelated check-ins. Transport errors still stop the batch.
        if (!(err instanceof Refused) || ![400, 409, 413, 422].includes(err.status)) throw err;
        refused++;
      }
    }
  } finally {
    // Also reconcile a partial batch after a lost response.
    if (available()) await refresh();
  }
  return refused;
}
function schedule(ms: number) {
  clearTimeout(timer);
  timer = window.setTimeout(sync, ms);
}
export async function sync() {
  if (!available()) return;
  if (running) {
    requestedSync = true;
    return;
  }
  running = true;
  clearTimeout(timer);
  update({ syncing: true });
  try {
    const refused = await deliver();
    if (!available()) return;
    update({ online: true, error: refused ? 'Some check-ins need review in Sync center.' : '' });
    retry = 1000;
    if (!stream) {
      stream = subscribeRevisions((revision) => {
        if (revision === null || revision > state.revision) void sync();
      });
    }
    schedule(30000);
  } catch (err) {
    if (available()) {
      update({
        online: false,
        error:
          err instanceof Refused ? err.message : 'Connection lost. Check-ins are saved on this device.',
      });
      schedule(retry);
      retry = Math.min(30000, retry * 2);
    }
  } finally {
    running = false;
    update({ syncing: false });
    if (requestedSync) {
      requestedSync = false;
      void sync();
    }
  }
}

function networkChanged() {
  clearTimeout(timer);
  if (!available()) {
    stream?.close();
    stream = undefined;
    update({ online: false, error: '' });
  } else void sync();
}
export function simulate(value: boolean) {
  localStorage.setItem(key, value ? '1' : '0');
  update({ simulated: value });
  networkChanged();
}
window.addEventListener('online', networkChanged);
window.addEventListener('offline', networkChanged);
window.addEventListener('storage', (e) => {
  if (e.key === key) {
    update({ simulated: e.newValue === '1' });
    networkChanged();
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void sync();
});
networkChanged();

export async function checkIn(name: string, service: Registration['service']) {
  const item: Registration = {
    id: crypto.randomUUID(),
    arrived: new Date().toISOString(),
    action: 'register',
    name,
    service,
    station: desk,
  };
  await db.outbox.add(item);
  void sync();
}
export async function move(t: Ticket, action: Transition['action'], station: Desk) {
  if (!available() || !state.online || !t.number) throw new Error('Reconnect to manage this ticket.');
  try {
    await request('commands', {
      action,
      ticket: t.id,
      version: t.version,
      station,
      id: crypto.randomUUID(),
    });
  } catch (err) {
    if (err instanceof Refused) throw err;
    throw new Error('Confirmation unavailable. Check the updated queue before trying again.');
  } finally {
    void sync();
  }
}
