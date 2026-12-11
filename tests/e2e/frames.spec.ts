import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';

import { expect, test, type Page } from '@playwright/test';

import { openMap } from './fixture';

// The fixture's cat has two frames. Its entrance is frame 0, and then frame 1, twice.
test.use({ viewport: { width: 1440, height: 1200 } });

const openCat = async (page: Page) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('tab', { name: 'Pokémon' }).click();
  await page.getByRole('treeitem', { name: 'Cat' }).click();
};
const frames = (page: Page) =>
  page.getByRole('list', { name: 'Frames' }).getByRole('button');
const steps = async (page: Page) =>
  (
    await page.getByRole('list', { name: 'Steps' }).getByRole('button').allInnerTexts()
  ).map((text) => text.replace(/^\d+\s*/, ''));
const color = (page: Page, frame: number) =>
  frames(page)
    .nth(frame)
    .locator('canvas')
    .evaluate((element: HTMLCanvasElement) =>
      Array.from(element.getContext('2d')?.getImageData(35, 39, 1, 1).data ?? []).join(),
    );

test('moves and duplicates frames, and the animation follows', async ({ page }) => {
  await openCat(page);
  const first = await color(page, 0);
  const second = await color(page, 1);
  expect(first).not.toBe(second);

  await frames(page).nth(1).click();
  await page.getByRole('button', { name: 'Move earlier' }).click();
  await expect.poll(() => color(page, 0)).toBe(second);
  await expect
    .poll(() => steps(page))
    .toEqual([
      'Frame 1, 10 ticks',
      'Repeat 2 times',
      'Frame 0, 20 ticks',
      'Back to step 3',
    ]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.getByRole('button', { name: 'Duplicate frame 0' }).click();
  await expect(frames(page)).toHaveText(['0', '1', '2']);
  await expect.poll(() => color(page, 1)).toBe(second);
  await expect
    .poll(() => steps(page))
    .toEqual([
      'Frame 2, 10 ticks',
      'Repeat 2 times',
      'Frame 0, 20 ticks',
      'Back to step 3',
    ]);

  // All three steps at once, and back.
  for (let undo = 0; undo < 2; undo++) await page.keyboard.press('ControlOrMeta+z');
  await expect(frames(page)).toHaveText(['0', '1']);
  await expect.poll(() => color(page, 0)).toBe(first);
});

test('exports and imports the steps of an animation', async ({ page }) => {
  await openCat(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export steps' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('anim.asm');
  expect(await readFile(await file.path(), 'utf8')).toBe(
    '\tframe 0, 10\n\tsetrepeat 2\n\tframe 1, 20\n\tdorepeat 2\n\tendanim\n',
  );

  const input = page.getByLabel('Steps to import');
  await input.setInputFiles({
    name: 'other.asm',
    mimeType: 'text/plain',
    buffer: Buffer.from('\tframe 1, 03\n\tframe 0, 30\n\tendanim\n'),
  });
  await expect.poll(() => steps(page)).toEqual(['Frame 1, 3 ticks', 'Frame 0, 30 ticks']);
  await input.setInputFiles({
    name: 'bad.asm',
    mimeType: 'text/plain',
    buffer: Buffer.from('\tld a, 3\n'),
  });
  await expect(page.getByText('it is not an animation')).toBeVisible();
  await expect.poll(() => steps(page)).toEqual(['Frame 1, 3 ticks', 'Frame 0, 30 ticks']);
});

test('shows a character that turns, facing each way', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('tab', { name: 'Library' }).click();
  await page.getByRole('button', { name: 'New picture…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New picture' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Guard');
  await dialog
    .getByRole('combobox', { name: 'Kind' })
    .selectOption({ label: 'Character that turns' });
  await dialog.getByRole('button', { name: 'Create picture' }).click();
  const facings = page.getByRole('region', { name: 'Facing each way' });
  await expect(facings.getByRole('img')).toHaveCount(4);
  await expect(facings.getByRole('img', { name: 'Facing right' })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('shows the frames of animated tiles, and draws on them', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('tab', { name: 'Assets' }).click();
  await page
    .getByRole('group', { name: 'Kinds of images' })
    .getByRole('button', { name: 'Tile animations' })
    .click();
  await page
    .getByRole('group', { name: 'Gallery' })
    .getByRole('button', { name: 'spring 1' })
    .click();
  const strip = page.getByRole('region', { name: 'Frames of this animation' });
  await expect(strip.getByRole('button')).toHaveText(['spring 1', 'spring 2']);
  await expect(strip).toContainText('tileset_anims.asm');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await strip.getByRole('button', { name: 'spring 2' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'spring 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Fill', exact: true }).click();
  await page
    .getByRole('img', { name: 'spring 2', exact: true })
    .click({ position: { x: 3, y: 3 } });
  await page.keyboard.press('ControlOrMeta+s');
  const save = page.getByRole('dialog', { name: 'Save changes' });
  await expect(save.locator('summary')).toHaveText(['gfx/tilesets/spring/2.png']);
});
