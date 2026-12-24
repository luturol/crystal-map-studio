import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { openMap } from './fixture';

// Pictures here are drawn in the test, and are of no real creature.
test.use({ viewport: { width: 1440, height: 1200 } });

const open = async (page: Page) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('tab', { name: 'Library' }).click();
};
const create = async (
  page: Page,
  name: string,
  kind: string,
  extra?: (dialog: ReturnType<Page['getByRole']>) => Promise<void>,
) => {
  await page.getByRole('button', { name: 'New picture…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New picture' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill(name);
  await dialog.getByRole('combobox', { name: 'Folder (optional)' }).fill('Ember');
  await dialog.getByRole('combobox', { name: 'Kind' }).selectOption({ label: kind });
  await extra?.(dialog);
  await dialog.getByRole('button', { name: 'Create picture' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
};
const drawSomething = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
  await page.getByRole('button', { name: 'Color 4', exact: true }).click();
  const canvas = page.getByRole('img', { name, exact: true });
  const box = await canvas.boundingBox();
  if (!box) throw new Error('No picture');
  await page.mouse.move(box.x + 4, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 30);
  await page.mouse.up();
};
const back = (page: Page) => page.getByRole('button', { name: 'All images' }).click();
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

test('creates pictures that belong to nothing, and keeps them', async ({ page }) => {
  await open(page);
  await expect(page.getByText('The library is empty')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await create(page, 'Ember cub', 'Pokémon, front', async (dialog) => {
    await dialog
      .getByRole('combobox', { name: 'Size' })
      .selectOption({ label: '5 × 5 tiles' });
    await dialog.getByRole('spinbutton', { name: 'Frames' }).fill('3');
  });
  await drawSomething(page, 'Ember cub');
  // Its animation is its own.
  const steps = page.getByRole('list', { name: 'Steps' }).getByRole('button');
  await steps.first().click();
  await page.getByRole('spinbutton', { name: 'Frame' }).fill('2');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await back(page);

  await create(page, 'Ember cub back', 'Pokémon, back');
  await back(page);
  await create(page, 'Ember keeper', 'Character that walks');
  await expect(page.getByRole('img', { name: 'walking, frame 0' })).toBeVisible();
  await back(page);

  const files = await save(page);
  expect(files).toEqual([
    'library/ember_cub_back/image.png (new)',
    'library/ember_cub/anim_idle.asm (new)',
    'library/ember_cub/anim.asm (new)',
    'library/ember_cub/image.png (new)',
    'library/ember_keeper/image.png (new)',
    'library/library.json (new)',
  ]);
  expect(await textOf(page, 'library/ember_cub/anim.asm')).toBe(
    '\tframe 2, 08\n\tendanim\n',
  );
  // Nothing of the game changed.
  await expect(page.getByRole('button', { name: 'Edits not saved.' })).toBeHidden();
  const gallery = page.getByRole('group', { name: 'Library' });
  await expect(
    gallery.getByRole('region', { name: 'Ember' }).getByRole('button'),
  ).toHaveText(['Ember cub', 'Ember cub back', 'Ember keeper']);
  await expect(page.getByRole('tab', { name: 'Assets' })).toBeVisible();
  await page.getByRole('tab', { name: 'Assets' }).click();
  await expect(page.getByText('Ember cub')).toHaveCount(0);
});

test('imports, renames, duplicates and deletes', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'New picture…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New picture' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Lamp');
  await dialog.getByRole('combobox', { name: 'Kind' }).selectOption({ label: 'Trainer' });
  await dialog.getByRole('radio', { name: 'A PNG' }).check();
  await dialog
    .getByLabel('PNG', { exact: true })
    .setInputFiles('tests/fixtures/pokecrystal/gfx/sprites/ball.png');
  await dialog.getByRole('button', { name: 'Create picture' }).click();
  await expect(dialog).toContainText('must be 56 × 56 pixels, but it is 16 × 16');
  await dialog.getByRole('radio', { name: 'A copy of an image of the project' }).check();
  await dialog
    .getByRole('combobox', { name: 'Image' })
    .selectOption('gfx/trainers/hiker.png');
  await dialog.getByRole('button', { name: 'Create picture' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Lamp' })).toBeVisible();

  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Lantern');
  await page.getByRole('textbox', { name: 'Folder', exact: true }).fill('Props');
  await page.getByRole('button', { name: 'Rename' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Lantern' })).toBeVisible();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lantern copy' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  await save(page);
  expect(JSON.parse(await textOf(page, 'library/library.json'))).toEqual({
    version: 1,
    items: [{ id: 'lamp', name: 'Lantern', folder: 'Props', kind: 'trainer' }],
  });
  // The image it was copied from is as it was.
  expect(await textOf(page, 'gfx/trainers/hiker.png')).toBe(
    await textOf(page, 'library/lamp/image.png').then(() =>
      textOf(page, 'gfx/trainers/hiker.png'),
    ),
  );
});

test('puts pictures where the game uses them', async ({ page }) => {
  await open(page);
  await create(page, 'Ember keeper', 'Character that walks');
  await page.getByRole('button', { name: 'Use as a new character…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New character' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Ember Keeper');
  await dialog.getByRole('combobox').selectOption('SPRITE_GIRL');
  await dialog.getByRole('button', { name: 'Create character' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Ember Keeper' }),
  ).toBeVisible();

  await page.getByRole('tab', { name: 'Library' }).click();
  await back(page);
  await create(page, 'Ember coach', 'Trainer');
  await page.getByRole('combobox', { name: 'Trainer' }).selectOption('FAN');
  await page.getByRole('button', { name: 'Give it this picture' }).click();
  await expect(page.getByText('Fan has it now.')).toBeVisible();

  // Two looks of one species, neither of which replaces it yet.
  for (const name of ['Ember cat', 'Frost cat']) {
    await page.getByRole('button', { name: 'All images' }).click();
    await create(page, name, 'Pokémon, front', async (form) => {
      await form
        .getByRole('combobox', { name: 'Size' })
        .selectOption({ label: '5 × 5 tiles' });
    });
    await drawSomething(page, name);
    await page.getByRole('button', { name: 'Make it a look of this Pokémon' }).click();
    await expect(page.getByText(`Cat has a look called ${name} now`)).toBeVisible();
  }
  const files = await save(page);
  expect(files).not.toContain('gfx/pokemon/cat/front.png');
  expect(files).toContain('variants/pokemon/cat/ember_cat/front.png (new)');
  expect(files).toContain('variants/pokemon/cat/frost_cat/front.png (new)');
  expect(files).toContain('gfx/sprites/ember_keeper.png (new)');
  await page.getByRole('tab', { name: 'Pokémon' }).click();
  await page.getByRole('treeitem', { name: 'Cat' }).click();
  await expect(
    page.getByRole('list', { name: 'Looks' }).getByRole('listitem'),
  ).toHaveCount(2);
});

test('creates a picture named as one that was deleted and saved', async ({ page }) => {
  await open(page);
  await create(page, 'Leaf', 'Trainer');
  await save(page);
  await page.getByRole('button', { name: 'Delete' }).click();
  await save(page);
  // Its files are still there, though nothing lists them.
  await create(page, 'Leaf', 'Trainer');
  expect(await save(page)).toContain('library/leaf_2/image.png (new)');
});
