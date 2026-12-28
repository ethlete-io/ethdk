import { Page, expect, test } from '@playwright/test';
import { boxOf, openStory } from '../support';

const STORY = 'components-overlays-page-scrollers-behind-a-side-sheet--default';
const PANE = '.et-overlay--right-sheet';

async function openSideSheet(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 });

  const root = await openStory(page, STORY);

  await root.getByRole('button', { name: 'Open side sheet' }).first().click();
  await expect(page.locator(PANE)).toHaveClass(/et-animation-enter-done/);
}

/** Compares pixels: WebKit's `elementFromPoint` ignores the rounded clip of a scroll container. */
async function cornersPaintPane(page: Page) {
  const pane = page.locator(PANE);
  const { x, y, height } = await boxOf(pane);
  const shoot = (top: number) => page.screenshot({ clip: { x, y: top, width: 2, height: 2 } });
  const shootCorners = async () => [await shoot(y), await shoot(y + height - 2)];

  const [top, bottom] = await shootCorners();
  await pane.evaluate((element) => (element.style.opacity = '0'));
  const [topBehind, bottomBehind] = await shootCorners();

  return { top: !top?.equals(topBehind as Buffer), bottom: !bottom?.equals(bottomBehind as Buffer) };
}

test.describe('side sheet corners', () => {
  test('a side sheet that fills the viewport has square corners', async ({ page }) => {
    await openSideSheet(page, 390);

    expect(await cornersPaintPane(page)).toEqual({ top: true, bottom: true });
  });

  test('a side sheet narrower than the viewport keeps its rounded corners', async ({ page }) => {
    await openSideSheet(page, 1024);

    expect(await cornersPaintPane(page)).toEqual({ top: false, bottom: false });
  });
});
