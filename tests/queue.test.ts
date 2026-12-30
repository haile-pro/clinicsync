import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { command, type Registration, type Transition } from '../shared/queue';
import { openDatabase } from '../server/database';
import { Queue, QueueConflict } from '../server/queue';

let queue: Queue;
before(async () => {
  queue = new Queue(await openDatabase(process.env.TEST_DATABASE_URL, 'memory://'));
  await queue.init(false);
});
after(async () => queue?.db.close());
function checkin(): Registration {
  return {
    action: 'register',
    name: 'Demo Patient',
    service: 'Dental care',
    id: randomUUID(),
    arrived: new Date().toISOString(),
    station: 'reception',
  };
}
function claim(ticket: string, station: Transition['station']): Transition {
  return { action: 'claim', id: randomUUID(), ticket, station, version: 1 };
}
test('strict validation rejects unknown operations, arbitrary fields and invalid visits', () => {
  for (const edit of [
    { service: 'x' },
    { station: 'elsewhere' },
    { action: 'cancel' },
    { name: '  ' },
    { id: 'x' },
    { dob: 'x' },
    { arrived: 'yesterday' },
  ]) {
    assert.equal(command.safeParse({ ...checkin(), ...edit }).success, false);
  }
  assert.equal(command.safeParse({ ...checkin(), name: 'ሳራ ተስፋዬ' }).success, true);
});
test('the SQL version bound is enforced before an update', () => {
  assert.equal(
    command.safeParse({ ...claim(randomUUID(), 'room1'), version: 2147483648 }).success,
    false,
  );
});
test('receipts survive migration and key reordering without retaining full names', async () => {
  const c = checkin();
  const first = await queue.execute(c);
  const generation = (await queue.read()).generation;
  const receipt = async () =>
    queue.db.transaction(
      async (tx) =>
        (
          await tx.rows<{ payload: string }>('SELECT payload FROM queue_events WHERE command_id=$1', [
            c.id,
          ])
        )[0].payload,
    );
  assert.match(await receipt(), /^sha256:[0-9a-f]{64}$/);
  // Recreate the old record format to exercise the upgrade on a real database.
  await queue.db.transaction((tx) =>
    tx.rows('UPDATE queue_events SET payload=$1 WHERE command_id=$2', [JSON.stringify(c), c.id]),
  );
  await queue.init(false);
  assert.equal((await queue.read()).generation, generation);
  assert.match(await receipt(), /^sha256:[0-9a-f]{64}$/);
  const reordered = Object.fromEntries(Object.entries(c).reverse()) as Registration;
  assert.deepEqual(await queue.execute(reordered), { ...first, replayed: true });
  await assert.rejects(queue.execute({ ...c, service: 'Pediatrics' }), QueueConflict);
});

test('simultaneous delivery and lost acknowledgements commit one ticket and one event', async () => {
  const register = checkin();
  const receipts = await Promise.all(Array.from({ length: 8 }, () => queue.execute(register)));
  assert.equal(receipts.filter((r) => !r.replayed).length, 1);
  assert.equal(new Set(receipts.map((r) => r.revision)).size, 1);
  await assert.rejects(queue.execute({ ...register, name: 'Different Person' }), QueueConflict);
  const snap = await queue.read();
  assert.equal(snap.tickets.filter((t) => t.id === register.id).length, 1);
  assert.equal(snap.events.filter((e) => e.ticket === register.id).length, 1);
});
test('a racing claim yields one winner and a rejected stale write with no extra events', async () => {
  const { ticket } = await queue.execute(checkin());
  const claims = [claim(ticket, 'room1'), claim(ticket, 'room2')];
  const attempts = await Promise.allSettled(claims.map((c) => queue.execute(c)));
  assert.equal(attempts.filter((r) => r.status === 'fulfilled').length, 1);
  const winner = claims[attempts.findIndex((r) => r.status === 'fulfilled')];
  const status = await queue.read();
  assert.equal(status.tickets.find((v) => v.id === ticket)?.owner, winner.station);
  assert.equal(status.events.filter((e) => e.ticket === ticket).length, 2);
  const complete: Transition = { ...winner, id: randomUUID(), action: 'complete', version: 2 };
  await assert.rejects(queue.execute({ ...complete, station: 'room4' }), QueueConflict);
  await queue.execute(complete);
  assert.equal((await queue.execute(winner)).replayed, true);
  assert.equal((await queue.read()).tickets.find((t) => t.id === ticket)?.status, 'completed');
});
test('a busy room cannot accept another patient and returning to waiting invalidates stale claims', async () => {
  const a = await queue.execute(checkin()),
    b = await queue.execute(checkin());
  const first = claim(a.ticket, 'room3');
  await queue.execute(first);
  await assert.rejects(queue.execute(claim(b.ticket, 'room3')), QueueConflict);
  await queue.execute({ ...first, action: 'return', version: 2, id: randomUUID() });
  await assert.rejects(queue.execute(claim(a.ticket, 'room3')), QueueConflict);
  await queue.execute(claim(b.ticket, 'room3'));
  const snap = await queue.read();
  assert.equal(snap.tickets.find((t) => t.id === a.ticket)?.version, 3);
  assert.equal(snap.revision, snap.events.length);
});
test('board redacts visit data and repeat calls preserve the original consultation', async () => {
  const { ticket } = await queue.execute(checkin());
  const first = claim(ticket, 'room4');
  const receipt = await queue.execute(first);
  const before = (await queue.read()).tickets.find((t) => t.id === ticket)!;
  const screen = await queue.board();
  assert.deepEqual(Object.keys(screen).sort(), ['calls', 'revision', 'total', 'waiting']);
  assert.deepEqual(screen.calls[0], {
    revision: receipt.revision,
    number: before.number,
    room: 'room4',
  });
  assert.equal(JSON.stringify(screen).includes(ticket), false);
  assert.equal(JSON.stringify(screen).includes(before.name), false);
  assert.equal(JSON.stringify(screen).includes(before.service), false);
  const again: Transition = { ...first, id: randomUUID(), action: 'recall', version: 2 };
  await assert.rejects(queue.execute({ ...again, station: 'room1' }), QueueConflict);
  const retry = await queue.execute(again);
  assert.equal((await queue.execute(again)).replayed, true);
  const after = (await queue.read()).tickets.find((t) => t.id === ticket)!;
  assert.deepEqual(after, { ...before, version: before.version + 1 });
  assert.equal((await queue.board()).calls[0].revision, retry.revision);
  await queue.execute({ ...first, id: randomUUID(), version: 3, action: 'complete' });
  await assert.rejects(queue.execute({ ...again, id: randomUUID(), version: 4 }), QueueConflict);
  assert.ok(!(await queue.board()).calls.some((c) => c.number === before.number));
});
test('seed data is created once and obeys the same visit constraints', async () => {
  const seeded = new Queue(await openDatabase(undefined, 'memory://'));
  try {
    await seeded.init(true);
    const first = await seeded.read();
    await seeded.init(true);
    assert.equal((await seeded.read()).revision, first.revision);
    assert.equal(first.tickets.length, 38);
  } finally {
    await seeded.db.close();
  }
});
