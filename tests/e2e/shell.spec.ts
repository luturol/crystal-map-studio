import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('loads without errors and without contacting any other server', async ({
  page,
  baseURL,
}) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== baseURL) problems.push(request.url());
  });

  await page.goto('/');
  await expect(page).toHaveTitle('Crystal Map Studio');
  await expect(page.getByRole('tabpanel', { name: 'Maps' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('keeps working offline once loaded', async ({ page, context }) => {
  await page.goto('/');
  await context.setOffline(true);
  await page.getByRole('tab', { name: 'Assets' }).click();
  await expect(page.getByRole('tabpanel', { name: 'Assets' })).toBeVisible();
});

test('remembers theme and layout after a reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('menuitem', { name: 'View' }).click();
  await page.getByRole('menuitemradio', { name: 'Dark theme' }).click();
  await page.keyboard.press('ControlOrMeta+b');
  await expect(page.getByRole('region', { name: 'Project explorer' })).toBeHidden();
  await page.waitForTimeout(500); // Saving is delayed by 150 ms and has no visible sign.

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('tabpanel', { name: 'Maps' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Project explorer' })).toBeHidden();
});

test('resizes a panel by dragging its edge', async ({ page }) => {
  await page.goto('/');
  const handle = page.getByRole('separator', { name: 'Resize project explorer' });
  await handle.hover();
  await page.mouse.down();
  await page.mouse.move(300, 300, { steps: 5 });
  await page.mouse.move(350, 300);
  await page.mouse.up();
  await page.mouse.move(400, 300);
  const width = Number(await handle.getAttribute('aria-valuenow'));
  expect(Math.abs(width - 350)).toBeLessThanOrEqual(2);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`has no detectable accessibility problems in ${colorScheme} mode`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await expect(page.getByRole('tabpanel', { name: 'Maps' })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    await page.getByRole('menuitem', { name: 'File' }).click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}

test('does not scroll sideways in a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('tabpanel', { name: 'Maps' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test('allows only its own code, and no connections', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('banner').or(page.getByRole('menubar')).first(),
  ).toBeVisible();
  const [ranInline, connected] = await page.evaluate(async () => {
    const script = document.createElement('script');
    script.textContent = 'window.ranInline = true';
    document.head.append(script);
    const reached = await fetch(location.href).then(
      () => true,
      () => false,
    );
    return ['ranInline' in window, reached];
  });
  expect(ranInline).toBe(false);
  expect(connected).toBe(false);
});
