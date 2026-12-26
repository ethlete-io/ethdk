import { Locator, Page, expect, test } from '@playwright/test';
import { boxOf, openStory, settle, tap } from '../support';

const DEFAULT_STORY_ID = 'components-forms-cascader--default';
const SEARCH_STORY_ID = 'components-forms-cascader--search';
const ASYNC_ERROR_STORY_ID = 'components-forms-cascader--async-error';

const press = (target: Locator, isMobile: boolean) => (isMobile ? tap(target) : target.click());

async function pressAt(page: Page, x: number, y: number, isMobile: boolean) {
  await (isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
}

async function pressCenter(page: Page, target: Locator, isMobile: boolean) {
  const box = await boxOf(target);

  await pressAt(page, box.x + box.width / 2, box.y + box.height / 2, isMobile);
}

async function openPanel(page: Page, storyId: string, isMobile: boolean) {
  const root = await openStory(page, storyId);
  const trigger = root.getByRole('combobox');

  await press(trigger, isMobile);
  await expect(page.locator('.et-cascader-panel')).toBeVisible();
  await settle(page, 500);

  return trigger;
}

test.describe('cascader / a press inside the panel that hits no option', () => {
  test('the "No matches" row keeps the panel, the focus and the typed text', async ({ page, isMobile }) => {
    const trigger = await openPanel(page, SEARCH_STORY_ID, isMobile);
    const search = page.locator('input[etCascaderSearch]');
    const empty = page.locator('.et-cascader-state--empty');

    await search.pressSequentially('zzz');
    await expect(empty).toBeVisible();
    await settle(page, 300);
    await press(empty, isMobile);
    await settle(page, 300);

    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(empty).toBeVisible();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('zzz');
  });

  test('the message of a failed level keeps the panel open for its Retry', async ({ page, isMobile }) => {
    const trigger = await openPanel(page, ASYNC_ERROR_STORY_ID, isMobile);
    const message = page.locator('.et-cascader-state-error-message');

    await expect(message).toBeVisible();
    await settle(page, 300);
    await press(message, isMobile);
    await settle(page, 300);

    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await press(page.getByRole('button', { name: 'Retry' }), isMobile);
    await expect(page.getByRole('treeitem', { name: 'UEFA Euro' })).toBeFocused();
  });

  test('a disabled result keeps the panel and the focus', async ({ page, isMobile }) => {
    const trigger = await openPanel(page, SEARCH_STORY_ID, isMobile);
    const search = page.locator('input[etCascaderSearch]');
    const disabledResult = page.locator('.et-cascader-search-option[data-disabled]');

    await search.pressSequentially('final');
    await expect(disabledResult).toBeVisible();
    await settle(page, 300);
    await pressCenter(page, disabledResult, isMobile);
    await settle(page, 300);

    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(search).toBeFocused();
  });
});

test.describe('cascader / a tap on the sheet header', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: the bottom sheet');

  test('keeps the sheet and the drilled level', async ({ page }) => {
    const trigger = await openPanel(page, DEFAULT_STORY_ID, true);

    await tap(page.getByRole('treeitem', { name: 'UEFA Euro' }));
    await expect(page.getByRole('treeitem', { name: 'Group stage' })).toBeFocused();
    await settle(page, 300);
    await pressCenter(page, page.locator('.et-cascader-sheet-title-slot'), true);
    await settle(page, 300);

    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('treeitem', { name: 'Group stage' })).toBeFocused();
  });
});
