import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { openMap } from './fixture';

// TestField has two characters, at 1, 5 and 2, 2, a sign at 3, 3 and a trigger at 0, 5.
// A step is 32 px at 2×.
const open = async (page: Page) => {
  await openMap(page, 'Meadow', 'TestField');
  await page
    .getByRole('group', { name: 'Tools' })
    .getByRole('button', { name: 'Events', exact: true })
    .click();
};
const panel = (page: Page) => page.getByRole('region', { name: 'Events' });
const marker = (page: Page, name: string | RegExp) =>
  page.getByRole('group', { name: 'Map view' }).getByRole('button', { name });
const field = (page: Page, label: string) =>
  panel(page)
    .getByRole('combobox', { name: label, exact: true })
    .or(panel(page).getByRole('spinbutton', { name: label, exact: true }));
const validation = (page: Page) => page.getByRole('region', { name: 'Validation' });
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

/** One pixel of a character, as RGBA. */
const pixel = (page: Page, name: RegExp, x: number, y: number) =>
  marker(page, name)
    .locator('canvas')
    .evaluate(
      (element: HTMLCanvasElement, [left, top]) =>
        Array.from(element.getContext('2d')?.getImageData(left, top, 1, 1).data ?? []),
      [x, y] as const,
    );
const up = (channel: number) => (channel << 3) | (channel >> 2);

test('shows characters as they look in the game', async ({ page }) => {
  await open(page);
  // The girl faces right: transparent on the left, and color 1 on the right.
  const girl = /^Character 1, SPRITE_GIRL/;
  await expect.poll(() => pixel(page, girl, 15, 0)).toEqual([up(8), up(10), up(2), 255]);
  expect((await pixel(page, girl, 0, 0))[3]).toBe(0);
  // The ball is blue: palette 1.
  const ball = /^Character 2, SPRITE_BALL/;
  expect(await pixel(page, ball, 0, 0)).toEqual([up(9), up(30), up(2), 255]);
  await page.getByLabel('Time').selectOption('Night');
  await expect.poll(() => pixel(page, ball, 0, 0)).toEqual([up(17), up(30), up(2), 255]);
  await expect(panel(page)).toContainText('Characters, 2 of 15');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('moves events by dragging and from the keyboard', async ({ page }) => {
  await open(page);
  const start = await marker(page, 'Sign 1').boundingBox();
  if (!start) throw new Error('No sign');
  const [x, y] = [start.x + 16, start.y + 16];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 64, y - 32, { steps: 8 });
  await page.mouse.up();
  await expect(field(page, 'X')).toHaveValue('5');
  await expect(field(page, 'Y')).toHaveValue('2');
  await expect(page.getByText('1 map file edited')).toBeVisible();
  await undo(page);
  await expect(field(page, 'X')).toHaveValue('3');
  await expect(page.getByText('not saved')).toBeHidden();

  await marker(page, 'Trigger 1').press('ArrowUp');
  await expect(field(page, 'Y')).toHaveValue('4');
  await marker(page, 'Trigger 1').press('ArrowLeft');
  await expect(validation(page)).toContainText('trigger 1 is outside the map');
});

test('edits a character', async ({ page }) => {
  await open(page);
  await marker(page, /^Character 1/).click();
  // Only what outdoor maps of this group load.
  await expect(field(page, 'Looks like').getByRole('option')).toHaveText([
    'SPRITE_GIRL',
    'SPRITE_BALL',
  ]);
  await field(page, 'Looks like').selectOption('SPRITE_BALL');
  await expect(marker(page, /^Character 1, SPRITE_BALL/)).toBeVisible();

  await field(page, 'Appears').selectOption('NITE');
  await field(page, 'Appears').selectOption('Between hours');
  await expect(field(page, 'From hour')).toHaveValue('6');
  await expect(field(page, 'Sees this many steps')).toBeHidden();
  await field(page, 'Type').selectOption('OBJECTTYPE_TRAINER');
  await field(page, 'Sees this many steps').fill('4');

  // Typed text counts once it is complete, and does not choose tools.
  await field(page, 'Script').fill('Elsewhere');
  await field(page, 'Script').press('Enter');
  await expect(panel(page)).toContainText('It is not in maps/TestField.asm');
  await field(page, 'Script').fill('TestFieldGirlScript');
  await field(page, 'Script').blur();
  await expect(panel(page)).not.toContainText('It is not in');
  await expect(panel(page)).toContainText(
    'Scripts use this character as TESTFIELD_GIRL. Deleting it would break maps/TestField.asm, line 15.',
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await panel(page).getByRole('button', { name: 'Delete character' }).click();
  await expect(panel(page)).toContainText('Characters, 1 of 15');
  await undo(page);
  await expect(panel(page)).toContainText('Characters, 2 of 15');
});

test('adds each kind of event', async ({ page }) => {
  await open(page);
  await panel(page).getByRole('button', { name: 'Add character' }).click();
  await expect(marker(page, 'Character 3, SPRITE_GIRL')).toBeVisible();
  await expect(validation(page)).toContainText('character 3 has no script');
  await field(page, 'Script').fill('TestFieldGirlScript');
  await field(page, 'Script').press('Enter');
  await expect(validation(page)).not.toContainText('character 3');

  await panel(page).getByRole('button', { name: 'Add sign' }).click();
  await expect(marker(page, 'Sign 2')).toBeVisible();
  await field(page, 'Type').selectOption('BGEVENT_ITEM');

  await panel(page).getByRole('button', { name: 'Add trigger' }).click();
  await expect(validation(page)).toContainText('trigger 2 has no scene');
  await field(page, 'Only during scene').fill('SCENE_TESTFIELD_START');
  await field(page, 'Only during scene').press('Enter');
  await expect(validation(page)).not.toContainText('has no scene');
});

test('says when there are too many characters', async ({ page }) => {
  await open(page);
  const add = panel(page).getByRole('button', { name: 'Add character' });
  for (let i = 0; i < 13; i++) await add.click();
  await expect(validation(page)).not.toContainText('the game allows');
  await add.click();
  await expect(validation(page)).toContainText(
    'it has 16 characters, but the game allows 15',
  );
});

test('keeps events in place when a map is resized', async ({ page }) => {
  await open(page);
  await page.getByRole('menuitem', { name: 'Map', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Resize map…' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Top').fill('-2');
  await expect(dialog).toContainText('1 character, 1 sign would be outside');
  await dialog.getByLabel('Top').fill('1');
  await dialog.getByRole('button', { name: 'Resize map' }).click();
  await marker(page, 'Sign 1').click();
  await expect(field(page, 'Y')).toHaveValue('5');
});

test('does not edit events it could not read', async ({ page }) => {
  await open(page);
  await page.getByText('TestHouseA', { exact: true }).click();
  await expect(panel(page)).toContainText('cannot be edited');
});
