import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { openMap } from './fixture';

// The fixture's cat has two frames. Its entrance is frame 0, and then frame 1, twice.
test.use({ viewport: { width: 1440, height: 1100 } });

const open = async (page: Page) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('tab', { name: 'Pokémon' }).click();
  await page.getByRole('treeitem', { name: 'Cat' }).click();
  await expect(battle(page)).toBeVisible();
};
const battle = (page: Page) => page.getByRole('img', { name: 'Cat in battle' });
const frames = (page: Page) =>
  page.getByRole('list', { name: 'Frames' }).getByRole('button');
const steps = (page: Page) =>
  page.getByRole('list', { name: 'Steps' }).getByRole('button');
const pixel = (page: Page, x: number, y: number) =>
  battle(page).evaluate(
    (element: HTMLCanvasElement, [left, top]) =>
      Array.from(element.getContext('2d')?.getImageData(left, top, 1, 1).data ?? []),
    [x, y] as const,
  );
const save = async (page: Page) => {
  await page.keyboard.press('ControlOrMeta+s');
  return page.getByRole('dialog', { name: 'Save changes' });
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

test('shows a Pokémon as in battle', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('tab', { name: 'Pokémon' }).click();
  const gallery = page.getByRole('group', { name: 'Pokémon' });
  await expect(gallery.getByRole('button')).toHaveText(['Cat']);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await gallery.getByRole('button', { name: 'Cat' }).click();
  await expect(battle(page)).toBeVisible();
  await expect(page.getByRole('img', { name: 'Cat from behind' })).toBeVisible();
  await expect(frames(page)).toHaveText(['0', '1']);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // A picture of 5 × 5 tiles is at the bottom of its box, one tile in.
  const screen = await page.locator('.battle-screen').boundingBox();
  const box = await battle(page).boundingBox();
  if (!screen || !box) throw new Error('No picture');
  expect(Math.round(box.x - screen.x - 1)).toBe(13 * 16);
  expect(Math.round(box.y - screen.y - 1)).toBe(2 * 16);

  // It moves with the timeline.
  const before = await pixel(page, 35, 35);
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect.poll(() => pixel(page, 35, 35)).not.toEqual(before);
});

test('adds and removes frames, with the animation', async ({ page }) => {
  await open(page);
  await frames(page).nth(1).click();
  await page.getByRole('button', { name: 'Add a copy of frame 1' }).click();
  await expect(frames(page)).toHaveText(['0', '1', '2']);
  await steps(page).nth(2).click();
  await page.getByRole('spinbutton', { name: 'Frame' }).fill('2');
  await expect(steps(page).nth(2)).toContainText('Frame 2');

  await frames(page).nth(1).click();
  await page.getByRole('button', { name: 'Remove frame 1' }).click();
  await expect(frames(page)).toHaveText(['0', '1']);
  await expect(steps(page).nth(2)).toContainText('Frame 1');
  await expect(page.getByRole('button', { name: 'Remove frame' })).toBeDisabled();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(frames(page)).toHaveText(['0', '1', '2']);
  await expect(steps(page).nth(2)).toContainText('Frame 2');

  const dialog = await save(page);
  await dialog.getByRole('button', { name: 'Save to project' }).click();
  await expect(dialog).toBeHidden();
  await expect(frames(page)).toHaveText(['0', '1', '2']);
  expect(await textOf(page, 'gfx/pokemon/cat/anim.asm')).toContain('frame 2, 20');
  expect(await textOf(page, 'gfx/pics.asm')).toContain('"Pics 20", ROMX\n\nCatFrontpic:');
});

test('does not save what the game has no room for', async ({ page }) => {
  await open(page);
  await frames(page).nth(1).click();
  await page.getByRole('button', { name: 'Add a copy of frame 1' }).click();
  await page.getByRole('button', { name: 'Add a copy of frame' }).click();
  await page.getByRole('button', { name: 'Draw front' }).click();
  // A dot in every tile of two frames, each in a place of its own.
  await page.getByRole('button', { name: 'Pencil' }).click();
  await page.getByRole('button', { name: 'Color 4' }).click();
  const canvas = page.getByRole('img', { name: 'cat front', exact: true });
  await canvas.evaluate((element) => {
    element.scrollIntoView();
  });
  const size = await canvas.evaluate((element) => {
    const { width, height } = element.getBoundingClientRect();
    return { width, height };
  });
  const scale = size.width / 40;
  for (let tile = 0; tile < 50; tile++) {
    const x = (tile % 5) * 8 + (tile % 8);
    const y = 80 + Math.floor(tile / 5) * 8 + Math.floor(tile / 8);
    for (const color of ['Color 1', 'Color 3']) {
      await page.getByRole('button', { name: color, exact: true }).click();
      await canvas.click({
        position: { x: (x + 0.5) * scale, y: (y + 0.5) * scale },
      });
    }
  }
  await page.getByRole('tab', { name: 'Pokémon' }).click();
  await expect(page.getByText('The game has no room for more')).toBeVisible();
  const dialog = await save(page);
  await expect(
    dialog.getByRole('group', { name: 'Problems to fix first' }),
  ).toContainText('but the game has room for 25');
  await expect(dialog.getByRole('button', { name: 'Save to project' })).toBeDisabled();
});

test('changes colors and the icon', async ({ page }) => {
  await open(page);
  const red = page
    .getByRole('group', { name: 'Color 2', exact: true })
    .getByRole('slider', { name: 'Red' });
  await red.fill('3');
  await page
    .getByRole('combobox', { name: 'In the party and on maps' })
    .selectOption('ICON_MOUSE');
  await page.getByRole('checkbox', { name: 'Show shiny' }).check();
  const dialog = await save(page);
  // Color 2 is the darker one now, so they are built as if redrawn.
  await expect(dialog.locator('summary')).toHaveText([
    'data/pokemon/menu_icons.asm',
    'gfx/pics.asm',
    'gfx/pokemon/cat/back.png',
    'gfx/pokemon/cat/front.png',
  ]);
});
