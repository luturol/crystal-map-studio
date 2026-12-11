import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { encodePng } from '@crystal-map-studio/assets';
import type { Color } from '@crystal-map-studio/core';
import { expect, test, type Page } from '@playwright/test';

import { canvas, FIXTURE, openMap, pixel } from './fixture';

const WHITE: Color = [255, 255, 255];
const RED: Color = [248, 80, 48];
const GREEN: Color = [0, 200, 0];

/** A PNG of one color, or of the four grays if none is given. */
async function png(width: number, height: number, color?: Color) {
  const pixels = new Uint8Array(width * height).fill(color ? 1 : 3);
  return Buffer.from(
    await encodePng({ width, height, pixels, ...(color && { palette: [WHITE, color] }) }),
  );
}
const open = async (page: Page) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('tab', { name: 'Assets' }).click();
  await expect(page.getByRole('group', { name: 'Gallery' })).toBeVisible();
};
const kind = (page: Page, name: string) =>
  page
    .getByRole('group', { name: 'Kinds of images' })
    .getByRole('button', { name })
    .click();
const thumbnail = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Gallery' }).getByRole('button', { name });
const replace = async (page: Page, buffer: Buffer) => {
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Replace…' }).click();
  await (await choosing).setFiles({ name: 'new.png', mimeType: 'image/png', buffer });
};
const unsaved = (page: Page) => page.getByText('Edits not saved');

test('shows the images of a project', async ({ page }) => {
  await open(page);
  await expect(thumbnail(page, 'girl').locator('img')).toBeVisible();
  await expect(page.getByText('2 images')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await kind(page, 'Pokémon');
  await thumbnail(page, 'cat front').click();
  // 40 × 80 pixels, at the largest whole scale.
  const image = page.getByRole('img', { name: 'cat front' });
  await expect(image).toHaveAttribute('width', '320');
  await expect(image).toHaveAttribute('height', '640');
  await expect(page.getByRole('region', { name: 'Inspector' })).toContainText(
    'gfx/pokemon/cat/front.png',
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.getByRole('searchbox', { name: 'Filter images' }).fill('girl');
  await page.getByRole('treeitem', { name: 'girl' }).click();
  await page.getByRole('button', { name: 'TestField', exact: true }).click();
  await expect(page.getByRole('img', { name: /^TestField/ })).toBeVisible();
});

test('replaces an image, which shows on maps, and saves it', async ({ page }) => {
  await open(page);
  await kind(page, 'Tilesets');
  await thumbnail(page, 'grass').click();
  await replace(page, await png(128, 56)); // All black.
  await expect(unsaved(page)).toBeVisible();
  await page.getByRole('button', { name: 'All images' }).click();
  await expect(thumbnail(page, 'grass (edited)')).toBeVisible();

  await page.getByRole('tab', { name: 'Maps' }).click();
  // Color 3 of palette 9.
  await expect.poll(() => pixel(page, 32, 0)).toEqual([74, 247, 8, 255]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByRole('img', { name: 'grass' })).toBeVisible();
  await expect(unsaved(page)).toBeHidden();
  await page.keyboard.press('ControlOrMeta+Shift+z');

  await page.keyboard.press('ControlOrMeta+s');
  const dialog = page.getByRole('dialog', { name: 'Save changes' });
  await expect(dialog).toContainText('gfx/tilesets/grass.png');
  await dialog.getByRole('button', { name: 'Save to project' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('tab', { name: 'Maps' }).click();
  await expect(canvas(page)).toBeVisible();
  await expect.poll(() => pixel(page, 32, 0)).toEqual([74, 247, 8, 255]);
});

test('refuses images the game cannot use, and says why', async ({ page }) => {
  await open(page);
  await thumbnail(page, 'girl').click();
  await replace(page, await png(16, 16));
  await expect(page.getByText('must be 16 × 96 pixels, but it is 16 × 16')).toBeVisible();
  await replace(page, await png(16, 96, RED));
  await expect(page.getByText('It also uses #f85030')).toBeVisible();
  await replace(page, Buffer.from('hello'));
  await expect(page.getByText('it is not a PNG')).toBeVisible();
  await expect(unsaved(page)).toBeHidden();
  await replace(page, await png(16, 96));
  await expect(page.getByText('The image was not replaced')).toBeHidden();
  await page.getByRole('button', { name: 'Restore original' }).click();
  await expect(unsaved(page)).toBeHidden();
});

test('does not save pictures whose palettes do not match', async ({ page }) => {
  await open(page);
  await kind(page, 'Pokémon');
  await thumbnail(page, 'cat back').click();
  await replace(page, await png(48, 48, GREEN));
  await expect(page.getByText('These images share a palette')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+s');
  const dialog = page.getByRole('dialog', { name: 'Save changes' });
  await expect(
    dialog.getByRole('group', { name: 'Problems to fix first' }),
  ).toContainText('gfx/pokemon/cat/back.png uses #00c800');
  await expect(dialog.getByRole('button', { name: 'Save to project' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  // Until the other one matches.
  await page.getByRole('button', { name: 'All images' }).click();
  await thumbnail(page, 'cat front').click();
  await replace(page, await png(40, 80, GREEN));
  await expect(page.getByText('These images share a palette')).toBeHidden();
  await page.keyboard.press('ControlOrMeta+s');
  await expect(dialog.getByRole('button', { name: 'Save to project' })).toBeEnabled();
});

test('exports an image exactly as the project has it', async ({ page }) => {
  await open(page);
  await thumbnail(page, 'girl').click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export PNG' }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe('girl.png');
  expect(readFileSync(await file.path())).toEqual(
    readFileSync(join(FIXTURE, 'gfx/sprites/girl.png')),
  );
});
