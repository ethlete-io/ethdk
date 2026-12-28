import { Locator, Page, expect, test } from '@playwright/test';
import { openStory, pressKey } from '../support';

const WEEK_STORY_ID = 'components-date-time-scheduler--week';
const TREE_STORY_ID = 'components-data-display-tree--default';
const VIRTUALIZED_TABLE_STORY_ID = 'components-data-display-table--virtualized';
const PAGE_STICKY_TABLE_STORY_ID = 'components-data-display-table--page-sticky-header';
const MENU_STORY_ID = 'components-overlays-menu--without-hover-open';
const OVERLAY_STORY_ID = 'components-overlays-overlay-unsaved-changes--default';

async function expectOverflow(scroller: Locator): Promise<void> {
  await expect
    .poll(() => scroller.evaluate((el) => el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth))
    .toBe(true);
}

/** Tabs on from an element right before `scroller` and asserts that the stop is inside it, not the scroller. */
async function expectTabGoesInside(page: Page, scroller: Locator): Promise<void> {
  await expectOverflow(scroller);
  await scroller.evaluate((el) => {
    const before = el.ownerDocument.createElement('button');

    el.before(before);
    before.focus();
  });

  await page.keyboard.down('Tab');
  await expect(scroller.locator(':focus')).toHaveCount(1);
  await expect(scroller).toHaveAttribute('tabindex', '-1');
  await page.keyboard.up('Tab');
  await expect(scroller).not.toHaveAttribute('tabindex');
}

test.describe('scroll containers / Tab goes to the content, not to the container', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only');

  test('scheduler time grid', async ({ page }) => {
    const root = await openStory(page, WEEK_STORY_ID);

    await expectTabGoesInside(page, root.locator('.et-scheduler-time-grid-body'));
  });

  test('tree with a limited height', async ({ page }) => {
    const root = await openStory(page, TREE_STORY_ID);
    const tree = root.locator('.et-tree');

    await tree.evaluate((el) => {
      el.style.height = '80px';
      el.style.overflow = 'auto';
    });

    await expectTabGoesInside(page, tree);
  });

  test('table that scrolls itself', async ({ page }) => {
    const root = await openStory(page, VIRTUALIZED_TABLE_STORY_ID);

    await expectTabGoesInside(page, root.locator('.et-table-host'));
  });

  test('table under a page-sticky header', async ({ page }) => {
    await page.setViewportSize({ width: 500, height: 700 });
    const root = await openStory(page, PAGE_STICKY_TABLE_STORY_ID);

    await expectTabGoesInside(page, root.locator('.et-table-scroller'));
  });

  test('overlay body', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 300 });
    const root = await openStory(page, OVERLAY_STORY_ID);

    await root.getByRole('button').first().click();
    await expectTabGoesInside(page, page.locator('.et-overlay-body'));
  });

  test('menu', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 160 });
    await openStory(page, MENU_STORY_ID);

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');
    await expect(page.getByRole('menuitem').first()).toBeFocused();

    const body = page.locator('.et-menu-body');

    await expectOverflow(body);
    await body.evaluate((el) => {
      el.addEventListener('focus', () => (el.ownerDocument.body.dataset['menuBodyFocused'] = 'true'));
    });

    await pressKey(page, 'Tab');
    await expect(page.locator('body')).not.toHaveAttribute('data-menu-body-focused');
  });
});
