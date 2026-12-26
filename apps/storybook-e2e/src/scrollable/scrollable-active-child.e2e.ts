import { Page, expect, test } from '@playwright/test';
import { openStory, settle } from '../support';

const STORY_ID = 'components-layout-scrollable--default';
const VERTICAL_STORY_ID = 'components-layout-scrollable--vertical';
const SNAP_STORY_ID = 'components-layout-scrollable--with-snap';
const RTL_STORY_ID = 'components-layout-scrollable--rtl';
const CONTAINER = '.et-scrollable-container';

interface LayoutStep {
  track?: number;
  items?: number;
  itemsBeforeActive?: number;
}

const FINAL: LayoutStep = { track: 330, items: 100, itemsBeforeActive: 100 };

const PATHS: Record<string, LayoutStep[]> = {
  'a track that grows': [{ ...FINAL, track: 150 }, FINAL],
  'a track that shrinks': [{ ...FINAL, track: 380 }, FINAL],
  'children that shrink': [{ track: 330, items: 180, itemsBeforeActive: 180 }, FINAL],
  'children that grow': [{ track: 330, items: 60, itemsBeforeActive: 60 }, FINAL],
  'late content before the active child': [{ ...FINAL, itemsBeforeActive: 20 }, FINAL],
};

async function applyLayout(page: Page, step: LayoutStep, axis: 'inline' | 'block') {
  await page.evaluate(
    ({ track, items, itemsBeforeActive, axis }) => {
      const container = document.querySelector<HTMLElement>('.et-scrollable-container');
      const host = document.querySelector<HTMLElement>('.et-scrollable');
      const setSize = (element: HTMLElement, size: number) => {
        element.style.setProperty(`min-${axis}-size`, `${size}px`);
        element.style.setProperty(`${axis}-size`, `${size}px`);
      };

      if (container && host) setSize(axis === 'inline' ? host : container, track ?? 0);

      document.querySelectorAll<HTMLElement>('.et-sb-scrollable-item').forEach((item, index) => {
        setSize(item, (index < 3 ? itemsBeforeActive : items) ?? 0);
      });
    },
    { ...step, axis },
  );
  await settle(page, 100);
}

function readOffset(page: Page) {
  return page.locator(CONTAINER).evaluate((el) => Math.round(el.scrollLeft || el.scrollTop));
}

async function restOffset(page: Page, storyId: string, steps: LayoutStep[]) {
  await openStory(page, storyId);
  await settle(page, 100);

  for (const step of steps) await applyLayout(page, step, storyId === VERTICAL_STORY_ID ? 'block' : 'inline');

  return readOffset(page);
}

test.describe('scrollable / active child', () => {
  for (const [name, storyId] of Object.entries({
    ltr: STORY_ID,
    rtl: RTL_STORY_ID,
    vertical: VERTICAL_STORY_ID,
    snapping: SNAP_STORY_ID,
  })) {
    test(`rests at one offset however the layout got there (${name})`, async ({ page }) => {
      const expected = await restOffset(page, storyId, [FINAL]);

      expect(expected).not.toBe(0);

      for (const [path, steps] of Object.entries(PATHS)) {
        expect(await restOffset(page, storyId, steps), path).toBe(expected);
      }
    });
  }

  test('a strip scrolled by hand keeps its offset on a layout change', async ({ page }) => {
    await restOffset(page, STORY_ID, [FINAL]);

    await page.locator(CONTAINER).dispatchEvent('wheel');
    await page.locator(CONTAINER).evaluate((el) => (el.scrollLeft = 700));
    await applyLayout(page, { ...FINAL, track: 300 }, 'inline');

    expect(await readOffset(page)).toBe(700);
  });

  test('a strip scrolled by code keeps its offset while the active child stays visible', async ({ page }) => {
    await restOffset(page, STORY_ID, [FINAL]);

    await page.locator(CONTAINER).evaluate((el) => (el.scrollLeft = 200));
    await settle(page, 100);
    await applyLayout(page, { ...FINAL, track: 300 }, 'inline');

    expect(await readOffset(page)).toBe(200);
  });
});
