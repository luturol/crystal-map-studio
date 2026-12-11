import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { canvas, FIXTURE, openButton, openMap, pixel, stubPicker } from './fixture';

test('opens a project folder and shows a map', async ({ page }) => {
  await page.goto('/');
  await stubPicker(page);
  await openButton(page).click();
  await expect(page.getByRole('status')).toHaveText('fixture: 4 maps, 2 tilesets');
  await expect(page.getByRole('region', { name: 'Validation' })).toContainText(
    'needs 6 bytes but has 5',
  );

  await page.getByText('Meadow').click();
  await page.getByText('TestField', { exact: true }).click();
  await expect(page.getByRole('region', { name: 'Inspector' })).toContainText(
    'maps/TestField.blk',
  );

  await page.getByRole('tab', { name: 'Tilesets' }).click();
  await page.getByText('TilesetRoom').click();
  await expect(page.getByRole('region', { name: 'Inspector' })).toContainText(
    'gfx/tilesets/room.png',
  );
});

const width = async (page: Page) => (await canvas(page).boundingBox())?.width;

test('draws a map at the chosen time of day', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await expect(page.getByRole('img', { name: 'TestField, 4 × 3 blocks' })).toBeVisible();
  // Block 1, in red: palette 9 by day and 17 at night, color 1. See the fixture.
  await expect.poll(() => pixel(page, 32, 0)).toEqual([74, 82, 8, 255]);
  await page.getByLabel('Time').selectOption('Night');
  await expect.poll(() => pixel(page, 32, 0)).toEqual([140, 82, 8, 255]);
  // The border block, used for block 0, is not in this tileset.
  await expect(page.getByText('3 blocks use graphics')).toBeVisible();
});

test('zooms by whole steps and shows the grid and blocks', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  expect(await width(page)).toBe(256);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  expect(await width(page)).toBe(384);
  await page.getByRole('group', { name: 'Map view' }).press('-');
  expect(await width(page)).toBe(256);

  await page.getByLabel('Grid').check();
  await expect(page.locator('.map-grid')).toBeVisible();

  await canvas(page).hover({ position: { x: 64 * 3 + 5, y: 64 + 5 } });
  await expect(page.getByText('Block $03 at 3, 1')).toBeVisible();

  // Once the map is larger than the view, the point under the pointer stays there.
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: 'Zoom in' }).click();
  }
  expect(await width(page)).toBe(128 * 7);
  const view = await page.getByRole('group', { name: 'Map view' }).boundingBox();
  if (!view) throw new Error('The map view is not visible');
  const x = view.x + view.width / 2 + 60;
  await page.mouse.move(x, view.y + 100);
  const mapX = async (zoom: number) =>
    (x - ((await canvas(page).boundingBox())?.x ?? 0)) / zoom;
  const before = await mapX(7);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await expect.poll(() => width(page)).toBe(128 * 8);
  expect(Math.abs((await mapX(8)) - before)).toBeLessThan(0.5);

  // The zoom stays when another map is chosen.
  await page.getByText('TestHouseA', { exact: true }).click();
  await expect.poll(() => width(page)).toBe(64 * 8);
  await expect(page.getByText('Always day')).toBeVisible();
});

test('fits a large map in a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openMap(page, 'Meadow', 'TestField');
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Zoom in' }).click();
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  const view = await page.getByRole('group', { name: 'Map view' }).boundingBox();
  expect(view?.height).toBeGreaterThan(400);
});

test('imports a folder where the browser has no folder picker', async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'showDirectoryPicker');
  });
  await page.goto('/');
  const choosing = page.waitForEvent('filechooser');
  await openButton(page).click();
  await (await choosing).setFiles(FIXTURE);
  await expect(page.getByRole('status')).toHaveText('pokecrystal: 4 maps, 2 tilesets');
});

test('refuses a folder that is not a project, then recovers', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    Object.assign(window, {
      showDirectoryPicker: async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle('x', {
          create: true,
        }),
    });
  });
  await openButton(page).click();
  await expect(page.getByText('This folder is not a pokecrystal project')).toBeVisible();

  await stubPicker(page);
  await page.getByRole('button', { name: 'Open another folder…' }).click();
  await expect(page.getByRole('status')).toHaveText('fixture: 4 maps, 2 tilesets');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`has no detectable accessibility problems with a project in ${colorScheme} mode`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await stubPicker(page);
    await openButton(page).click();
    await page.getByText('Meadow').click();
    await page.getByText('TestField', { exact: true }).click();
    await expect(canvas(page)).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
