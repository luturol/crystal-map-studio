import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { canvas, openMap, pixel } from './fixture';

// TestField has a warp at 6, 1 to warp 1 of TEST_HOUSE_A, which leads back. It connects to
// the east with TEST_BEACH, which does not connect back. A step is 32 px at 2×.
const tool = (page: Page, name: string) =>
  page
    .getByRole('group', { name: 'Tools' })
    .getByRole('button', { name, exact: true })
    .click();
const panel = (page: Page, name: string) => page.getByRole('region', { name });
const warp = (page: Page, name: RegExp) =>
  page.getByRole('group', { name: 'Map view' }).getByRole('button', { name });
const validation = (page: Page) => panel(page, 'Validation');
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

test('moves a warp by dragging, as one step to undo', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await tool(page, 'Warps');
  const marker = warp(page, /^Warp 1 to TEST_HOUSE_A/);
  const start = await marker.boundingBox();
  if (!start) throw new Error('No warp');
  const [x, y] = [start.x + 16, start.y + 16];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 64, y + 40, { steps: 8 });
  await page.mouse.move(x - 128, y + 96, { steps: 8 });
  await page.mouse.up();

  const warps = panel(page, 'Warps');
  await expect(warps.getByLabel('X', { exact: true })).toHaveValue('2');
  await expect(warps.getByLabel('Y', { exact: true })).toHaveValue('4');
  await expect(page.getByRole('treeitem', { name: 'TestField edited' })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await undo(page);
  await expect(warps.getByLabel('X', { exact: true })).toHaveValue('6');
  await expect(page.getByText('not saved')).toBeHidden();
});

test('moves a warp from the keyboard, and typing does not zoom', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('group', { name: 'Map view' }).press('w');
  await warp(page, /^Warp 1/).press('ArrowLeft');
  const x = panel(page, 'Warps').getByLabel('X', { exact: true });
  await expect(x).toHaveValue('5');
  await x.fill('');
  await x.pressSequentially('-1');
  await expect(validation(page)).toContainText('TEST_FIELD: warp 1 is outside the map');
  await expect(page.getByText('2×')).toBeVisible();
});

test('adds a warp, sets where it leads, and follows it', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await tool(page, 'Warps');
  const warps = panel(page, 'Warps');
  await warps.getByRole('button', { name: 'Add warp' }).click();
  await expect(warp(page, /^Warp 2/)).toBeVisible();
  // It is put in the middle of the map, on a door.
  await expect(warps).not.toContainText('because the floor is');
  await warps.getByLabel('X', { exact: true }).fill('5');
  await expect(warps).toContainText('because the floor is COLL_FLOOR');

  await warps.getByLabel('Destination map').selectOption('TEST_HOUSE_B');
  await expect(warps).toContainText('leads to TEST_HOUSE_B, but to none of its warps');
  await warps.getByLabel('Destination map').selectOption('TEST_HOUSE_A');
  await expect(warps.getByLabel('Destination warp')).toHaveValue('1');
  await warps.getByRole('button', { name: 'Open destination' }).click();
  await expect(page.getByRole('img', { name: /^TestHouseA/ })).toBeVisible();
  await expect(warps).toContainText(
    'Deleting it leaves warps of TEST_FIELD without a destination',
  );
});

test('corrects other maps when a warp is deleted', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await tool(page, 'Warps');
  const warps = panel(page, 'Warps');
  await warps.getByRole('button', { name: /^1\. TEST_HOUSE_A/ }).click();
  await warps.getByRole('button', { name: 'Delete warp' }).click();
  await expect(warps).toContainText('This map has no warps');
  await expect(validation(page)).toContainText(
    'TEST_HOUSE_A: warp 1 leads to TEST_FIELD, but to none of its warps',
  );
  await expect(page.getByRole('treeitem', { name: 'TestHouseA edited' })).toBeVisible();

  // Undoing shows the map where it happened.
  await page.getByText('TestHouseA').click();
  await expect(page.getByRole('img', { name: /^TestHouseA/ })).toBeVisible();
  await undo(page);
  await expect(page.getByRole('img', { name: /^TestField/ })).toBeVisible();
  await expect(validation(page)).not.toContainText('none of its warps');
});

test('does not edit warps it could not read', async ({ page }) => {
  await openMap(page, 'Coast', 'TestBeach');
  await tool(page, 'Warps');
  await expect(panel(page, 'Warps')).toContainText('cannot be edited');
});

test('connects maps both ways and shows their edges', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await expect(validation(page)).toContainText('has no connection back');
  await tool(page, 'Connections');
  const connections = panel(page, 'Connections');
  const east = connections.getByRole('group', { name: 'East' });
  await expect(east.getByLabel('Map')).toHaveValue('TEST_BEACH');
  const around = page.locator('.map-surroundings canvas');
  await expect(around).toHaveAttribute('width', String((4 + 6) * 32));
  const edge = (x: number, y: number) =>
    around.evaluate(
      (element: HTMLCanvasElement, [left, top]) =>
        Array.from(element.getContext('2d')?.getImageData(left, top, 1, 1).data ?? []),
      [x * 32, y * 32] as const,
    );
  // TestBeach starts with block 1, in this map's colors.
  const block1 = await pixel(page, 32, 0);
  await expect.poll(() => edge(7, 3)).toEqual(block1);

  await east.getByLabel('Blocks down').fill('1');
  await expect.poll(() => edge(7, 4)).toEqual(block1);
  expect(await edge(7, 3)).not.toEqual(block1);
  await expect(validation(page)).not.toContainText('has no connection back');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await east.getByRole('button', { name: 'Open TEST_BEACH' }).click();
  await expect(page.getByRole('img', { name: /^TestBeach/ })).toBeVisible();
  const west = connections.getByRole('group', { name: 'West' });
  await expect(west.getByLabel('Map')).toHaveValue('TEST_FIELD');
  await expect(west.getByLabel('Blocks down')).toHaveValue('-1');

  await west.getByLabel('Map').selectOption('None');
  await page.getByText('TestField edited').click();
  await expect(east.getByLabel('Map')).toHaveValue('');
});

test('keeps links in place when a map is resized', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('menuitem', { name: 'Map', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Resize map…' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Left').fill('1');
  await dialog.getByLabel('Top').fill('2');
  await dialog.getByRole('button', { name: 'Resize map' }).click();
  await tool(page, 'Connections');
  await expect(panel(page, 'Connections').getByLabel('Blocks down')).toHaveValue('2');
  await tool(page, 'Warps');
  await warp(page, /^Warp 1/).click();
  await expect(panel(page, 'Warps').getByLabel('X', { exact: true })).toHaveValue('8');
  await expect(panel(page, 'Warps').getByLabel('Y', { exact: true })).toHaveValue('5');
});

test('zooms with the surroundings shown', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByLabel('Surroundings').check();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  expect((await canvas(page).boundingBox())?.width).toBe(128 * 3);
  const around = await page.locator('.map-surroundings').boundingBox();
  expect(around?.width).toBe((4 + 6) * 32 * 3);
});
