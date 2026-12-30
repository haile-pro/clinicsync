import { test, expect, type Page } from '@playwright/test';

function button(p: Page, name: string) {
  return p.getByRole('button', { name, exact: true });
}
async function open(p: Page, path = '/') {
  await p.goto(path);
  await expect(button(p, 'Synced')).toBeVisible();
  await expect(p.locator('tbody tr').first()).toBeVisible();
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
    await document.fonts.ready;
  });
}
async function register(p: Page, name: string, label = 'Save offline') {
  await button(p, 'Check in patient').click();
  await p.getByLabel('Patient name').fill(name);
  await button(p, label).click();
  await expect(p.getByRole('dialog')).toHaveCount(0);
}

test('desktop queue, service filter, search and mobile layout', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await open(page);
  for (const width of [1440, 1280, 1024, 768, 390, 375, 360, 320]) {
    await page.setViewportSize({ width, height: width > 1000 ? 940 : 844 });
    await expect(page.locator('h1')).toHaveText('Patient queue');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(
      await page.locator('.tabs').evaluate((tabs) => tabs.scrollWidth - tabs.clientWidth),
    ).toBeLessThanOrEqual(1);
    if ([1440, 390, 1024].includes(width))
      await page.screenshot({ path: 'test-results/clinic-' + width + '.png' });
  }
  await button(page, 'Filter').click();
  await page.locator('.popover').getByText('Dental care').click();
  await expect(page.locator('tbody tr').first()).toContainText('Dental care');
  await page.getByRole('searchbox').or(page.getByLabel('Search patients')).fill('missing patient');
  await expect(page.getByText('No matching visits.', { exact: false })).toBeVisible();
  await button(page, 'Show active queue').click();
  await button(page, 'Check in patient').click();
  await button(page, 'Use sample patient').click();
  await expect(page.getByLabel('Patient name')).not.toHaveValue('');
  await button(page, 'Cancel').click();
  expect(errors).toEqual([]);
});

test('navigation and filters stay usable on desktop and small screens', async ({ page }) => {
  await open(page);
  const sidebar = page.locator('aside');
  await button(page, 'Toggle navigation').click();
  await expect(sidebar).toBeHidden();
  await button(page, 'Toggle navigation').click();
  await expect(sidebar).toBeVisible();

  await page.setViewportSize({ width: 320, height: 730 });
  await button(page, 'Menu').click();
  await expect(sidebar).toBeVisible();
  await expect(sidebar.locator('.clinic')).toBeInViewport();
  await expect(sidebar.locator('.profile')).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(sidebar).toBeHidden();

  await button(page, 'Filter').click();
  await expect(page.locator('.popover')).toBeVisible();
  // A filter overlay must still cover the page when the table is translucent.
  await page.mouse.click(34, 86);
  await expect(page.locator('.popover')).toHaveCount(0);
  await expect(page.locator('h1')).toHaveText('Patient queue');
});

test('activity filter keeps the ticket visible and opens its details on mobile', async ({ page }) => {
  await open(page);
  await button(page, 'Activity log').click();
  await page.getByLabel('Filter activity').selectOption('claim');
  await expect(page.locator('.activity .log-item').first()).toBeVisible();
  await expect(page.locator('.activity .status:not(.consulting)')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 730 });
  const first = page.locator('.activity .log-item').first();
  await expect(first.locator('.log-ticket')).toBeVisible();
  const ticket = await first.locator('.log-ticket').innerText();
  await first.click();
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Ticket ' + ticket);
  await page.keyboard.press('Escape');
  await page.getByLabel('Filter activity').selectOption('');
  await button(page, 'Show more activity').click();
  await expect(page.locator('.activity .log-item').nth(25)).toBeVisible();
});

test('workstation identity and room status stay visible across layouts', async ({ page }) => {
  await open(page, '/?desk=room1');
  await button(page, 'Workstations').click();
  await expect(page.locator('.workstation')).toHaveCount(5);
  await expect(page.locator('.workstation[aria-current] h2')).toHaveText('Room 1');
  await expect(page.locator('.workstation .consulting')).toHaveCount(2);
  await expect(page.locator('.station-bottom a')).toHaveCount(5);
  await page.setViewportSize({ width: 320, height: 730 });
  await button(page, 'Room 1').click();
  const current = page.locator('dialog a[aria-current]');
  await expect(current).toHaveAttribute('href', '/?desk=room1');
  await expect(page.locator('dialog a')).toHaveCount(5);
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('sync center offers one reconnect action and shows offline visits until they sync', async ({
  page,
}) => {
  await open(page);
  await button(page, 'Sync center').click();
  await button(page, 'Go offline').click();
  await expect(button(page, 'Reconnect')).toHaveCount(1);
  await page.getByRole('button', { name: /^Patient queue/ }).click();
  await register(page, 'Sync Center Sample');
  await expect(page.locator('tbody tr').first()).toContainText('Pending sync');
  await button(page, 'Offline').click();
  await expect(page.locator('.saved-visit')).toHaveText(/Sync Center Sample/);
  await page.setViewportSize({ width: 320, height: 730 });
  await button(page, 'Reconnect').click();
  await expect(button(page, 'Synced')).toBeVisible();
  await expect(page.locator('.saved-visit')).toHaveCount(0);
  await button(page, 'Sync now').click();
  await expect(page.getByText('All saved visits have synced.')).toBeVisible();
});

test('reload while network is actually disconnected and replay once after reconnect', async ({
  page,
  context,
}) => {
  await open(page);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await expect(button(page, 'Offline')).toBeVisible();
  await register(page, 'Offline Tester');
  await expect(page.locator('tbody tr').first()).toContainText('Offline Tester');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByLabel('Search patients').fill('Offline Tester');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Pending sync');
  await context.setOffline(false);
  await expect(button(page, 'Synced')).toBeVisible();
  await expect(page.locator('tbody')).not.toContainText('Pending sync');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.reload();
  await expect(button(page, 'Synced')).toBeVisible();
  await page.getByLabel('Search patients').fill('Offline Tester');
  await expect(page.locator('tbody tr')).toHaveCount(1);
});

test('one isolated desk syncs a batch to another workstation in real time', async ({
  page,
  context,
}) => {
  const second = await context.newPage();
  await open(page);
  await open(second, '/?desk=room2');
  await button(page, 'Demo tools').click();
  await button(page, 'Go offline').click();
  for (let i = 0; i < 5; i++) await register(page, 'Sample Batch ' + String.fromCharCode(65 + i));
  await page.reload();
  await page.getByLabel('Search patients').fill('Sample Batch');
  await expect(page.locator('tbody tr')).toHaveCount(5);
  await second.getByLabel('Search patients').fill('Sample Batch');
  await expect(second.locator('tbody tr')).toHaveCount(0);
  await button(page, 'Reconnect').click();
  await expect(button(page, 'Synced')).toBeVisible();
  await expect(second.locator('tbody tr')).toHaveCount(5);
  await expect(second.locator('tbody')).not.toContainText('Pending sync');
  await second.close();
});

test('lost acknowledgement is retried with the original ID after reload', async ({ page }) => {
  await open(page);
  const ids: string[] = [];
  let drop = true;
  await page.route('**/api/queue', (route) => (drop ? route.abort() : route.continue()));
  await page.route('**/api/commands', async (route) => {
    ids.push(route.request().postDataJSON().id);
    const response = await route.fetch();
    if (drop) await route.abort();
    else await route.fulfill({ response });
  });
  await register(page, 'Replay Example', 'Add to queue');
  await expect.poll(() => ids.length).toBeGreaterThan(0);
  await expect(button(page, 'Offline')).toBeVisible();
  drop = false;
  await page.reload();
  await expect(button(page, 'Synced')).toBeVisible();
  await page.getByLabel('Search patients').fill('Replay Example');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  expect(ids.length).toBeGreaterThanOrEqual(2);
  expect(new Set(ids).size).toBe(1);
});

test('a new database can replace a cached higher revision on the same desk', async ({ page }) => {
  await open(page);
  await page.route('**/api/queue', (route) =>
    route.fulfill({
      json: {
        revision: 0,
        generation: 'fresh-database',
        events: [],
        tickets: [],
      },
    }),
  );
  await button(page, 'Sync center').click();
  await button(page, 'Sync now').click();
  await expect(page.getByText('#0', { exact: true })).toBeVisible();
  await page.unroute('**/api/queue');
  await button(page, 'Sync now').click();
  await expect(page.getByText('#0', { exact: true })).toHaveCount(0);
});

test('one refused registration stays pending while the next one syncs', async ({ page }) => {
  await open(page);
  await button(page, 'Demo tools').click();
  await button(page, 'Go offline').click();
  await register(page, 'Needs Review');
  await register(page, 'Accepted Example');
  await page.route('**/api/commands', (route) =>
    route.request().postDataJSON().name === 'Needs Review'
      ? route.fulfill({ status: 400, json: { message: 'Invalid visit.' } })
      : route.continue(),
  );
  await button(page, 'Reconnect').click();
  await expect(button(page, 'Review 1')).toBeVisible();
  await button(page, 'Review 1').click();
  await expect(page.locator('.saved-visit')).toHaveText(/Needs Review/);
  await expect(page.locator('.saved-visit')).toHaveCount(1);
  await page.unroute('**/api/commands');
  await button(page, 'Sync now').click();
  await expect(button(page, 'Synced')).toBeVisible();
  const { tickets } = await (await page.request.get('/api/queue')).json();
  for (const name of ['Needs Review', 'Accepted Example'])
    expect(tickets.filter((t: { name: string }) => t.name === name)).toHaveLength(1);
});
test('real competing claim requests generate one success and one conflict', async ({ page }) => {
  await open(page);
  const statuses: number[] = [];
  page.on('response', (r) => {
    if (r.url().endsWith('/commands')) statuses.push(r.status());
  });
  await button(page, 'Demo tools').click();
  await button(page, 'Run claim test').click();
  await expect(page.locator('.results .accepted')).toHaveText(/Claim accepted/);
  await expect(page.locator('.results .warning')).toHaveText(/Conflict rejected/);
  expect(statuses.sort()).toEqual([201, 409]);
  await page.screenshot({ path: 'test-results/competing-claims.png' });
  await button(page, 'Return test ticket').click();
  await expect(button(page, 'Run claim test')).toBeEnabled();
  await button(page, 'Close').click();
  await button(page, 'Call next').click();
  await button(page, 'Call patient').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page
    .getByRole('button', { name: /^In consultation/ })
    .first()
    .click();
  await page.locator('tbody .icon').first().click();
  await button(page, 'Complete visit').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
