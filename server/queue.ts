import type { Activity, Command, Receipt, Snapshot, Ticket, Transition } from '../shared/queue';
import type { Database, Session } from './database';
import { examples } from './fixtures';
import type { Board, Call } from '../shared/display';

export class QueueConflict extends Error {}

// JSONB normalizes field order. The fingerprint detects an altered retry
// without storing a second readable copy of a registration in the event log.
const fingerprint = (value: string) =>
  `'sha256:' || encode(sha256(convert_to((${value}::jsonb)::text, 'UTF8')), 'hex')`;

const schema = [
  `CREATE TABLE IF NOT EXISTS clinic_queue (
    id integer PRIMARY KEY CHECK(id=1), revision integer NOT NULL DEFAULT 0
 )`,
  `ALTER TABLE clinic_queue ADD COLUMN IF NOT EXISTS generation uuid NOT NULL DEFAULT gen_random_uuid()`,
  `CREATE TABLE IF NOT EXISTS visits (
    id uuid PRIMARY KEY, number integer GENERATED ALWAYS AS IDENTITY UNIQUE,
    name text NOT NULL, service text NOT NULL, arrived text NOT NULL,
    status text NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','consulting','completed')),
    version integer NOT NULL DEFAULT 1, owner text, called text, finished text,
    CHECK ((status='waiting')=(owner IS NULL)),
    CHECK ((status='completed')=(finished IS NOT NULL))
 )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS one_consultation_per_room ON visits(owner) WHERE status='consulting'`,
  `CREATE TABLE IF NOT EXISTS queue_events (
    revision integer PRIMARY KEY, command_id uuid UNIQUE NOT NULL, payload text NOT NULL,
    ticket uuid REFERENCES visits(id) NOT NULL, action text NOT NULL, station text NOT NULL, at text NOT NULL
 )`,
  `INSERT INTO clinic_queue(id) VALUES (1) ON CONFLICT DO NOTHING`,
];

async function transition(tx: Session, c: Transition, at: string) {
  const claim = c.action === 'claim';
  if (claim) {
    if (c.station === 'reception') throw new QueueConflict('Choose a consultation room.');
    const occupied = await tx.rows("SELECT id FROM visits WHERE status='consulting' AND owner=$1", [
      c.station,
    ]);
    if (occupied.length) throw new QueueConflict('This room is already in use.');
  }
  const change = {
    claim: "status='consulting',owner=$3,called=$4",
    complete: "status='completed',finished=$4",
    return: "status='waiting',owner=NULL,called=NULL",
    recall: "status='consulting'",
  }[c.action];
  const guard = claim ? "status='waiting'" : "status='consulting' AND owner=$3";
  const args = [c.ticket, c.version, c.station, ...(claim || c.action === 'complete' ? [at] : [])];
  const updated = await tx.rows(
    `UPDATE visits SET ${change},version=version+1 WHERE id=$1 AND version=$2 AND ${guard} RETURNING id`,
    args,
  );
  if (!updated.length)
    throw new QueueConflict('This ticket has already changed. The queue has been refreshed.');
}

// One ordered event stream for one clinic. Locking its cursor makes receipt
// lookup, the state transition and revision allocation one atomic decision.
async function append(tx: Session, c: Command, at: string): Promise<Receipt> {
  const payload = JSON.stringify(c);
  const [seen] = await tx.rows<{ ticket: string; revision: number; matches: boolean }>(
    `SELECT ticket,revision,payload = (${fingerprint('$2')}) AS matches FROM queue_events WHERE command_id=$1`,
    [c.id, payload],
  );
  if (seen) {
    if (!seen.matches) throw new QueueConflict('Command ID already used with different content.');
    return { ticket: seen.ticket, revision: seen.revision, replayed: true };
  }
  const ticket = c.action === 'register' ? c.id : c.ticket;
  if (c.action === 'register') {
    await tx.rows('INSERT INTO visits(id,name,service,arrived) VALUES($1,$2,$3,$4)', [
      ticket,
      c.name,
      c.service,
      c.arrived,
    ]);
  } else await transition(tx, c, at);
  const [cursor] = await tx.rows<{ revision: number }>(
    'UPDATE clinic_queue SET revision=revision+1 WHERE id=1 RETURNING revision',
  );
  await tx.rows(
    `INSERT INTO queue_events(revision,command_id,payload,ticket,action,station,at) VALUES($1,$2,${fingerprint('$3')},$4,$5,$6,$7)`,
    [cursor.revision, c.id, payload, ticket, c.action, c.station, at],
  );
  return { ticket, revision: cursor.revision, replayed: false };
}

export class Queue {
  constructor(readonly db: Database) {}
  async init(seed: boolean) {
    await this.db.transaction(async (tx) => {
      for (const statement of schema) await tx.rows(statement);
      const [cursor] = await tx.rows<{ revision: number }>(
        'SELECT revision FROM clinic_queue WHERE id=1 FOR UPDATE',
      );
      // Upgrade pre-0.3 receipts atomically. This is safe to run again on restart.
      await tx.rows(
        `UPDATE queue_events SET payload = ${fingerprint('payload')} WHERE left(payload, 1) = '{'`,
      );
      if (seed && cursor.revision === 0) {
        for (const { command, at } of examples(Date.now())) await append(tx, command, at);
      }
    });
  }
  async read(): Promise<Snapshot> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.rows<{ revision: number; generation: string }>(
        'SELECT revision, generation FROM clinic_queue WHERE id=1 FOR SHARE',
      );
      const tickets = await tx.rows<Ticket>(
        'SELECT id,number,name,service,arrived,status,version,owner,called,finished FROM visits ORDER BY number',
      );
      const events = await tx.rows<Activity>(
        'SELECT revision,ticket,action,station,at FROM queue_events ORDER BY revision DESC',
      );
      return { ...row, tickets, events };
    });
  }
  // A separate projection keeps names, clinical services and visit IDs out
  // of the display process, including its network responses and cache.
  async board(): Promise<Board> {
    return this.db.transaction(async (tx) => {
      const [cursor] = await tx.rows<{ revision: number }>(
        'SELECT revision FROM clinic_queue WHERE id=1 FOR SHARE',
      );
      const calls = await tx.rows<Call>(`SELECT v.number, v.owner AS room, MAX(e.revision) AS revision
        FROM visits v JOIN queue_events e ON e.ticket=v.id
        WHERE v.status='consulting' AND e.action IN ('claim','recall')
        GROUP BY v.number, v.owner ORDER BY MAX(e.revision) DESC`);
      const queue = await tx.rows<{ number: number; total: number }>(
        `SELECT number, COUNT(*) OVER()::integer AS total FROM visits WHERE status='waiting' ORDER BY number LIMIT 6`,
      );
      return {
        revision: cursor.revision,
        calls,
        waiting: queue.map((v) => v.number),
        total: queue[0]?.total ?? 0,
      };
    });
  }
  async execute(c: Command) {
    return this.db.transaction(async (tx) => {
      await tx.rows('SELECT revision FROM clinic_queue WHERE id=1 FOR UPDATE');
      return append(tx, c, new Date().toISOString());
    });
  }
}
