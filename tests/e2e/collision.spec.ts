import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { canvas, openMap } from './fixture';

// Block 1 of the fixture is floor, wall, water and grass; block 2 is a ledge, a wall on
// one side, a door and floor. TestField has blocks 0, 1, 2, 3 in each row.
const overlay = (page: Page, group = 'Map view') =>
  page.locator(`[aria-label="${group}"] canvas.collision`);

/** The share of a step that is covered, from 0 to 1. */
const covered = (page: Page, x: number, y: number, group?: string) =>
  overlay(page, group).evaluate(
    (element: HTMLCanvasElement, [left, top]) => {
      const { data } =
        element.getContext('2d')?.getImageData(left * 16, top * 16, 16, 16) ?? {};
      return data ? data.filter((value, i) => i % 4 === 3 && value > 0).length / 256 : 0;
    },
    [x, y] as const,
  );
const point = (page: Page, x: number, y: number) =>
  canvas(page).hover({ position: { x: x * 32 + 10, y: y * 32 + 10 } });

test('shows collision over the map and the blocks', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await expect(overlay(page)).toBeHidden();
  await page.getByLabel('Collision', { exact: true }).check();
  await expect(overlay(page)).toBeVisible();

  // Floor, wall, water and grass.
  await expect.poll(() => covered(page, 3, 0)).toBe(1);
  expect(await covered(page, 2, 0)).toBe(0);
  expect(await covered(page, 2, 1)).toBe(1);
  expect(await covered(page, 3, 1)).toBe(1);
  // A wall on one side covers 5 of 16 rows.
  expect(await covered(page, 5, 0)).toBeCloseTo(5 / 16);
  // Block 0 is always a wall.
  expect(await covered(page, 0, 0)).toBe(1);
  // The palette shows block 1 second.
  expect(await covered(page, 3, 0, 'Blocks')).toBe(1);
  expect(await covered(page, 2, 0, 'Blocks')).toBe(0);

  await expect(
    page.getByRole('list', { name: 'Collision symbols' }).getByRole('listitem'),
  ).toHaveText([
    'Wall',
    'Wall on one side',
    'Water',
    'Wild grass',
    'Ledge',
    'Door, stairs or other warp',
    'Unknown',
  ]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('names the collision under the pointer and the cursor', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await point(page, 3, 1);
  await expect(page.getByText('Block $01 at 1, 0', { exact: true })).toBeVisible();
  await page.getByRole('group', { name: 'Map view' }).press('c');
  await point(page, 3, 1);
  await expect(page.getByText('Block $01 at 1, 0: COLL_TALL_GRASS')).toBeVisible();
  await point(page, 2, 1);
  await expect(page.getByText('COLL_WATER')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(
    page.getByText('at 1, 1: COLL_FLOOR, COLL_WALL, COLL_WATER, COLL_TALL_GRASS'),
  ).toBeVisible();
  await page.keyboard.press('c');
  await expect(overlay(page)).toBeHidden();
});

test('follows edits to the map', async ({ page }) => {
  await openMap(page, 'Meadow', 'TestField');
  await page.getByLabel('Collision', { exact: true }).check();
  await expect.poll(() => covered(page, 4, 0)).toBe(1); // A ledge.
  await page.getByRole('option', { name: 'Block $01' }).click();
  await canvas(page).click({ position: { x: 64 * 2 + 20, y: 20 } });
  await expect.poll(() => covered(page, 4, 0)).toBe(0); // Floor.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => covered(page, 4, 0)).toBe(1);
});
