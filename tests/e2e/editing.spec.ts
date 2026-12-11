import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { canvas, openButton, openMap, pixel } from './fixture';

// The fixture's tileset has blocks 0 to 3, and TestField has 0, 1, 2, 3 in each row.
// At the default zoom of 2×, a block is 64 px wide.
const BLOCK_1 = [74, 82, 8, 255];
const BLOCK_2 = [82, 82, 8, 255];

const at = (x: number, y: number) => ({ x: x * 64 + 20, y: y * 64 + 20 });
const click = (page: Page, x: number, y: number) =>
  canvas(page).click({ position: at(x, y) });
async function drag(
  page: Page,
  from: [number, number],
  to: [number, number],
  button: 'left' | 'right' = 'left',
) {
  await canvas(page).hover({ position: at(...from) });
  await page.mouse.down({ button });
  await canvas(page).hover({ position: at(...to), force: true });
  await page.mouse.up({ button });
}
const choose = (page: Page, block: string) =>
  page.getByRole('option', { name: `Block ${block}` }).click();
const tool = (page: Page, name: string) =>
  page
    .getByRole('group', { name: 'Tools' })
    .getByRole('button', { name, exact: true })
    .click();
const expectBlock = (page: Page, x: number, y: number, color: number[]) =>
  expect.poll(() => pixel(page, x * 32, y * 32)).toEqual(color);
const unsaved = (page: Page) => page.getByText('not saved');

test('paints a stroke, then undoes and redoes it as one step', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await expect(unsaved(page)).toBeHidden();
  await choose(page, '$02');
  await drag(page, [1, 0], [1, 2]);
  for (const y of [0, 1, 2]) await expectBlock(page, 1, y, BLOCK_2);
  await expect(unsaved(page)).toContainText('1 map file edited');
  await expect(page.getByRole('treeitem', { name: 'TestField edited' })).toBeVisible();

  await page.keyboard.press('ControlOrMeta+z');
  for (const y of [0, 1, 2]) await expectBlock(page, 1, y, BLOCK_1);
  await expect(unsaved(page)).toBeHidden();

  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await page.getByRole('menuitem', { name: 'Redo' }).click();
  await expectBlock(page, 1, 2, BLOCK_2);
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expectBlock(page, 1, 1, BLOCK_2);
});

test('fills a region and draws a rectangle', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await tool(page, 'Fill');
  await choose(page, '$01');
  await click(page, 2, 1);
  for (const y of [0, 1, 2]) await expectBlock(page, 2, y, BLOCK_1);

  await tool(page, 'Rectangle');
  await choose(page, '$02');
  await drag(page, [3, 1], [1, 0]);
  await expectBlock(page, 1, 0, BLOCK_2);
  await expectBlock(page, 3, 1, BLOCK_2);
  await expectBlock(page, 1, 2, BLOCK_1);
});

test('picks blocks from the map with the right button', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await drag(page, [1, 0], [2, 0], 'right');
  await expect(page.getByText('Brush: 2 × 1 blocks')).toBeVisible();
  await click(page, 2, 1);
  await expectBlock(page, 2, 1, BLOCK_1);
  await expectBlock(page, 3, 1, BLOCK_2);
  await expectBlock(page, 1, 1, BLOCK_1);
});

test('keeps edits while another map or time is chosen', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await choose(page, '$02');
  await click(page, 1, 0);
  await page.getByLabel('Time').selectOption('Night');
  await expectBlock(page, 1, 0, [148, 82, 8, 255]);
  await page.getByText('TestHouseA', { exact: true }).click();
  await expect(page.getByRole('img', { name: /^TestHouseA/ })).toBeVisible();
  await page.getByText('TestField edited').click();
  await expectBlock(page, 1, 0, [148, 82, 8, 255]);
});

test('changes every map that shares a block file, and says so', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestHouseA');
  await expect(page.getByText('Editing this map also changes 1 other map')).toBeVisible();
  await choose(page, '$01');
  await click(page, 0, 0);
  await page.getByText('Coast').click();
  await expect(page.getByRole('treeitem', { name: 'TestHouseB edited' })).toBeVisible();
  await page.getByText('TestHouseB').click();
  await expect(page.getByRole('img', { name: /^TestHouseB/ })).toBeVisible();
  await canvas(page).hover({ position: at(0, 0) });
  await expect(page.getByText('Block $01 at 0, 0')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByText('Block $00 at 0, 0')).toBeVisible();
});

test('does not edit a map whose block file is too short', async ({ page }) => {
  await openMap(page, 'Coast', 'TestBeach');
  await expect(page.getByText('This map cannot be edited')).toBeVisible();
  await choose(page, '$02');
  await click(page, 0, 0);
  await expectBlock(page, 0, 0, BLOCK_1);
  await expect(unsaved(page)).toBeHidden();
});

test('works from the keyboard', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('listbox', { name: 'Blocks' }).press('ArrowRight');
  await expect(page.getByRole('option', { name: 'Block $02' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('group', { name: 'Map view' }).focus();
  for (const key of ['ArrowRight', 'ArrowRight', 'Enter']) await page.keyboard.press(key);
  await expectBlock(page, 1, 0, BLOCK_2);
  for (const key of ['r', 'ArrowDown', 'Space', 'ArrowDown', 'Space']) {
    await page.keyboard.press(key);
  }
  await expectBlock(page, 1, 1, BLOCK_2);
  await expectBlock(page, 1, 2, BLOCK_2);
});

test('asks before discarding edits', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await choose(page, '$02');
  await click(page, 1, 0);
  const close = async () => {
    await page.getByRole('menuitem', { name: 'File' }).click();
    await page.getByRole('menuitem', { name: 'Close project' }).click();
  };
  await close();
  const dialog = page.getByRole('dialog', { name: 'Discard your edits?' });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expectBlock(page, 1, 0, BLOCK_2);

  await close();
  await dialog.getByRole('button', { name: 'Discard edits' }).click();
  await expect(openButton(page)).toBeVisible();
  await expect(unsaved(page)).toBeHidden();
});

test('warns before leaving the page with edits', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await choose(page, '$02');
  await click(page, 1, 0);
  const warned = page.waitForEvent('dialog');
  await page.close({ runBeforeUnload: true });
  const warning = await warned;
  expect(warning.type()).toBe('beforeunload');
  await warning.dismiss();
  await expectBlock(page, 1, 0, BLOCK_2);
});
