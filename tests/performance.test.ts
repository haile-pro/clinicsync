import test from 'node:test';
import assert from 'node:assert/strict';
import { Monitor } from '../server/performance';

test('the last five minutes use nearest rank percentiles and disjoint outcomes', () => {
  const monitor = new Monitor();
  const time = 600000;
  monitor.record('voice', 999, 500, false, time - 300000);
  for (let i = 1; i <= 20; i++) monitor.record('queue', i, 200, false, time - 1000);
  monitor.record('commands', 30, 409, false, time);
  monitor.record('commands', 18, 201, true, time - 299999);
  monitor.record('display', 11, 500, false, time - 15000);
  monitor.record('voice', 12, 400, false, time - 15001);
  const report = monitor.report(time);
  assert.deepEqual(report.routes.queue, {
    count: 20,
    p50: 10,
    p95: 19,
    errors: 0,
    rejected: 0,
    conflicts: 0,
  });
  assert.equal(report.overall.count, 24);
  assert.equal(report.overall.errors, 1);
  assert.equal(report.overall.conflicts, 1);
  assert.equal(report.overall.rejected, 1);
  assert.equal(report.replays, 1);
  assert.equal(report.trend.length, 20);
  assert.equal(report.trend[0].count, 1);
  assert.equal(report.trend.at(-1)?.count, 21);
  assert.equal(
    report.trend.reduce((n, v) => n + v.count, 0),
    24,
  );
  assert.equal(monitor.report(time + 300001).overall.p95, null);
});
test('the monitor bounds memory and flags truncated windows', () => {
  const monitor = new Monitor(3);
  for (let n = 1; n <= 9; n++) monitor.record('display', n * 10, 200, false, n);
  const report = monitor.report(10);
  assert.equal(report.capped, true);
  assert.equal(report.overall.count, 3);
  assert.equal(report.overall.p50, 80);
  assert.equal(monitor.report(300007).capped, false);
});
