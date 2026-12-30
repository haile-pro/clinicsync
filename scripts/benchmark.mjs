// This command always starts a fresh process on a random loopback port.
// A local .data folder or a caller's configured database is never used.
import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { once } from 'node:events';

const app = fork('dist/api/server/main.js', [], {
  silent: true,
  env: {
    ...process.env,
    PORT: '0',
    HOST: '127.0.0.1',
    CLINIC_DATA_DIR: 'memory://',
    DATABASE_URL: '',
    SEED_DEMO: 'false',
    CLINIC_VOICE: 'demo',
  },
});
app.stderr.pipe(process.stderr);
app.stdout.resume();
try {
  const [ready] = await Promise.race([
    once(app, 'message', { signal: AbortSignal.timeout(30000) }),
    once(app, 'exit').then(() => {
      throw new Error('Build ClinicSync before running this benchmark.');
    }),
  ]);
  assert.equal(ready.type, 'ready');
  assert.equal(new URL(ready.url).hostname, '127.0.0.1');
  async function request(name, data, race = false) {
    const response = await fetch(ready.url + '/api/' + name, {
      signal: AbortSignal.timeout(12000),
      ...(data
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          }
        : {}),
    });
    if (race) {
      assert.ok([201, 409].includes(response.status));
      await response.json();
      return response.status;
    }
    assert.equal(response.status, data ? 201 : 200);
    return response.json();
  }
  const concurrency = 8;
  async function batch(values, work) {
    let index = 0;
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (index < values.length) await work(values[index++]);
      }),
    );
  }
  const entries = Array.from({ length: 100 }, () => ({
    id: randomUUID(),
    action: 'register',
    station: 'reception',
    name: 'Fictional Visitor',
    service: 'General medicine',
    arrived: new Date().toISOString(),
  }));
  const baseline = await request('performance');
  const start = performance.now();
  await batch(
    entries.flatMap((c) => [c, c]),
    (c) => request('commands', c),
  );
  await batch(
    entries.flatMap(() => ['display', 'queue']),
    (route) => request(route),
  );
  const elapsed = performance.now() - start;
  const stats = await request('performance');
  assert.equal(baseline.overall.count, 0);
  assert.equal(stats.overall.count, 400);
  assert.equal(stats.routes.display.count, 100);
  assert.equal(stats.routes.queue.count, 100);
  assert.equal(stats.routes.commands.count, 200);
  assert.equal(stats.replays, 100);
  assert.equal(stats.overall.errors + stats.overall.rejected + stats.overall.conflicts, 0);
  // Race four real HTTP requests for one ticket. Complete the winner
  // before the next round so a busy room cannot mask a stale-version bug.
  const raceStart = performance.now();
  for (const { id: ticket } of entries) {
    const claims = ['room1', 'room2', 'room3', 'room4'].map((station) => ({
      id: randomUUID(),
      action: 'claim',
      ticket,
      station,
      version: 1,
    }));
    const statuses = await Promise.all(claims.map((c) => request('commands', c, true)));
    const winner = claims[statuses.indexOf(201)];
    assert.deepEqual(statuses.sort(), [201, 409, 409, 409]);
    const replay = await request('commands', winner);
    assert.equal(replay.replayed, true);
    assert.equal(replay.ticket, ticket);
    await request('commands', { ...winner, action: 'complete', id: randomUUID(), version: 2 });
  }
  const raceElapsed = performance.now() - raceStart;
  const total = await request('performance');
  assert.equal(total.overall.count, 1000);
  assert.equal(total.overall.errors + total.overall.rejected, 0);
  assert.equal(total.overall.conflicts, 300);
  assert.equal(total.replays, 200);
  const final = await request('queue');
  assert.equal(final.tickets.length, 100);
  assert.equal(final.events.length, 300);
  assert.equal(final.revision, 300);
  assert.ok(final.tickets.every((t) => t.status === 'completed' && t.version === 3));
  assert.equal(new Set(final.tickets.map((t) => t.id)).size, 100);
  console.log(
    JSON.stringify(
      {
        runtime: process.version,
        platform: process.platform,
        concurrency,
        elapsedMs: Math.round(elapsed),
        requestsPerSecond: Math.round(400000 / elapsed),
        uniqueVisits: final.tickets.length,
        duplicateCommands: stats.replays,
        serverLatencyMs: stats.overall,
        byOperation: stats.routes,
        contestedClaims: {
          rounds: entries.length,
          rooms: 4,
          elapsedMs: Math.round(raceElapsed),
          winners: 100,
          conflicts: total.overall.conflicts,
        },
        combined: { ...total.overall, replays: total.replays, committedEvents: final.revision },
      },
      null,
      2,
    ),
  );
} finally {
  app.kill();
}
