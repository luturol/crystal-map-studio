import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { canvas, openMap, pixel } from './fixture';

// In the fixture's grass tileset, block 1 is all tile 1 (color 1 in red, palette 1), and
// block 2 is all tile $81 (color 1 in green, palette 2). Tile 5 is also color 1, in brown.
const RED = [74, 82, 8, 255];
const GREEN = [82, 82, 8, 255];
const YELLOW = [99, 82, 8, 255];
const BROWN = [107, 82, 8, 255];

const open = async (page: Page) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('tab', { name: 'Tilesets' }).click();
  await page.getByText('TilesetGrass', { exact: true }).click();
  await expect(page.getByRole('group', { name: 'Block editor' })).toBeVisible();
};
const choose = (page: Page, list: 'Blocks' | 'Tiles', name: string) =>
  page
    .getByRole('listbox', { name: list })
    .getByRole('option', { name, exact: true })
    .click();
const cell = (page: Page, row: number, column: number) =>
  page.getByRole('button', { name: `Row ${row}, column ${column}:` });
const editorPixel = (page: Page, x: number, y: number) =>
  page
    .locator('.block-editor canvas')
    .first()
    .evaluate(
      (element: HTMLCanvasElement, [left, top]) =>
        Array.from(element.getContext('2d')?.getImageData(left, top, 1, 1).data ?? []),
      [x, y] as const,
    );
const backToMap = async (page: Page) => {
  await page.getByRole('tab', { name: 'Maps' }).click();
  await expect(canvas(page)).toBeVisible();
};
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

test('shows a tileset', async ({ page }) => {
  await open(page);
  await expect(page.getByText('Changes here affect 2 maps.')).toBeVisible();
  await expect(page.getByText('4 of 128 blocks.')).toBeVisible();
  await expect.poll(() => editorPixel(page, 0, 0)).toEqual(RED);
  // 96 tiles in the first bank, and 8 in the second.
  await expect(
    page.getByRole('listbox', { name: 'Tiles' }).getByRole('option'),
  ).toHaveCount(104);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('places tiles in a block, which changes maps', async ({ page }) => {
  await open(page);
  await choose(page, 'Tiles', 'Tile $81');
  const from = await cell(page, 1, 1).boundingBox();
  const to = await cell(page, 1, 3).boundingBox();
  if (!from || !to) throw new Error('No block');
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + 20, { steps: 10 });
  await page.mouse.up();
  for (const x of [0, 8, 16]) {
    await expect.poll(() => editorPixel(page, x, 0)).toEqual(GREEN);
  }
  expect(await editorPixel(page, 24, 0)).toEqual(RED);
  await expect(page.getByText('Edits not saved')).toBeVisible();
  await expect(page.getByRole('treeitem', { name: 'TilesetGrass edited' })).toBeVisible();

  await backToMap(page);
  await expect.poll(() => pixel(page, 32, 0)).toEqual(GREEN);

  // One drag is one step, and undoing it shows the tileset again.
  await undo(page);
  await expect(page.getByRole('group', { name: 'Block editor' })).toBeVisible();
  await expect.poll(() => editorPixel(page, 0, 0)).toEqual(RED);
  await expect(page.getByText('not saved')).toBeHidden();
  await backToMap(page);
  await expect.poll(() => pixel(page, 32, 0)).toEqual(RED);
});

test('selects and places tiles with the right button and the keyboard', async ({
  page,
}) => {
  await open(page);
  await choose(page, 'Blocks', 'Block $02');
  await cell(page, 2, 2).click({ button: 'right' });
  await expect(page.getByText('Tile: $81')).toBeVisible();
  await choose(page, 'Blocks', 'Block $01');
  await cell(page, 4, 4).press('Enter');
  await expect(
    page.getByRole('button', { name: 'Row 4, column 4: tile $81' }),
  ).toBeVisible();
  await page.getByRole('listbox', { name: 'Tiles' }).press('ArrowRight');
  await expect(page.getByText('Tile: $82')).toBeVisible();
});

test('changes the palette of a tile everywhere', async ({ page }) => {
  await open(page);
  await choose(page, 'Tiles', 'Tile $01');
  await page.getByLabel('Palette').selectOption('YELLOW');
  await expect.poll(() => editorPixel(page, 0, 0)).toEqual(YELLOW);
  await choose(page, 'Blocks', 'Block $03');
  await expect.poll(() => editorPixel(page, 8, 0)).toEqual(YELLOW);
  expect(await editorPixel(page, 8, 8)).toEqual(BROWN);
  await backToMap(page);
  await expect.poll(() => pixel(page, 32, 0)).toEqual(YELLOW);
});

test('changes collision, which shows on maps', async ({ page }) => {
  await open(page);
  const topLeft = page.getByRole('combobox', { name: 'Top left' });
  await expect(topLeft).toHaveValue('COLL_FLOOR');
  await topLeft.selectOption('COLL_WATER');
  await backToMap(page);
  await page.getByLabel('Collision', { exact: true }).check();
  await canvas(page).hover({ position: { x: 64 + 10, y: 10 } });
  await expect(page.getByText('Block $01 at 1, 0: COLL_WATER')).toBeVisible();
  await page.getByRole('tab', { name: 'Tilesets' }).click();
  await choose(page, 'Blocks', 'Block $00');
  await expect(page.getByText('The game never shows block 0')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('adds a block that maps can use', async ({ page }) => {
  await open(page);
  await choose(page, 'Blocks', 'Block $02');
  await page.getByRole('button', { name: 'New block like $02' }).click();
  await expect(page.getByRole('heading', { name: 'Block $04' })).toBeVisible();
  await expect(page.getByText('5 of 128 blocks.')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Top left' })).toHaveValue(
    'COLL_HOP_DOWN',
  );
  await expect(page.getByText('Edits not saved')).toBeVisible();

  await backToMap(page);
  await page.getByRole('option', { name: 'Block $04' }).click();
  await canvas(page).click({ position: { x: 64 + 20, y: 20 } });
  await expect.poll(() => pixel(page, 32, 0)).toEqual(GREEN);
  // Removing the block leaves the map's block without graphics.
  await undo(page);
  await undo(page);
  await expect(page.getByText('4 of 128 blocks.')).toBeVisible();
});

test('opens a map that uses the tileset', async ({ page }) => {
  await open(page);
  await page.getByLabel('Colors of').selectOption('TestBeach');
  await page.getByRole('button', { name: 'Open TestBeach' }).click();
  await expect(page.getByRole('img', { name: /^TestBeach/ })).toBeVisible();
});
