import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, type Page } from '@playwright/test';

export const FIXTURE = join(import.meta.dirname, '../fixtures/pokecrystal');

/** Makes the folder picker return the fixture, through real file system handles. */
export async function stubPicker(page: Page) {
  const entries = await readdir(FIXTURE, { recursive: true, withFileTypes: true });
  const files = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const path = join(entry.parentPath, entry.name);
        return {
          path: path.slice(FIXTURE.length + 1),
          bytes: Array.from(await readFile(path)),
        };
      }),
  );
  await page.evaluate(async (list) => {
    const storage = await navigator.storage.getDirectory();
    const root = await storage.getDirectoryHandle('fixture', { create: true });
    for (const { path, bytes } of list) {
      const parts = path.split('/');
      const name = parts.pop() ?? '';
      let parent = root;
      for (const part of parts) {
        parent = await parent.getDirectoryHandle(part, { create: true });
      }
      const file = await parent.getFileHandle(name, { create: true });
      const writable = await file.createWritable();
      await writable.write(new Uint8Array(bytes));
      await writable.close();
    }
    Object.assign(window, { showDirectoryPicker: () => Promise.resolve(root) });
  }, files);
}

export const openButton = (page: Page) =>
  page.getByRole('button', { name: 'Open project folder…' });

export async function openMap(page: Page, group: string, map: string) {
  await page.goto('/');
  await stubPicker(page);
  await openButton(page).click();
  await page.getByText(group).click();
  await page.getByText(map, { exact: true }).click();
  await expect(canvas(page)).toBeVisible();
}

export const canvas = (page: Page) =>
  page.getByRole('group', { name: 'Map view' }).getByRole('img');

/** One pixel of the drawing, as RGBA. */
export const pixel = (page: Page, x: number, y: number) =>
  canvas(page).evaluate(
    (element: HTMLCanvasElement, [left, top]) =>
      Array.from(element.getContext('2d')?.getImageData(left, top, 1, 1).data ?? []),
    [x, y] as const,
  );
