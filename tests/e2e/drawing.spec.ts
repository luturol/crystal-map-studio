import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { canvas, openMap, pixel } from './fixture';

// In the fixture, "ball" is 16×16 and all color 3, in palette 0 (red). Palette p has color
// c at RGB p, c * 10, 2 in 5 bits, and starts from 8 by day. "girl" is 16×96: color 2, but
// its third frame is color 1 on the left and 0 on the right.
const up = (channel: number) => (channel << 3) | (channel >> 2);
const inGame = (palette: number, color: number) => [
  up(palette),
  up(color * 10),
  up(2),
  255,
];
const RED = [248, 80, 48, 255];
const BLUE = [40, 60, 248, 255];
const WHITE = [255, 255, 255, 255];

const kinds = (page: Page) => page.getByRole('group', { name: 'Kinds of images' });
const image = (page: Page, name: string) => page.getByRole('img', { name, exact: true });
const drawn = (page: Page, name: string, x: number, y: number) =>
  image(page, name).evaluate(
    (element: HTMLCanvasElement, [left, top]) =>
      Array.from(element.getContext('2d')?.getImageData(left, top, 1, 1).data ?? []),
    [x, y] as const,
  );
const open = async (page: Page, kind: string, name: string) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('tab', { name: 'Assets' }).click();
  await openAnother(page, kind, name);
};
const openAnother = async (page: Page, kind: string, name: string) => {
  await kinds(page).getByRole('button', { name: kind }).click();
  await page
    .getByRole('group', { name: 'Gallery' })
    .getByRole('button', { name, exact: true })
    .click();
};
const tool = (page: Page, name: string) =>
  page
    .getByRole('group', { name: 'Drawing tools' })
    .getByRole('button', { name })
    .click();
const color = (page: Page, number: number) =>
  page
    .getByRole('group', { name: 'Draw with' })
    .getByRole('button', { name: `Color ${number}` })
    .click();
/** The middle of a pixel, on the page. */
const at = async (page: Page, name: string, x: number, y: number) => {
  const element = image(page, name);
  await element.scrollIntoViewIfNeeded();
  const box = await element.boundingBox();
  const width = Number(await element.getAttribute('width'));
  if (!box) throw new Error('No image');
  const zoom = box.width / width;
  return [box.x + (x + 0.5) * zoom, box.y + (y + 0.5) * zoom] as const;
};
const click = async (page: Page, name: string, x: number, y: number) => {
  await page.mouse.click(...(await at(page, name, x, y)));
};
const drag = async (
  page: Page,
  name: string,
  from: readonly [number, number],
  to: readonly [number, number],
) => {
  const start = await at(page, name, ...from);
  const end = await at(page, name, ...to);
  await page.mouse.move(...start);
  await page.mouse.down();
  await page.mouse.move(...end, { steps: 12 });
  await page.mouse.up();
};
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const unsaved = (page: Page) => page.getByText('Edits not saved');
const save = async (page: Page) => {
  await page.keyboard.press('ControlOrMeta+s');
  const dialog = page.getByRole('dialog', { name: 'Save changes' });
  await dialog.getByRole('button', { name: 'Save to project' }).click();
  await expect(dialog).toBeHidden();
};
const slide = (page: Page, group: string, channel: string, level: number) =>
  page
    .getByRole('group', { name: group, exact: true })
    .getByRole('slider', { name: channel })
    .fill(String(level));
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

// Tall enough to show all of a small image, so that nothing has to scroll.
test.use({ viewport: { width: 1280, height: 1000 } });

test('draws with the pencil, in the colors of the game', async ({ page }) => {
  await open(page, 'Characters', 'ball');
  await expect.poll(() => drawn(page, 'ball', 0, 0)).toEqual(inGame(8, 3));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await color(page, 2);
  await drag(page, 'ball', [2, 3], [10, 3]);
  for (const x of [2, 5, 10]) {
    await expect.poll(() => drawn(page, 'ball', x, 3)).toEqual(inGame(8, 1));
  }
  expect(await drawn(page, 'ball', 11, 3)).toEqual(inGame(8, 3));

  await page.getByRole('combobox', { name: 'Time' }).selectOption('Night');
  await page.getByRole('combobox', { name: 'Palette' }).selectOption('PAL_OW_BLUE');
  await expect.poll(() => drawn(page, 'ball', 2, 3)).toEqual(inGame(17, 1));
  await page.getByLabel('Show the game’s colors').uncheck();
  await expect.poll(() => drawn(page, 'ball', 2, 3)).toEqual([170, 170, 170, 255]);

  // One drag is one step.
  await undo(page);
  await expect.poll(() => drawn(page, 'ball', 5, 3)).toEqual([0, 0, 0, 255]);
  await expect(unsaved(page)).toBeHidden();
});

test('does not move the drawing when the pointer reaches it', async ({ page }) => {
  await open(page, 'Characters', 'ball');
  const before = await image(page, 'ball').boundingBox();
  await page.mouse.move(...(await at(page, 'ball', 12, 12)));
  await expect(page.getByText('12, 12')).toBeVisible();
  expect(await image(page, 'ball').boundingBox()).toEqual(before);
});

test('saves a drawing', async ({ page }) => {
  await open(page, 'Characters', 'ball');
  await color(page, 1);
  await tool(page, 'Fill');
  await click(page, 'ball', 8, 8);
  // Color 1 is see-through.
  await expect.poll(async () => (await drawn(page, 'ball', 0, 0))[3]).toBe(0);
  await expect(unsaved(page)).toBeVisible();
  await save(page);
  await expect(unsaved(page)).toBeHidden();
  await expect.poll(async () => (await drawn(page, 'ball', 0, 0))[3]).toBe(0);
  await page.getByRole('tab', { name: 'Maps' }).click();
  await page.getByRole('button', { name: 'Events', exact: true }).click();
  const ball = page.getByRole('button', { name: /^Character 2, SPRITE_BALL/ });
  await expect(ball.locator('canvas')).toBeVisible();
  const alpha = () =>
    ball
      .locator('canvas')
      .evaluate(
        (element: HTMLCanvasElement) =>
          element.getContext('2d')?.getImageData(8, 8, 1, 1).data[3],
      );
  await expect.poll(alpha).toBe(0);
});

test('draws lines and rectangles, and picks colors', async ({ page }) => {
  await open(page, 'Characters', 'ball');
  await color(page, 2);
  await tool(page, 'Line');
  await drag(page, 'ball', [0, 0], [15, 15]);
  await expect.poll(() => drawn(page, 'ball', 7, 7)).toEqual(inGame(8, 1));
  expect(await drawn(page, 'ball', 8, 7)).toEqual(inGame(8, 3));
  await color(page, 3);
  await tool(page, 'Rectangle');
  await drag(page, 'ball', [10, 5], [5, 2]);
  await expect.poll(() => drawn(page, 'ball', 5, 5)).toEqual(inGame(8, 2));
  await tool(page, 'Pick');
  await click(page, 'ball', 15, 15);
  await tool(page, 'Pencil');
  await click(page, 'ball', 0, 8);
  await expect.poll(() => drawn(page, 'ball', 0, 8)).toEqual(inGame(8, 1));
});

test('moves, copies and flips a selection', async ({ page }) => {
  await open(page, 'Characters', 'ball');
  // A short mark in the top left corner.
  await color(page, 2);
  await drag(page, 'ball', [0, 0], [2, 0]);
  await tool(page, 'Select');
  await drag(page, 'ball', [0, 0], [3, 3]);
  await page.keyboard.press('ControlOrMeta+c');
  await drag(page, 'ball', [1, 1], [9, 9]);
  await expect.poll(() => drawn(page, 'ball', 8, 8)).toEqual(inGame(8, 1));
  // What it left behind is see-through.
  expect((await drawn(page, 'ball', 0, 0))[3]).toBe(0);

  // Moving it on does not erase what it passed over.
  await page.getByRole('group', { name: 'Drawing', exact: true }).press('ArrowRight');
  await expect.poll(() => drawn(page, 'ball', 9, 8)).toEqual(inGame(8, 1));
  expect(await drawn(page, 'ball', 8, 8)).toEqual(inGame(8, 3));

  await page.getByRole('button', { name: 'Flip sideways' }).click();
  await expect.poll(() => drawn(page, 'ball', 9, 8)).toEqual(inGame(8, 3));
  expect(await drawn(page, 'ball', 12, 8)).toEqual(inGame(8, 1));

  // What was copied can be pasted into another image.
  await page.getByRole('button', { name: 'All images' }).click();
  await openAnother(page, 'Characters', 'girl');
  await expect.poll(() => drawn(page, 'girl', 0, 0)).toEqual(inGame(8, 2));
  await page
    .getByRole('group', { name: 'Drawing', exact: true })
    .press('ControlOrMeta+v');
  await expect.poll(() => drawn(page, 'girl', 0, 0)).toEqual(inGame(8, 1));
  expect(await drawn(page, 'girl', 0, 3)).toEqual(inGame(8, 3));
});

test('draws from the keyboard', async ({ page }) => {
  await open(page, 'Characters', 'ball');
  const drawing = page.getByRole('group', { name: 'Drawing', exact: true });
  await drawing.focus();
  for (const key of ['2', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'Enter']) {
    await page.keyboard.press(key);
  }
  await expect.poll(() => drawn(page, 'ball', 1, 1)).toEqual(inGame(8, 1));
  for (const key of ['l', 'Space', 'ArrowDown', 'ArrowDown', 'Space']) {
    await page.keyboard.press(key);
  }
  await expect.poll(() => drawn(page, 'ball', 1, 3)).toEqual(inGame(8, 1));
});

test('changes the colors of a Pokémon in both its pictures', async ({ page }) => {
  await open(page, 'Pokémon', 'cat back');
  // Red is lighter than blue, which only the front uses.
  await expect.poll(() => drawn(page, 'cat back', 16, 0)).toEqual(RED);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await expect(page.getByText('Saving moves a picture that was redrawn')).toBeVisible();
  await slide(page, 'Color 2', 'Green', 31);
  await expect.poll(() => drawn(page, 'cat back', 16, 0)).toEqual([248, 255, 48, 255]);
  await expect(page.getByText('These images share a palette')).toBeHidden();

  await page.getByRole('button', { name: 'All images' }).click();
  await openAnother(page, 'Pokémon', 'cat front (edited)');
  await expect.poll(() => drawn(page, 'cat front', 10, 0)).toEqual([248, 255, 48, 255]);
  await expect.poll(() => drawn(page, 'cat front', 20, 0)).toEqual(BLUE);
  // Two colors cannot become one.
  await slide(page, 'Color 2', 'Red', 31);
  await slide(page, 'Color 2', 'Blue', 31);
  await slide(page, 'Color 2', 'Red', 31);
  await expect.poll(() => drawn(page, 'cat front', 10, 0)).not.toEqual(WHITE);

  await save(page);
  await expect(unsaved(page)).toBeHidden();
  await expect.poll(() => drawn(page, 'cat front', 20, 0)).toEqual(BLUE);
});

test('changes shiny colors', async ({ page }) => {
  await open(page, 'Pokémon', 'cat front');
  await page.getByLabel('Show shiny').check();
  await expect
    .poll(() => drawn(page, 'cat front', 10, 0))
    .toEqual([up(10), up(20), up(30), 255]);
  await slide(page, 'Shiny color 2', 'Red', 31);
  await expect
    .poll(() => drawn(page, 'cat front', 10, 0))
    .toEqual([255, up(20), up(30), 255]);
  await save(page);
  expect(await textOf(page, 'gfx/pokemon/cat/shiny.pal')).toBe(
    '\tRGB 31, 20, 30\n\tRGB 05, 06, 07\n',
  );
});

test('draws on a tileset, which shows on maps', async ({ page }) => {
  await open(page, 'Tilesets', 'grass');
  // Tile 1 is color 1 in red, and tile 2 color 2 in green.
  await expect
    .poll(() => drawn(page, 'grass', 8, 0))
    .toEqual([up(9), up(10), up(1), 255]);
  expect(await drawn(page, 'grass', 16, 0)).toEqual([up(10), up(20), up(1), 255]);
  await color(page, 4);
  await tool(page, 'Fill');
  await click(page, 'grass', 10, 2);
  await page.getByRole('tab', { name: 'Maps' }).click();
  await expect(canvas(page)).toBeVisible();
  await expect.poll(() => pixel(page, 32, 0)).toEqual([up(9), up(30), up(1), 255]);
});

test('changes palettes, which shows on maps, and saves them', async ({ page }) => {
  await open(page, 'Palettes', 'map colors');
  await expect(page.getByRole('heading', { name: /^Palette p, color c/ })).toBeVisible();
  // Palette 9 is the red of day, and its second color is the 38th.
  await page.getByRole('button', { name: 'Color 38, palette 10' }).click();
  await slide(page, 'Color 38', 'Red', 31);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('tab', { name: 'Maps' }).click();
  await expect.poll(() => pixel(page, 32, 0)).toEqual([255, up(10), up(1), 255]);
  await save(page);
  const text = await textOf(page, 'gfx/tilesets/bg_tiles.pal');
  expect(text).toContain('\tRGB 09,00,01, 31,10,01, 09,20,01, 09,30,01\n');
  await expect.poll(() => pixel(page, 32, 0)).toEqual([255, up(10), up(1), 255]);
});
