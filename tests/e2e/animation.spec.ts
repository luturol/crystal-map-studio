import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { openMap } from './fixture';

// The fixture's cat has two frames. Its entrance is frame 0 for 10 ticks, and then frame 1
// for 20, twice. Its idle animation is frame 1 for 5 ticks.
test.use({ viewport: { width: 1400, height: 1000 } });

const open = async (page: Page, kind: string, name: string) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('tab', { name: 'Assets' }).click();
  await page
    .getByRole('group', { name: 'Kinds of images' })
    .getByRole('button', { name: kind })
    .click();
  await page
    .getByRole('group', { name: 'Gallery' })
    .getByRole('button', { name, exact: true })
    .click();
};
const timeline = (page: Page) => page.getByRole('region', { name: 'Animation' });
const steps = (page: Page) => timeline(page).getByRole('list', { name: 'Steps' });
const step = (page: Page, number: number) =>
  steps(page)
    .getByRole('listitem')
    .nth(number - 1)
    .getByRole('button');
const shown = (page: Page, frame: number) =>
  timeline(page).getByRole('img', { name: `animation, frame ${frame}` });
const button = (page: Page, name: string) => timeline(page).getByRole('button', { name });
const texts = async (page: Page) =>
  (await steps(page).getByRole('button').allInnerTexts()).map((text) =>
    text.replace(/^\d+\s*/, ''),
  );
const ENTRANCE = [
  'Frame 0, 10 ticks',
  'Repeat 2 times',
  'Frame 1, 20 ticks',
  'Back to step 3',
];
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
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

test('shows and plays an animation', async ({ page }) => {
  await open(page, 'Pokémon', 'cat front');
  await expect.poll(() => texts(page)).toEqual(ENTRANCE);
  // 10, 20, 20, one to go on, and 30 of rest.
  await expect(timeline(page)).toContainText('0 of 81 ticks');
  await expect(shown(page, 0)).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await button(page, 'Next step').click();
  await expect(shown(page, 1)).toBeVisible();
  await expect(timeline(page)).toContainText('10 of 81 ticks');
  await expect(step(page, 3)).toHaveAttribute('aria-current', 'step');
  await button(page, 'Previous step').click();
  await expect(shown(page, 0)).toBeVisible();

  await button(page, 'Play').click();
  await expect(shown(page, 1)).toBeVisible();
  await expect(shown(page, 0)).toBeVisible();
  await button(page, 'Pause').click();

  await button(page, 'Idle').click();
  await expect.poll(() => texts(page)).toEqual(['Frame 1, 5 ticks']);
});

test('plays at the speed of the game', async ({ page }) => {
  await open(page, 'Pokémon', 'cat front');
  // An animation of 59.73 ticks would take a second. This one takes 81, which is 1.36 s.
  const change = async (frame: number) => {
    await expect(shown(page, frame)).toBeVisible();
    return page.evaluate(() => performance.now());
  };
  await button(page, 'Play').click();
  await change(1);
  await change(0);
  const first = await change(1);
  await change(0);
  const second = await change(1);
  expect((second - first) / 1000).toBeGreaterThan(1.36 * 0.75);
  expect((second - first) / 1000).toBeLessThan(1.36 * 1.4);
});

test('edits an animation, and saves it', async ({ page }) => {
  await open(page, 'Pokémon', 'cat front');
  await step(page, 1).click();
  await timeline(page).getByLabel('Ticks').fill('25');
  await button(page, 'Add step').click();
  await timeline(page).getByRole('spinbutton', { name: 'Frame' }).fill('1');
  // What goes back still goes to the same step.
  await expect
    .poll(() => texts(page))
    .toEqual([
      'Frame 0, 25 ticks',
      'Frame 1, 10 ticks',
      'Repeat 2 times',
      'Frame 1, 20 ticks',
      'Back to step 4',
    ]);
  await button(page, 'Move earlier').click();
  await expect.poll(async () => (await texts(page))[0]).toBe('Frame 1, 10 ticks');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.keyboard.press('ControlOrMeta+s');
  const dialog = page.getByRole('dialog', { name: 'Save changes' });
  await dialog.getByRole('button', { name: 'Save to project' }).click();
  await expect(dialog).toBeHidden();
  expect(await textOf(page, 'gfx/pokemon/cat/anim.asm')).toBe(
    '\tframe 1, 10\n\tframe 0, 25\n\tsetrepeat 2\n\tframe 1, 20\n\tdorepeat 3\n\tendanim\n',
  );
  await expect.poll(async () => (await texts(page))[0]).toBe('Frame 1, 10 ticks');
});

test('repeats and deletes steps, and undoes', async ({ page }) => {
  await open(page, 'Pokémon', 'cat front');
  await button(page, 'Idle').click();
  await step(page, 1).click();
  await button(page, 'Repeat').click();
  const repeated = ['Repeat 2 times', 'Frame 1, 5 ticks', 'Back to step 2'];
  await expect.poll(() => texts(page)).toEqual(repeated);
  await step(page, 3).click();
  await button(page, 'Delete step').click();
  await expect.poll(() => texts(page)).toEqual(repeated.slice(0, 2));
  await undo(page);
  await expect.poll(() => texts(page)).toEqual(repeated);
  await undo(page);
  await expect.poll(() => texts(page)).toEqual(['Frame 1, 5 ticks']);
  await expect(page.getByText('Edits not saved')).toBeHidden();
});

test('does not save an animation that never ends', async ({ page }) => {
  await open(page, 'Pokémon', 'cat front');
  await step(page, 4).click();
  await timeline(page).getByRole('spinbutton', { name: 'Step' }).fill('2');
  await expect(timeline(page)).toContainText('It never ends.');
  await page.keyboard.press('ControlOrMeta+s');
  const dialog = page.getByRole('dialog', { name: 'Save changes' });
  await expect(
    dialog.getByRole('group', { name: 'Problems to fix first' }),
  ).toContainText('gfx/pokemon/cat/anim.asm: the animation never ends');
  await expect(dialog.getByRole('button', { name: 'Save to project' })).toBeDisabled();
});

test('shows drawings in the animation, over the frame before', async ({ page }) => {
  await open(page, 'Pokémon', 'cat front');
  const canvas = page.getByRole('img', { name: 'cat front', exact: true });
  const pixel = (x: number, y: number) =>
    canvas.evaluate(
      (element: HTMLCanvasElement, [left, top]) =>
        Array.from(element.getContext('2d')?.getImageData(left, top, 1, 1).data ?? []),
      [x, y] as const,
    );
  const WHITE = [255, 255, 255, 255];
  // The last part of frame 1 is white, and of frame 0 black.
  await expect.poll(() => pixel(35, 45)).toEqual(WHITE);
  await page.getByLabel('Show the frame before').check();
  await expect.poll(() => pixel(35, 45)).toEqual([179, 179, 179, 255]);
  expect(await pixel(5, 5)).toEqual(WHITE);
  await page.getByLabel('Show the frame before').uncheck();

  await page.getByRole('button', { name: 'Fill', exact: true }).click();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('No picture');
  await page.mouse.click(box.x + 5, box.y + 5);
  const first = await shown(page, 0).evaluate((element: HTMLCanvasElement) =>
    Array.from(element.getContext('2d')?.getImageData(5, 5, 1, 1).data ?? []),
  );
  expect(first).toEqual([0, 0, 0, 255]);
});

test('shows how characters and icons move', async ({ page }) => {
  await open(page, 'Characters', 'girl');
  const colors = page.getByRole('region', { name: 'Colors' });
  await expect(colors.getByRole('img', { name: 'walking, frame 0' })).toBeVisible();
  await colors.getByRole('button', { name: 'Next step' }).click();
  await expect(colors.getByRole('img', { name: 'walking, frame 3' })).toBeVisible();
  await colors.getByRole('combobox', { name: 'Direction' }).selectOption('Up');
  await expect(colors.getByRole('img', { name: 'walking, frame 4' })).toBeVisible();

  // Facing right is facing left, mirrored. The side frame is clear on its right half.
  await colors.getByRole('button', { name: 'Previous step' }).click();
  const alpha = (name: string) =>
    colors
      .getByRole('img', { name })
      .evaluate(
        (element: HTMLCanvasElement) =>
          element.getContext('2d')?.getImageData(0, 8, 1, 1).data[3],
      );
  await colors.getByRole('combobox', { name: 'Direction' }).selectOption('Left');
  await expect.poll(() => alpha('walking, frame 2')).toBe(255);
  await colors.getByRole('combobox', { name: 'Direction' }).selectOption('Right');
  await expect.poll(() => alpha('walking, frame 2')).toBe(0);

  await page.getByRole('button', { name: 'All images' }).click();
  await page.getByRole('button', { name: 'Icons' }).click();
  await page.getByRole('button', { name: 'mouse' }).click();
  await expect(colors.getByRole('img', { name: 'bouncing, frame 0' })).toBeVisible();
});
