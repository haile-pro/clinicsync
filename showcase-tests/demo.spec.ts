import { test, expect, type Page } from '@playwright/test';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function desk(page: Page, path = './') {
  page.on('pageerror', (e) => console.error('Page error', e.message));
  await page.goto(path);
  await expect(button(page, 'Synced')).toBeVisible();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  expect(
    await page
      .locator('img')
      .evaluateAll((images) =>
        images.every((img) => img instanceof HTMLImageElement && img.naturalWidth > 0),
      ),
  ).toBeTruthy();
}

test('same-browser desks share a durable queue, separate profiles stay isolated', async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  const unexpected: string[] = [];
  context.on('request', (r) => {
    if (r.method() !== 'GET' || !r.url().startsWith(baseURL!) || r.url().includes('/api/'))
      unexpected.push(r.method() + ' ' + r.url());
  });
  await desk(page);
  await page.screenshot({ path: 'test-results/preview-desktop.png' });
  await button(page, 'Demo tools').click();
  await button(page, 'Go offline').click();
  await button(page, 'Check in patient').click();
  const name = page.getByLabel('Patient name');
  expect(await name.isEditable()).toBe(false);
  await button(page, 'Use sample patient').click();
  const sample = await name.inputValue();
  await button(page, 'Save offline').click();
  await expect(page.getByText('Pending sync').first()).toBeVisible();
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByLabel('Search patients').fill(sample);
  await expect(page.locator('tbody')).toContainText('Pending sync');
  await context.setOffline(false);
  await button(page, 'Reconnect').click();
  await expect(button(page, 'Synced')).toBeVisible();
  await expect(page.locator('tbody')).toContainText(sample);
  const second = await context.newPage();
  await desk(second, './?desk=room2');
  await second.getByLabel('Search patients').fill(sample);
  await expect(second.locator('tbody tr')).toHaveCount(1);
  await expect(second.locator('tbody')).toContainText(sample);
  await second.close();
  await button(page, 'Demo tools').click();
  await button(page, 'Run claim test').click();
  await expect(page.locator('.results .accepted')).toContainText('Claim accepted');
  await expect(page.locator('.results .warning')).toContainText('Conflict rejected');
  await button(page, 'Return test ticket').click();
  await button(page, 'Close').click();
  await button(page, 'Performance').click();
  await expect(page.getByText('Browser session')).toBeVisible();
  await expect(page.getByText('PGlite')).toBeVisible();
  const other = await browser.newContext({ baseURL });
  try {
    const visitor = await other.newPage();
    await desk(visitor);
    await visitor.getByLabel('Search patients').fill(sample);
    await expect(visitor.locator('tbody tr')).toHaveCount(0);
  } finally {
    await other.close();
  }
  expect(unexpected).toEqual([]);
});
test('standalone waiting room plays the two packaged voices without a backend', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'speechSynthesis', { value: undefined }),
  );
  await page.goto('./display.html');
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  await button(page, 'Enable sound').click();
  await button(page, 'Replay').click();
  await expect(page.getByText('Speaking · አማርኛ')).toBeVisible();
  await expect(page.getByText('Speaking · English')).toBeVisible();
  await expect(page.getByText('Announcements on')).toBeVisible();
  await page.setViewportSize({ width: 360, height: 790 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
