import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { canvas, openMap, pixel } from './fixture';

const menu = async (page: Page, item: string) => {
  await page.getByRole('menuitem', { name: 'Map', exact: true }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
};
const size = (page: Page) =>
  canvas(page).evaluate((element: HTMLCanvasElement) => [element.width, element.height]);
const block = async (page: Page, x: number, y: number) => {
  await canvas(page).hover({ position: { x: x * 64 + 20, y: y * 64 + 20 } });
  return page.locator('.map-pointer').textContent();
};
const BLOCK_1 = [74, 82, 8, 255];

test('resizes a map, warns what it affects, and undoes it', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await menu(page, 'Resize map…');
  const dialog = page.getByRole('dialog', { name: 'Resize TestField' });
  await dialog.getByLabel('Left').fill('1');
  await dialog.getByLabel('Right').fill('-2');
  await expect(dialog).toContainText('New size: 3 × 3 blocks');
  await expect(dialog).toContainText('6 blocks will be removed');
  await expect(dialog).toContainText('warp 1 would be outside the new size');
  await expect(dialog).not.toContainText('character would be');
  await expect(dialog).toContainText('positions in its scripts keep their old values');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await dialog.getByRole('button', { name: 'Resize map' }).click();

  await expect.poll(() => size(page)).toEqual([96, 96]);
  await expect.poll(() => pixel(page, 64, 0)).toEqual(BLOCK_1);
  expect(await block(page, 0, 0)).toBe('Block $05 at 0, 0');
  await expect(page.getByRole('region', { name: 'Inspector' })).toContainText('3 × 3');
  await expect(page.getByText('Edits not saved')).toBeVisible();

  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => size(page)).toEqual([128, 96]);
  await expect.poll(() => pixel(page, 32, 0)).toEqual(BLOCK_1);
  await expect(page.getByText('not saved')).toBeHidden();
});

test('resizes maps that share a file together', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestHouseA');
  await menu(page, 'Resize map…');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Bottom').fill('1');
  await expect(dialog).toContainText('1 other map will also be resized: TestHouseB');
  await dialog.getByRole('button', { name: 'Resize map' }).click();
  await page.getByText('Coast').click();
  await page.getByText('TestHouseB').click();
  await expect(page.getByRole('img', { name: 'TestHouseB, 2 × 3 blocks' })).toBeVisible();
  await expect.poll(() => size(page)).toEqual([64, 96]);
});

test('refuses sizes the game cannot hold', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await menu(page, 'Resize map…');
  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: 'Resize map' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Right').fill('40');
  await dialog.getByLabel('Bottom').fill('40');
  await expect(dialog).toContainText("too large for the game's memory");
  await dialog.getByLabel('Right').fill('-4');
  await expect(dialog).toContainText('above zero');
  await expect(confirm).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('does not resize a map whose block file is too short', async ({ page }) => {
  await openMap(page, 'Coast', 'TestBeach');
  await menu(page, 'Resize map…');
  await expect(page.getByRole('dialog')).toContainText('is too short for it');
});

test('creates a map, paints it, resizes it and removes it', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await menu(page, 'New map…');
  const dialog = page.getByRole('dialog', { name: 'New map' });
  const create = dialog.getByRole('button', { name: 'Create map' });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await dialog.getByLabel('Name', { exact: true }).fill('TestField');
  await expect(dialog).toContainText('already has TestField');
  await expect(create).toBeDisabled();
  await dialog.getByLabel('Name', { exact: true }).fill('TestLake');
  await expect(dialog).toContainText('TEST_LAKE');
  await dialog.getByLabel('Width').fill('3');
  await dialog.getByLabel('Height').fill('2');
  await create.click();

  await expect(page.getByRole('img', { name: 'TestLake, 3 × 2 blocks' })).toBeVisible();
  await expect(page.getByRole('treeitem', { name: 'TestLake new' })).toBeVisible();
  // In its group's colors, all block 1.
  await expect.poll(() => pixel(page, 0, 0)).toEqual(BLOCK_1);

  await page.getByRole('option', { name: 'Block $02' }).click();
  await canvas(page).click({ position: { x: 20, y: 20 } });
  await expect.poll(() => pixel(page, 0, 0)).toEqual([82, 82, 8, 255]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => pixel(page, 0, 0)).toEqual(BLOCK_1);
  await expect(page.getByText('not saved')).toBeVisible();

  await menu(page, 'Resize map…');
  await page.getByLabel('Right').fill('1');
  await page.getByRole('button', { name: 'Resize map' }).click();
  await expect.poll(() => size(page)).toEqual([128, 64]);

  await menu(page, 'Remove new map…');
  await page.getByRole('button', { name: 'Remove map' }).click();
  await expect(page.getByRole('treeitem', { name: /TestLake/ })).toBeHidden();
  await expect(page.getByText('not saved')).toBeHidden();

  // Undoing brings it back, and shows it.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByRole('img', { name: 'TestLake, 4 × 2 blocks' })).toBeVisible();
});
