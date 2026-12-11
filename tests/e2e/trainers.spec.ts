import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { openMap } from './fixture';

test.use({ viewport: { width: 1400, height: 1000 } });

const PNG = 'tests/fixtures/pokecrystal/gfx/trainers/hiker.png';

const open = async (page: Page, name?: string) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('tab', { name: 'Trainers' }).click();
  if (name !== undefined) await page.getByRole('treeitem', { name }).click();
};
const heading = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
const picture = (page: Page) => page.getByRole('combobox', { name: 'Picture' });
const field = (page: Page) => page.getByRole('textbox', { name: 'Name in battle' });
const battle = (page: Page) => page.getByRole('img', { name: 'Fan in battle' });
const color = (page: Page) =>
  battle(page).evaluate((element: HTMLCanvasElement) =>
    Array.from(element.getContext('2d')?.getImageData(20, 5, 1, 1).data ?? []),
  );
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

test('shows trainers as in battle', async ({ page }) => {
  await open(page);
  const gallery = page.getByRole('group', { name: 'Trainers' });
  await expect(gallery.getByRole('button')).toHaveText(['Hiker', 'Fan']);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await gallery.getByRole('button', { name: 'Hiker' }).click();
  await heading(page, 'Hiker');
  await expect(page.getByRole('img', { name: 'Hiker in battle' })).toBeVisible();
  await expect(page.getByText('HIKER ANTHONY')).toBeVisible();
  await page.getByRole('combobox', { name: 'Trainer' }).selectOption('BEN');
  await expect(page.getByText('HIKER BEN')).toBeVisible();
  await expect(page.getByText('PlayerPalette')).toBeHidden();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('changes a name, and saves it', async ({ page }) => {
  await open(page, 'Fan');
  await expect(page.getByText('POKéFAN ALEX')).toBeVisible();
  await field(page).fill('ABCDEFGHIJKLM');
  await expect(page.getByText('at most 12 letters')).toBeVisible();
  await expect(page.getByText('Edits not saved')).toBeHidden();
  await field(page).fill('é');
  await expect(page.getByText('cannot show é')).toBeVisible();
  await field(page).fill('<PKMN> LOVER');
  await expect(page.getByText('PKMN LOVER ALEX')).toBeVisible();
  await field(page).fill('#MON LOVERS');
  await expect(page.getByText('more than 18 letters')).toBeVisible();
  // All typed at once, so undone at once.
  await page.getByRole('heading', { level: 2, name: 'Fan' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await page.getByRole('menuitem', { name: /^Undo/ }).click();
  await expect(field(page)).toHaveValue('#FAN');
  await field(page).fill('LOVER');
  await save(page);
  expect(await textOf(page, 'data/trainers/class_names.asm')).toContain('\tli "LOVER"\n');
  await expect(field(page)).toHaveValue('LOVER');
});

test('changes a picture for another, and undoes', async ({ page }) => {
  await open(page, 'Fan');
  await expect.poll(() => color(page)).toEqual([0, 0, 255, 255]);
  await picture(page).selectOption('hiker');
  await expect.poll(() => color(page)).not.toEqual([0, 0, 255, 255]);
  await expect(page.getByText('Drawing on it also changes Hiker')).toBeVisible();
  await page.getByRole('tab', { name: 'Maps' }).click();
  await page.keyboard.press('ControlOrMeta+z');
  await heading(page, 'Fan');
  await expect.poll(() => color(page)).toEqual([0, 0, 255, 255]);
});

test('draws on a copy, and saves it', async ({ page }) => {
  await open(page, 'Fan');
  await page.getByRole('button', { name: 'Use a copy' }).click();
  await expect(picture(page).getByRole('option', { selected: true })).toHaveText('fan_2');
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await heading(page, 'fan_2');
  await page.getByRole('button', { name: 'Fill', exact: true }).click();
  const box = await page.getByRole('img', { name: 'fan_2', exact: true }).boundingBox();
  if (!box) throw new Error('No picture');
  await page.mouse.click(box.x + box.width / 2, box.y + 5);
  await page.getByRole('tab', { name: 'Trainers' }).click();
  await expect.poll(() => color(page)).toEqual([0, 0, 0, 255]);
  await save(page);
  expect(await textOf(page, 'gfx/pics.asm')).toContain(
    'SECTION "Pics 20", ROMX\n\nFan_2Pic: INCBIN "gfx/trainers/fan_2.2bpp.lz"\n',
  );
  expect(await textOf(page, 'data/trainers/palettes.asm')).toContain('fan_2.gbcpal');
  expect(await textOf(page, 'gfx/trainers/fan_2.png')).toContain('PNG');
  await expect.poll(() => color(page)).toEqual([0, 0, 0, 255]);
});

test('uses a new PNG, if it suits', async ({ page }) => {
  await open(page, 'Fan');
  const input = page.getByLabel('New picture');
  await input.setInputFiles('tests/fixtures/pokecrystal/gfx/sprites/ball.png');
  await expect(page.getByText('must be 56 × 56 pixels')).toBeVisible();
  await input.setInputFiles(PNG);
  await expect(picture(page).getByRole('option', { selected: true })).toHaveText('fan_2');
  await expect.poll(() => color(page)).not.toEqual([0, 0, 255, 255]);
});
