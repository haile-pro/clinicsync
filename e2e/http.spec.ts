import { expect, test } from '@playwright/test';

test('readiness, private responses and browser policy', async ({ request }) => {
  const ready = await request.get('/api/ready');
  expect(await ready.json()).toEqual({ ready: true });
  for (const path of ['/api/queue', '/api/display', '/api/performance', '/api/voice/am/28/room1']) {
    const res = await request.get(path);
    expect(res.ok()).toBeTruthy();
    expect(res.headers()['cache-control']).toBe('no-store');
    expect(res.headers()['x-powered-by']).toBeUndefined();
    expect(res.headers()['x-content-type-options']).toBe('nosniff');
  }
  const home = await request.get('/');
  expect(home.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(home.headers()['referrer-policy']).toBe('no-referrer');
});
test('invalid requests do not mutate the queue or echo submitted values', async ({ request }) => {
  const revision = async () => (await (await request.get('/api/queue')).json()).revision;
  const start = await revision();
  for (const [data, headers, status] of [
    ['Example Visit', { 'content-type': 'text/plain' }, 415],
    ['{"name":"Example Visit"', { 'content-type': 'application/json' }, 400],
    [
      JSON.stringify({ name: 'Example Visit'.repeat(1024) }),
      { 'content-type': 'application/json' },
      413,
    ],
    ['{}', { 'content-type': 'application/json', origin: 'https://example.invalid' }, 403],
    ['{}', { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' }, 403],
    ['{}', { 'content-type': 'application/json' }, 400],
  ] as const) {
    const res = await request.post('/api/commands', { headers, data });
    expect(res.status()).toBe(status);
    expect(res.headers()['cache-control']).toBe('no-store');
    expect(await res.text()).not.toContain('Example Visit');
  }
  expect(await revision()).toBe(start);
});
