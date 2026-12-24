import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { openMap } from './fixture';

test.use({ viewport: { width: 1440, height: 1200 } });

const open = async (page: Page) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('tab', { name: 'Pokémon' }).click();
  await page.getByRole('treeitem', { name: 'Cat' }).click();
  await expect(page.getByRole('img', { name: 'Cat in battle' })).toBeVisible();
};
const panel = (page: Page) => page.getByRole('region', { name: 'Looks' });
const looks = (page: Page) => panel(page).getByRole('listitem');
const keep = async (page: Page, name: string) => {
  await panel(page).getByRole('textbox', { name: 'Name for a look' }).fill(name);
  await panel(page).getByRole('button', { name: 'Save this look' }).click();
};
const use = (page: Page, name: string) =>
  panel(page)
    .getByRole('button', { name: `Use ${name}` })
    .click();
const red = (page: Page) =>
  page
    .getByRole('group', { name: 'Color 2', exact: true })
    .getByRole('slider', { name: 'Red' });
const ticks = (page: Page) => page.getByRole('spinbutton', { name: 'Ticks' });
const step = (page: Page) =>
  page.getByRole('list', { name: 'Steps' }).getByRole('button').first();
const save = async (page: Page) => {
  await page.keyboard.press('ControlOrMeta+s');
  const dialog = page.getByRole('dialog', { name: 'Save changes' });
  await expect(dialog).toContainText('will change');
  const files = await dialog.locator('summary').allTextContents();
  await dialog.getByRole('button', { name: 'Save to project' }).click();
  await expect(dialog).toBeHidden();
  return files;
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

test('keeps a look, and puts it in the game again', async ({ page }) => {
  await open(page);
  const before = await red(page).inputValue();
  await keep(page, 'First look');
  await expect(looks(page)).toHaveText([/First look\s*In use\s*Delete/]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await red(page).fill('7');
  await step(page).click();
  await ticks(page).fill('77');
  await expect(panel(page).getByRole('button', { name: 'Use First look' })).toBeVisible();
  await keep(page, 'Second');
  await expect(looks(page).nth(1)).toContainText('In use');
  await page.keyboard.press('ControlOrMeta+s');
  const dialog = page.getByRole('dialog', { name: 'Save changes' });
  await expect(dialog).toContainText('variants/pokemon/cat/first_look/front.png (new)');
  await dialog.getByRole('button', { name: 'Save to project' }).click();
  await expect(dialog).toBeHidden();
  expect(JSON.parse(await textOf(page, 'variants/pokemon.json'))).toEqual({
    version: 1,
    variants: [
      { folder: 'cat', id: 'first_look', name: 'First look' },
      { folder: 'cat', id: 'second', name: 'Second' },
    ],
  });
  expect(await textOf(page, 'gfx/pokemon/cat/anim.asm')).toContain('frame 0, 77');
  expect(await textOf(page, 'variants/pokemon/cat/first_look/anim.asm')).toContain(
    'frame 0, 10',
  );

  // From the files now. Both are kept, so nothing is asked.
  await expect(looks(page).nth(1)).toContainText('In use');
  await use(page, 'First look');
  await expect(looks(page).first()).toContainText('In use');
  await expect(red(page)).toHaveValue(before);
  await expect(step(page)).toContainText('10 ticks');
  const files = await save(page);
  expect(files).toContain('gfx/pokemon/cat/front.png');
  expect(files.filter((path) => path.startsWith('variants'))).toEqual([]);
  expect(await textOf(page, 'gfx/pokemon/cat/anim.asm')).toContain('frame 0, 10');
});

test('offers to keep the look that is replaced', async ({ page }) => {
  await open(page);
  await red(page).fill('7');
  await keep(page, 'Other');
  // Back to how it was, which no look has.
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(looks(page)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await red(page).fill('9');
  await use(page, 'Other');
  const dialog = page.getByRole('dialog', { name: 'Use Other?' });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(red(page)).toHaveValue('9');
  await use(page, 'Other');
  await dialog.getByRole('button', { name: 'Keep both' }).click();
  await expect(red(page)).toHaveValue('7');
  await expect(looks(page)).toHaveText([/Other\s*In use/, /Before Other\s*Use/]);
  // As one step.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(looks(page)).toHaveCount(1);
  await expect(red(page)).toHaveValue('9');
});

test('deletes a look, and does not take its folder again', async ({ page }) => {
  await open(page);
  await keep(page, 'Look');
  await save(page);
  await panel(page).getByRole('textbox').fill(' look ');
  await expect(panel(page)).toContainText('already has a look with this name');
  await expect(
    panel(page).getByRole('button', { name: 'Save this look' }),
  ).toBeDisabled();
  await panel(page).getByRole('button', { name: 'Delete Look' }).click();
  await expect(looks(page)).toHaveCount(0);
  await keep(page, 'Look');
  await save(page);
  expect(await textOf(page, 'variants/pokemon.json')).toContain('"id": "look_2"');
  await expect(looks(page)).toHaveText([/Look\s*In use/]);
});

test('does not take the folder of a look that was deleted and saved', async ({
  page,
}) => {
  await open(page);
  await keep(page, 'Look');
  await save(page);
  await panel(page).getByRole('button', { name: 'Delete Look' }).click();
  await save(page);
  // Its files are still there, though nothing lists them.
  await keep(page, 'Look');
  const files = await save(page);
  expect(files).toContain('variants/pokemon/cat/look_2/front.png (new)');
  expect(await textOf(page, 'variants/pokemon.json')).toContain('"id": "look_2"');
});
