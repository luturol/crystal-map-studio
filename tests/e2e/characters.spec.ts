import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { openMap } from './fixture';

test.use({ viewport: { width: 1280, height: 1000 } });

const open = async (page: Page) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('tab', { name: 'Characters' }).click();
};
const explorer = (page: Page, name: string) => page.getByRole('treeitem', { name });
const heading = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
const create = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'New character…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New character' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill(name);
  await dialog.getByRole('button', { name: 'Create character' }).click();
  await expect(dialog).toBeHidden();
};
const openGroup = async (page: Page) => {
  await explorer(page, 'Towns and routes').click();
  await explorer(page, 'Meadow').click();
  await heading(page, 'Outdoors in Meadow');
};
const places = (page: Page) =>
  page.getByRole('list', { name: 'Places' }).getByRole('button');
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

test('shows characters and where they are', async ({ page }) => {
  await open(page);
  const gallery = page.getByRole('group', { name: 'Characters' });
  await expect(gallery.getByRole('button')).toHaveText(['Girl', 'Ball']);
  await expect(gallery.locator('canvas')).toHaveCount(2);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await gallery.getByRole('button', { name: 'Girl' }).click();
  await heading(page, 'Girl');
  await expect(page.getByRole('img', { name: 'walking, frame 0' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Meadow' })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'TestField' }).click();
  await expect(page.getByRole('group', { name: 'Map view' })).toBeVisible();
});

test('creates a character, uses it outdoors, and saves it', async ({ page }) => {
  await open(page);
  await create(page, 'Pine Keeper');
  await heading(page, 'Pine Keeper');
  await expect(page.getByRole('img', { name: 'walking, frame 0' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Palette' }).selectOption('PAL_OW_BLUE');

  await openGroup(page);
  await expect(places(page)).toHaveCount(3);
  await places(page).last().click();
  await page.getByRole('combobox', { name: 'Add' }).selectOption('SPRITE_PINE_KEEPER');
  await expect(places(page)).toHaveText(['Girl', 'Ball', 'Pine Keeper', 'Add character']);
  await expect(places(page).nth(2).locator('canvas')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // Maps can show it at once.
  await page.getByRole('tab', { name: 'Maps' }).click();
  await page.getByRole('button', { name: 'Events', exact: true }).click();
  await page
    .getByRole('button', { name: /^Character 1/ })
    .first()
    .click();
  await page
    .getByRole('combobox', { name: 'Looks like' })
    .selectOption('SPRITE_PINE_KEEPER');

  await save(page);
  expect(await textOf(page, 'constants/sprite_constants.asm')).toContain(
    '\tconst SPRITE_BALL ; 02\n\tconst SPRITE_PINE_KEEPER ; 03\n',
  );
  expect(await textOf(page, 'data/sprites/sprites.asm')).toContain(
    'PineKeeperSpriteGFX, 12, WALKING_SPRITE, PAL_OW_BLUE',
  );
  expect(await textOf(page, 'gfx/sprites/pine_keeper.png')).toContain('PNG');
  await page.getByRole('tab', { name: 'Characters' }).click();
  await explorer(page, 'Characters').click();
  await explorer(page, 'Pine Keeper').click();
  await heading(page, 'Pine Keeper');
  await expect(page.getByRole('img', { name: 'walking, frame 0' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove character' })).toBeHidden();
});

test('draws on a new character, and saves the drawing', async ({ page }) => {
  await open(page);
  await create(page, 'Pine Keeper');
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await heading(page, 'pine_keeper');
  await page.getByRole('button', { name: 'Fill', exact: true }).click();
  const canvas = page.getByRole('img', { name: 'pine_keeper', exact: true });
  const box = await canvas.boundingBox();
  if (!box) throw new Error('No picture');
  await page.mouse.click(box.x + box.width - 3, box.y + 3);
  await expect(page.getByRole('button', { name: 'Restore original' })).toBeVisible();
  await save(page);
  expect(await textOf(page, 'gfx/sprites/pine_keeper.png')).not.toBe(
    await textOf(page, 'gfx/sprites/girl.png'),
  );
});

test('removes a new character only if nothing uses it, and undoes', async ({ page }) => {
  await open(page);
  await create(page, 'Pine Keeper');
  await openGroup(page);
  await places(page).first().click();
  await page
    .getByRole('combobox', { name: 'Replace Girl with' })
    .selectOption('SPRITE_PINE_KEEPER');
  await expect(page.getByRole('list', { name: 'Missing characters' })).toContainText(
    'Girl is missing on TestField',
  );
  await explorer(page, 'Characters').click();
  await explorer(page, 'Pine Keeper').click();
  const remove = page.getByRole('button', { name: 'Remove character' });
  await expect(remove).toBeDisabled();
  await page.keyboard.press('ControlOrMeta+z');
  await heading(page, 'Outdoors in Meadow');
  await explorer(page, 'Pine Keeper').click();
  await remove.click();
  await heading(page, 'Characters');
  await expect(explorer(page, 'Pine Keeper')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await heading(page, 'Pine Keeper');
});

test('refuses names and images that do not suit', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'New character…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New character' });
  const name = dialog.getByRole('textbox', { name: 'Name' });
  const confirm = dialog.getByRole('button', { name: 'Create character' });
  for (const taken of ['girl', 'Mouse', 'varies', 'None']) {
    await name.fill(taken);
    await expect(dialog).toContainText('The project already has SPRITE_');
    await expect(confirm).toBeDisabled();
  }
  await name.fill('9 lives');
  await expect(dialog).toContainText('must start with a letter');
  await name.fill('Keeper');
  await dialog
    .getByLabel('Use a PNG of the same size instead (optional)')
    .setInputFiles('tests/fixtures/pokecrystal/gfx/sprites/ball.png');
  await confirm.click();
  await expect(dialog).toContainText('must be 16 × 96 pixels');
});
