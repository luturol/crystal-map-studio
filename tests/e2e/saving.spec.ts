import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { canvas, FIXTURE, openButton, openMap, pixel } from './fixture';

// The fixture is opened through real file handles, in the browser's private storage.
const BLOCK_1 = [74, 82, 8, 255];
const BLOCK_2 = [82, 82, 8, 255];

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Save changes' });
const saveButton = (page: Page) =>
  dialog(page).getByRole('button', { name: 'Save to project' });
const unsaved = (page: Page) => page.getByText('not saved');

async function paint(page: Page) {
  await page.getByRole('option', { name: 'Block $02' }).click();
  await canvas(page).click({ position: { x: 64 + 20, y: 20 } });
  await expect.poll(() => pixel(page, 32, 0)).toEqual(BLOCK_2);
}
const read = (page: Page, path: string) =>
  page.evaluate(async (target) => {
    let folder = await (
      await navigator.storage.getDirectory()
    ).getDirectoryHandle('fixture');
    const parts = target.split('/');
    const name = parts.pop() ?? '';
    for (const part of parts) folder = await folder.getDirectoryHandle(part);
    const file = await (await folder.getFileHandle(name)).getFile();
    return Array.from(new Uint8Array(await file.arrayBuffer()));
  }, path);
const readText = async (page: Page, path: string) =>
  new TextDecoder().decode(Uint8Array.from(await read(page, path)));
const write = (page: Page, path: string, bytes: number[]) =>
  page.evaluate(
    async ([target, content]) => {
      let folder = await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle('fixture');
      const parts = target.split('/');
      const name = parts.pop() ?? '';
      for (const part of parts) folder = await folder.getDirectoryHandle(part);
      const file = await (await folder.getFileHandle(name)).createWritable();
      await file.write(new Uint8Array(content));
      await file.close();
    },
    [path, bytes] as const,
  );
const original = (path: string) => readFileSync(join(FIXTURE, path));

test('shows what will change, then saves it', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await paint(page);
  await page.getByRole('button', { name: 'Warps', exact: true }).click();
  await page
    .getByRole('group', { name: 'Map view' })
    .getByRole('button', { name: /^Warp 1/ })
    .press('ArrowLeft');

  await page.keyboard.press('ControlOrMeta+s');
  await expect(dialog(page)).toContainText('2 files in fixture will change');
  await dialog(page).getByText('maps/TestField.asm').click();
  await expect(dialog(page).getByRole('listitem')).toHaveText([
    /−32.*warp_event {2}6, {2}1, TEST_HOUSE_A, 1/,
    /\+32.*warp_event {2}5, {2}1, TEST_HOUSE_A, 1/,
  ]);
  await dialog(page).getByText('maps/TestField.blk').click();
  await expect(dialog(page)).toContainText('1 byte changes.');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // Nothing is written before it is confirmed.
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  expect(await read(page, 'maps/TestField.blk')).toEqual([
    ...original('maps/TestField.blk'),
  ]);

  await page.getByRole('menuitem', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Save changes…' }).click();
  await saveButton(page).click();
  await expect(dialog(page)).toBeHidden();
  await expect(unsaved(page)).toBeHidden();
  expect((await read(page, 'maps/TestField.blk')).slice(0, 3)).toEqual([0, 2, 2]);
  expect(await readText(page, 'maps/TestField.asm')).toBe(
    original('maps/TestField.asm').toString().replace('warp_event  6', 'warp_event  5'),
  );

  // The map stays open, as it was saved, and can be edited and saved again.
  await expect.poll(() => pixel(page, 32, 0)).toEqual(BLOCK_2);
  await page.getByRole('button', { name: 'Paint', exact: true }).click();
  await page.getByRole('option', { name: 'Block $01' }).click();
  await canvas(page).click({ position: { x: 64 + 20, y: 20 } });
  await expect.poll(() => pixel(page, 32, 0)).toEqual(BLOCK_1);
  await page.keyboard.press('ControlOrMeta+s');
  await saveButton(page).click();
  await expect(dialog(page)).toBeHidden();
  expect((await read(page, 'maps/TestField.blk')).slice(0, 3)).toEqual([0, 1, 2]);
});

test('saves a new map, which is there when the project is opened again', async ({
  page,
}) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('menuitem', { name: 'Map', exact: true }).click();
  await page.getByRole('menuitem', { name: 'New map…', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).fill('TestLake');
  await page.getByRole('button', { name: 'Create map' }).click();
  await expect(page.getByRole('img', { name: /^TestLake/ })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+s');
  await expect(dialog(page)).toContainText('maps/TestLake.asm (new)');
  await saveButton(page).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByText('fixture: 5 maps, 2 tilesets')).toBeVisible();
  await expect(page.getByRole('img', { name: /^TestLake/ })).toBeVisible();
  await expect(
    page.getByRole('treeitem', { name: 'TestLake', exact: true }),
  ).toBeVisible();
  expect(await read(page, 'maps/TestLake.blk')).toHaveLength(90);
});

test('asks before replacing what something else changed', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await paint(page);
  const changed = [...original('maps/TestField.blk')].with(11, 1);
  await write(page, 'maps/TestField.blk', changed);

  await page.keyboard.press('ControlOrMeta+s');
  const conflicts = dialog(page).getByRole('group', { name: 'Files changed elsewhere' });
  await expect(conflicts).toContainText('maps/TestField.blk');
  await expect(saveButton(page)).toBeDisabled();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await read(page, 'maps/TestField.blk')).toEqual(changed);

  await conflicts.getByRole('checkbox').check();
  await saveButton(page).click();
  await expect(dialog(page)).toBeHidden();
  expect((await read(page, 'maps/TestField.blk'))[1]).toBe(2);
});

test('notices changes made while the dialog is open', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await paint(page);
  await page.keyboard.press('ControlOrMeta+s');
  await expect(saveButton(page)).toBeEnabled();
  const changed = [...original('maps/TestField.blk')].with(11, 1);
  await write(page, 'maps/TestField.blk', changed);
  await saveButton(page).click();
  await expect(
    dialog(page).getByRole('group', { name: 'Files changed elsewhere' }),
  ).toBeVisible();
  await expect(saveButton(page)).toBeDisabled();
  expect(await read(page, 'maps/TestField.blk')).toEqual(changed);
});

test('does not save what would break the game', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByRole('button', { name: 'Events', exact: true }).click();
  await page.getByRole('button', { name: 'Add sign' }).click();
  await page
    .getByRole('group', { name: 'Map view' })
    .getByRole('button', { name: /^Character 1/ })
    .click();
  await page.getByRole('button', { name: 'Delete character' }).click();
  await page.keyboard.press('ControlOrMeta+s');
  const blockers = dialog(page).getByRole('group', { name: 'Problems to fix first' });
  await expect(blockers).toContainText('TEST_FIELD: sign 2 has no script');
  await expect(blockers).toContainText(
    'TESTFIELD_GIRL was deleted, but maps/TestField.asm still uses it in line 15',
  );
  await expect(saveButton(page)).toBeDisabled();
});

test('explains when saving fails, and keeps the edits', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await paint(page);
  await page.evaluate(() => {
    FileSystemFileHandle.prototype.createWritable = () =>
      Promise.reject(new DOMException('No', 'NotAllowedError'));
  });
  await page.keyboard.press('ControlOrMeta+s');
  await saveButton(page).click();
  await expect(dialog(page)).toContainText('0 of 1 files were saved');
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(unsaved(page)).toBeVisible();
});

test('downloads a zip where the browser cannot write', async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'showDirectoryPicker');
  });
  await page.goto('/');
  const choosing = page.waitForEvent('filechooser');
  await openButton(page).click();
  await (await choosing).setFiles(FIXTURE);
  await page.getByText('Meadow').click();
  await page.getByText('TestField', { exact: true }).click();
  await paint(page);
  await page.keyboard.press('ControlOrMeta+s');
  const downloading = page.waitForEvent('download');
  await dialog(page).getByRole('button', { name: 'Download zip' }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe('pokecrystal-changes.zip');
  // Another program has to be able to open it.
  const script =
    'import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(z.namelist(), list(z.read("maps/TestField.blk")[:3]))';
  expect(
    execFileSync('python3', ['-I', '-c', script, await file.path()])
      .toString()
      .trim(),
  ).toBe("['maps/TestField.blk'] [0, 2, 2]");
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(unsaved(page)).toBeVisible();
});
