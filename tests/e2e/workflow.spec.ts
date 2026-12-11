import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { canvas, openMap } from './fixture';

test.use({ viewport: { width: 1440, height: 1000 } });

const tab = (page: Page, name: string) => page.getByRole('tab', { name }).click();
const heading = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
const tileset = (page: Page) => page.getByRole('combobox', { name: 'Tileset' });
const save = async (page: Page) => {
  await page.keyboard.press('ControlOrMeta+s');
  const dialog = page.getByRole('dialog', { name: 'Save changes' });
  await dialog.getByRole('button', { name: 'Save to project' }).click();
  await expect(dialog).toBeHidden();
};
const textOf = (page: Page, path: string) =>
  page.evaluate(async (target) => {
    let folder = await (
      await navigator.storage.getDirectory()
    ).getDirectoryHandle('fixture');
    const parts = target.split('/');
    const name = parts.pop() ?? '';
    for (const part of parts) folder = await folder.getDirectoryHandle(part);
    return (await (await folder.getFileHandle(name)).getFile()).text();
  }, path);
/** A number for what the map looks like, or 0 while it is not drawn. */
const colors = (page: Page) =>
  canvas(page).evaluate((element: HTMLCanvasElement) => {
    const { width, height } = element;
    const data = element.getContext('2d')?.getImageData(0, 0, width, height).data;
    return Array.from(data ?? []).reduce(
      (hash, value) => (hash * 31 + value) % 1000003,
      0,
    );
  });

test('creates a tileset, edits it, and gives it to a map', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await expect.poll(() => colors(page)).not.toBe(0);
  const before = await colors(page);
  await page.getByRole('button', { name: 'Edit tileset' }).click();
  await heading(page, 'TilesetGrass');
  await page.getByRole('button', { name: 'Copy as new tileset…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New tileset' });
  const name = dialog.getByRole('textbox', { name: 'Name' });
  await name.fill('Room');
  await expect(dialog).toContainText('already has TILESET_ROOM');
  await name.fill('pine');
  await expect(dialog).toContainText('start with a capital letter');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await name.fill('PineForest');
  await dialog.getByRole('button', { name: 'Create tileset' }).click();
  await heading(page, 'TilesetPineForest');
  await expect(page.getByRole('listbox', { name: 'Tiles' })).toBeVisible();
  // One more block, in the copy alone.
  await page.getByRole('button', { name: /^New block like/ }).click();

  await tab(page, 'Maps');
  await tileset(page).selectOption('TILESET_PINE_FOREST');
  await expect.poll(() => colors(page)).toBe(before);
  await page.getByRole('button', { name: 'Edit tileset' }).click();
  await heading(page, 'TilesetPineForest');
  await expect(page.getByRole('button', { name: 'Remove tileset' })).toBeDisabled();

  await page.getByRole('button', { name: 'Draw tiles' }).click();
  await heading(page, 'pine_forest');
  await page.getByRole('button', { name: 'Fill', exact: true }).click();
  await page.getByRole('button', { name: 'Color 4', exact: true }).click();
  const drawing = page.getByRole('img', { name: 'pine_forest', exact: true });
  // In tile 1, of which the map's block 1 is made.
  const scale = ((await drawing.boundingBox())?.width ?? 0) / 128;
  await drawing.click({ position: { x: 12 * scale, y: 4 * scale } });
  await expect(page.getByRole('button', { name: 'Restore original' })).toBeVisible();
  await tab(page, 'Maps');
  await expect.poll(() => colors(page)).not.toBe(before);

  await save(page);
  expect(await textOf(page, 'data/maps/maps.asm')).toContain(
    'map TestField, TILESET_PINE_FOREST',
  );
  const size = async (path: string) => (await textOf(page, path)).length;
  expect(await size('data/tilesets/pine_forest_metatiles.bin')).toBeGreaterThan(
    await size('data/tilesets/grass_metatiles.bin'),
  );
  await expect(page.getByText('fixture: 4 maps, 3 tilesets')).toBeVisible();
  await expect(tileset(page)).toHaveValue('TILESET_PINE_FOREST');
  await expect(canvas(page)).toBeVisible();
});

test('undoes and removes a tileset', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('button', { name: 'Edit tileset' }).click();
  await page.getByRole('button', { name: 'Copy as new tileset…' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Pine');
  await page.getByRole('button', { name: 'Create tileset' }).click();
  await heading(page, 'TilesetPine');
  await page.getByRole('button', { name: 'Remove tileset' }).click();
  await expect(page.getByRole('treeitem', { name: 'TilesetPine' })).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await heading(page, 'TilesetPine');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByRole('treeitem', { name: 'TilesetPine' })).toHaveCount(0);
  await expect(page.getByText('Edits not saved.')).toBeHidden();
});

test('creates a map with a tileset of its own', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('menuitem', { name: 'Map', exact: true }).click();
  await page.getByRole('menuitem', { name: 'New map…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'New map' });
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('PineGrove');
  await dialog.getByRole('textbox', { name: /^Name of a new tileset/ }).fill('Pine');
  await dialog.getByRole('button', { name: 'Create map' }).click();
  await heading(page, 'PineGrove');
  await expect(tileset(page)).toHaveValue('TILESET_PINE');
  await save(page);
  expect(await textOf(page, 'data/maps/maps.asm')).toContain(
    'map PineGrove, TILESET_PINE',
  );
  await expect(page.getByText('fixture: 5 maps, 3 tilesets')).toBeVisible();
});

test('makes a look for a character on a map, and loads it outdoors', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('button', { name: 'Events', exact: true }).click();
  await page
    .getByRole('button', { name: /^Character 1/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'New look for it…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New character' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Pine Keeper');
  await dialog.getByRole('button', { name: 'Create character' }).click();
  await expect(page.getByRole('combobox', { name: 'Looks like' })).toHaveValue(
    'SPRITE_PINE_KEEPER',
  );
  await expect(page.getByText('do not load it')).toBeHidden();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Open what it looks like' }).click();
  await heading(page, 'Pine Keeper');
  await page.keyboard.press('ControlOrMeta+z');
  // All of it at once.
  await expect(page.getByText('Edits not saved.')).toBeHidden();
});

test('lists what was edited, and where', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('button', { name: 'Edit tileset' }).click();
  await page.getByRole('button', { name: /^New block like/ }).click();
  await tab(page, 'Trainers');
  await page.getByRole('treeitem', { name: 'Fan' }).click();
  await page.getByRole('textbox', { name: 'Name in battle' }).fill('LOVER');
  await tab(page, 'Pokémon');
  await page.getByRole('treeitem', { name: 'Cat' }).click();
  await page.getByRole('button', { name: /^Add a copy of frame/ }).click();

  await page.getByRole('button', { name: 'Edits not saved.' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edits not saved' });
  await expect(dialog.getByRole('listitem')).toHaveText([
    'Tileset TilesetGrass',
    'Trainer Fan',
    'Pokémon Cat',
  ]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await dialog.getByRole('button', { name: 'Trainer Fan' }).click();
  await expect(dialog).toBeHidden();
  await heading(page, 'Fan');

  await page.getByRole('menuitem', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Review edits…' }).click();
  await dialog.getByRole('button', { name: 'Save changes…' }).click();
  await page
    .getByRole('dialog', { name: 'Save changes' })
    .getByRole('button', { name: 'Save to project' })
    .click();
  await page.getByRole('button', { name: 'Saved. Build and test the game…' }).click();
  const guide = page.getByRole('dialog', { name: 'Build and test the game' });
  await expect(guide).toContainText('fixture');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await guide.getByRole('button', { name: 'Close' }).click();
  await expect(guide).toBeHidden();
});
