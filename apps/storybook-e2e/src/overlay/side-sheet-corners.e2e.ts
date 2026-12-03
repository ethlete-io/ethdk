import { Page, expect, test } from '@playwright/test';
import { openStory } from '../support';

const STORY = 'components-overlays-page-scrollers-behind-a-side-sheet--default';
const PANE = '.et-overlay--right-sheet';

async function openSideSheet(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 });

  const root = await openStory(page, STORY);

  await root.getByRole('button', { name: 'Open side sheet' }).first().click();
  await expect(page.locator(PANE)).toHaveClass(/et-animation-enter-done/);
}

async function cornersHitPane(page: Page) {
  return page.evaluate((selector) => {
    const pane = document.querySelector(selector);

    if (!pane) throw new Error('The side sheet is missing');

    const { left, top, bottom } = pane.getBoundingClientRect();
    const hitsPane = (x: number, y: number) => !!document.elementFromPoint(x, y)?.closest(selector);

    return { top: hitsPane(left + 1, top + 1), bottom: hitsPane(left + 1, bottom - 1) };
  }, PANE);
}

test.describe('side sheet corners', () => {
  test('a side sheet that fills the viewport has square corners', async ({ page }) => {
    await openSideSheet(page, 390);

    expect(await cornersHitPane(page)).toEqual({ top: true, bottom: true });
  });

  test('a side sheet narrower than the viewport keeps its rounded corners', async ({ page }) => {
    await openSideSheet(page, 1024);

    expect(await cornersHitPane(page)).toEqual({ top: false, bottom: false });
  });
});
