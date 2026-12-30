import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { Board } from '../shared/display';
import type { Report } from '../shared/performance';
import type { Snapshot } from '../shared/queue';

async function screen(page: Page) {
  await page.goto('/display.html');
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await navigator.serviceWorker.ready;
  });
}
async function metrics(api: APIRequestContext): Promise<Report> {
  return (await api.get('/api/performance')).json();
}

test('public screen sends no staff requests, fits desktop and phone, and has a real Amharic font', async ({
  page,
  request,
}) => {
  const paths = new Set<string>();
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/api/')) paths.add(path);
  });
  await screen(page);
  const data: Board = await (await request.get('/api/display')).json();
  const staff: Snapshot = await (await request.get('/api/queue')).json();
  const html = await page.locator('body').innerText();
  for (const t of staff.tickets) {
    expect(JSON.stringify(data)).not.toContain(t.id);
    expect(html).not.toContain(t.name);
    expect(html).not.toContain(t.service);
  }
  expect(
    await page.evaluate(() =>
      [...document.fonts].some((face) => face.family.includes('Ethiopic') && face.status === 'loaded'),
    ),
  ).toBeTruthy();
  for (const width of [1440, 1024, 768, 390, 360]) {
    await page.setViewportSize({ width, height: width > 1000 ? 900 : 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if ([1440, 390].includes(width))
      await page.screenshot({ path: 'test-results/board-' + width + '.png', fullPage: true });
  }
  expect([...paths].sort()).toEqual(['/api/changes', '/api/display']);
  await expect(page.getByRole('button', { name: 'Replay' })).toBeDisabled();
});

test('all five workstations and the lobby share one connection and survive leader exit', async ({
  context,
  page,
  request,
}) => {
  let connections = 0;
  context.on('request', (r) => {
    if (r.url().endsWith('/api/changes')) connections++;
  });
  await page.goto('/');
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();
  await expect.poll(() => connections).toBe(1);
  const rooms = await Promise.all(
    ['room1', 'room2', 'room3', 'room4'].map(async (desk) => {
      const tab = await context.newPage();
      await tab.goto('/?desk=' + desk);
      await expect(tab.getByText('Synced', { exact: true })).toBeVisible();
      return tab;
    }),
  );
  const lobby = await context.newPage();
  await screen(lobby);
  const read = () =>
    lobby.evaluate(
      async () => (await fetch('/api/display', { signal: AbortSignal.timeout(3500) })).status,
    );
  expect(await read()).toBe(200);
  expect(connections).toBe(1);
  await page.close();
  await expect.poll(() => connections).toBe(2);
  await expect.poll(async () => (await metrics(request)).streams).toBe(1);
  const data = {
    id: randomUUID(),
    action: 'register',
    name: 'Handoff Example',
    service: 'Pediatrics',
    station: 'reception',
    arrived: new Date().toISOString(),
  };
  expect((await request.post('/api/commands', { data })).status()).toBe(201);
  for (const tab of rooms) {
    await tab.getByLabel('Search patients').fill(data.name);
    await expect(tab.locator('tbody tr')).toHaveCount(1, { timeout: 4000 });
  }
  expect(await read()).toBe(200);
});

test('empty lobby renders a bilingual welcome and supports full screen', async ({ page }) => {
  await page.route('**/api/display', (route) =>
    route.fulfill({ json: { revision: 1, waiting: [], total: 0, calls: [] } }),
  );
  await screen(page);
  await expect(page.getByText(/Please wait for your number/)).toBeVisible();
  await expect(page.getByText('እንኳን ደህና መጡ')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Replay' })).toBeDisabled();
  if (await page.evaluate(() => document.fullscreenEnabled)) {
    await page.getByRole('button', { name: 'Full screen', exact: true }).click();
    await page.getByRole('button', { name: 'Exit full screen' }).click();
    await expect(page.getByRole('button', { name: 'Full screen', exact: true })).toBeVisible();
  }
});

test('a staff repeat triggers one actual Amharic and one English Web Audio playback, then mute and reconnect suppress stale calls', async ({
  page,
  context,
  request,
}) => {
  // Exercise the local fallback even on a workstation with OS voices installed.
  await page.addInitScript(() =>
    Object.defineProperty(window, 'speechSynthesis', { value: undefined }),
  );
  const calls: string[] = [];
  page.on('request', (req) => {
    const p = new URL(req.url()).pathname;
    if (p.startsWith('/api/voice/')) calls.push(p);
  });
  await screen(page);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const staff = await context.newPage();
  await staff.goto('/');
  await expect(staff.getByText('Synced', { exact: true })).toBeVisible();
  const target = await page.locator('.code').textContent();
  await page.getByRole('button', { name: 'Enable sound' }).click();
  await expect(page.getByText('Announcements on')).toBeVisible();
  expect(calls).toHaveLength(0);
  await staff.getByLabel('Search patients').fill(target!);
  await staff.locator('tbody .icon').first().click();
  await staff.getByRole('button', { name: 'Announce again' }).click();
  await expect(page.getByText('Speaking · አማርኛ')).toBeVisible();
  await expect(page.getByText('Speaking · English')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Announcements on')).toBeVisible();
  expect(calls.map((url) => url.split('/')[3])).toEqual(['am', 'en']);
  await page.getByLabel('Announcement language').selectOption('en');
  await page.getByRole('button', { name: 'Replay' }).click();
  await expect(page.getByText('Speaking · English')).toBeVisible();
  await page.getByRole('button', { name: 'Mute' }).click();
  await expect(page.getByText('Sound off')).toBeVisible();
  await page.getByLabel('Announcement language').selectOption('am');
  await page.getByRole('button', { name: 'Enable sound' }).click();
  await page.getByRole('button', { name: 'Replay' }).click();
  await expect(page.getByText('Speaking · አማርኛ')).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText(/Connection lost/)).toBeVisible();
  await expect(page.locator('.code')).toHaveCount(0);
  await context.setOffline(false);
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  await expect(page.getByText('Announcements on')).toBeVisible();
  expect(calls.map((url) => url.split('/')[3])).toEqual(['am', 'en', 'en', 'am']);
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText(/Connection lost/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Announcement language')).toHaveValue('am');
  await expect(page.getByText('Sound off')).toBeVisible();
  expect((await request.get('/api/display')).status()).toBe(200);
});

test('an installed voice failure uses local speech, and a failed fallback leaves the call visible', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ localService: true, lang: 'en-US' }],
        speak: (u: SpeechSynthesisUtterance) =>
          u.onerror?.(new Event('error') as SpeechSynthesisErrorEvent),
        cancel: () => {},
      },
    });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class {} });
  });
  await screen(page);
  await page.getByLabel('Announcement language').selectOption('en');
  await page.getByRole('button', { name: 'Enable sound' }).click();
  const code = await page.locator('.code').textContent();
  const wav = page.waitForResponse(
    (res) => res.url().includes('/api/voice/en/') && res.status() === 200,
  );
  await page.getByRole('button', { name: 'Replay' }).click();
  expect((await wav).headers()['content-type']).toContain('audio/wav');
  await expect(page.getByText('Speaking · English')).toBeVisible();
  await page.getByRole('button', { name: 'Mute' }).click();
  await page.route('**/api/voice/**', (route) => route.fulfill({ status: 503 }));
  await page.getByRole('button', { name: 'Enable sound' }).click();
  await page.getByRole('button', { name: 'Replay' }).click();
  await expect(page.getByText(/English audio unavailable/)).toBeVisible();
  await expect(page.locator('.code')).toHaveText(code!);
});

test('a successful claim enters the live display and a return clears it during playback', async ({
  page,
  request,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'speechSynthesis', { value: undefined }),
  );
  await screen(page);
  const staff: Snapshot = await (await request.get('/api/queue')).json();
  const t = staff.tickets.find((t) => t.status === 'waiting')!;
  const station = ['room1', 'room2', 'room3', 'room4'].find(
    (room) => !staff.tickets.some((t) => t.status === 'consulting' && t.owner === room),
  );
  await page.getByRole('button', { name: 'Enable sound' }).click();
  const claim = { id: randomUUID(), action: 'claim', ticket: t.id, version: t.version, station };
  expect((await request.post('/api/commands', { data: claim })).status()).toBe(201);
  await expect(page.locator('.code')).toHaveText('A-' + String(t.number).padStart(3, '0'));
  await expect(page.getByText('Speaking · አማርኛ')).toBeVisible();
  expect(
    (
      await request.post('/api/commands', {
        data: { ...claim, id: randomUUID(), action: 'return', version: t.version + 1 },
      })
    ).status(),
  ).toBe(201);
  await expect(page.getByText('Announcements on')).toBeVisible();
  await expect(page.locator('.code')).not.toHaveText('A-' + String(t.number).padStart(3, '0'));
});

test('voice endpoint rejects free-form input and the dashboard measures real traffic without counting itself', async ({
  page,
  request,
}) => {
  const start = await metrics(request);
  const again = await metrics(request);
  expect(again.overall.count).toEqual(start.overall.count);
  for (const path of ['am/name/room3', 'fr/29/room1', 'en/42/room6', 'am/0/room1']) {
    expect((await request.get('/api/voice/' + path)).status()).toBe(400);
  }
  const data = {
    id: randomUUID(),
    action: 'register',
    name: 'Test Visitor',
    service: 'Laboratory',
    station: 'reception',
    arrived: new Date().toISOString(),
  };
  for (let i = 0; i < 2; i++)
    expect((await request.post('/api/commands', { data })).status()).toBe(201);
  expect(
    (await request.post('/api/commands', { data: { ...data, name: 'Other Visitor' } })).status(),
  ).toBe(409);
  const r = await metrics(request);
  expect(r.replays).toEqual(start.replays + 1);
  expect(r.routes.commands.conflicts).toEqual(start.routes.commands.conflicts + 1);
  expect(r.routes.voice.rejected).toEqual(start.routes.voice.rejected + 4);
  expect(JSON.stringify(r)).not.toContain(data.name);
  await page.goto('/');
  await page.getByRole('button', { name: 'Performance' }).click();
  await expect(page.getByText('API performance')).toBeVisible();
  await expect(page.locator('.breakdown tbody tr')).toHaveCount(4);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText(/^Paused/)).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByText(/^Live ·/)).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.screenshot({ path: 'test-results/performance.png' });
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await expect(page.locator('.breakdown tbody tr').first().locator('td')).toHaveCount(7);
  expect(
    await page.locator('.metrics-scroll').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'test-results/metrics-phone.png', fullPage: true });
});
test('Amharic prefers the local pack, falls back only on failure, and keeps the English device voice', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const voices = [
      { localService: false, lang: 'am-ET', name: 'online' },
      { localService: true, lang: 'am-ET', name: 'Amharic device' },
      { localService: true, lang: 'en-US', name: 'English device' },
    ];
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class {
        constructor(public text: string) {}
      },
    });
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => voices,
        speak: (u: SpeechSynthesisUtterance) => {
          const trace = JSON.parse(sessionStorage.getItem('spoken') || '[]');
          trace.push([u.voice?.name, u.rate, u.text]);
          sessionStorage.setItem('spoken', JSON.stringify(trace));
          u.onend?.(new Event('end') as SpeechSynthesisEvent);
        },
        cancel: () => {},
      },
    });
  });
  await page.route('**/api/display', (route) =>
    route.fulfill({
      json: { revision: 4, waiting: [], total: 0, calls: [{ revision: 4, number: 28, room: 'room1' }] },
    }),
  );
  await screen(page);
  const trace = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('spoken') || '[]'));
  const language = page.getByLabel('Announcement language');
  const replay = page.getByRole('button', { name: 'Replay' });
  await language.selectOption('am');
  await page.getByRole('button', { name: 'Enable sound' }).click();
  const request = page.waitForResponse((r) => r.url().endsWith('/api/voice/am/28/room1'));
  await replay.click();
  const response = await request;
  expect(response.status()).toBe(200);
  expect((await response.body()).readUInt32LE(24)).toBe(16000);
  await expect(page.getByText('Speaking · አማርኛ')).toBeVisible();
  expect(await trace()).toEqual([]);
  await language.selectOption('en');
  await replay.click();
  await expect
    .poll(trace)
    .toEqual([['English device', 0.92, 'Ticket A, zero, two, eight. Please go to room one.']]);
  await page.route('**/api/voice/am/**', (route) => route.fulfill({ status: 503 }));
  await language.selectOption('am');
  await replay.click();
  await expect.poll(trace).toEqual([
    ['English device', 0.92, 'Ticket A, zero, two, eight. Please go to room one.'],
    ['Amharic device', 0.92, 'ተራ ቁጥር ኤ፣ ዜሮ፣ ሁለት፣ ስምንት። አሁን እባክዎ ወደ ክፍል ቁጥር አንድ ይሂዱ።'],
  ]);
});
// A damaged or missing Amharic pack must never silence the English call.
test('bilingual playback still speaks English and retains the ticket when Amharic fails', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined });
  });
  const voices: string[] = [];
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/api/voice/')) voices.push(path);
  });
  await page.route('**/api/display', (route) =>
    route.fulfill({
      json: { revision: 4, waiting: [], total: 0, calls: [{ revision: 4, number: 9, room: 'room4' }] },
    }),
  );
  await page.route('**/api/voice/am/**', (route) => route.fulfill({ status: 503 }));
  await screen(page);
  await page.getByRole('button', { name: 'Enable sound' }).click();
  const english = page.waitForResponse((r) => r.url().endsWith('/api/voice/en/9/room4'));
  await page.getByRole('button', { name: 'Replay' }).click();
  await expect(page.getByText(/Amharic audio unavailable/)).toBeVisible();
  expect((await english).status()).toBe(200);
  await expect(page.getByRole('button', { name: 'Replay' })).toBeDisabled();
  await expect(page.locator('.code')).toHaveText('A-009');
  await expect(page.getByText('Room 4', { exact: true })).toBeVisible();
  expect(voices).toEqual(['/api/voice/am/9/room4', '/api/voice/en/9/room4']);
});
