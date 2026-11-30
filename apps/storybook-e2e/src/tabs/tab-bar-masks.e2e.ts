import { expect, test } from '@playwright/test';
import { openStory } from '../support';

const BARS = [
  { name: 'tab group', storyId: 'components-navigation-tabs-tabs--default', bar: 'et-tab-group' },
  { name: 'nav tabs', storyId: 'components-navigation-tabs-nav-tabs--default', bar: 'et-nav-tabs' },
] as const;

for (const { name, storyId, bar } of BARS) {
  test(`an overflowing ${name} bar fades its scroll edge`, async ({ page }) => {
    await page.setViewportSize({ width: 200, height: 720 });
    const root = await openStory(page, storyId);
    const container = root.locator(`${bar} .et-scrollable-container`).first();

    await expect.poll(() => container.evaluate((el) => el.scrollWidth > el.clientWidth + 1)).toBe(true);
    await expect.poll(() => container.evaluate((el) => getComputedStyle(el).maskImage)).not.toBe('none');
  });
}
