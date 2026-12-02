import { expect, test } from '@playwright/test';
import { openStory } from '../support';

const STORY_ID = 'components-layout-accordion--hidden-parent';

const CONTENT = ['accordion-content', 'collapse-content'];

test.describe('accordion and collapse / hidden parent', () => {
  for (const name of CONTENT) {
    test(`${name} of an open item follows a parent with visibility hidden`, async ({ page }) => {
      const root = await openStory(page, STORY_ID);
      const content = root.locator(`[data-test="${name}"]`);

      await expect(content).toHaveCSS('visibility', 'hidden');
    });

    test(`${name} of an open item is visible in a visible parent`, async ({ page }) => {
      const root = await openStory(page, STORY_ID, { args: { hiddenParent: false } });
      const content = root.locator(`[data-test="${name}"]`);

      await expect(content).toHaveCSS('visibility', 'visible');
      await expect(content).toBeVisible();
    });
  }

  test('closing an open collapse keeps it visible until the transition ends, then hides it', async ({ page }) => {
    const root = await openStory(page, STORY_ID, { args: { hiddenParent: false } });
    const panel = root.locator('et-collapse');
    const clip = root.locator('[data-test="collapse-content"]');

    await expect(clip).toHaveCSS('visibility', 'visible');
    await panel.evaluate((el) => el.removeAttribute('data-open'));
    const mid = await panel.evaluate((el) => getComputedStyle(el).visibility);
    expect(mid).toBe('visible');
    await expect(panel).toHaveCSS('visibility', 'hidden');
  });
});
