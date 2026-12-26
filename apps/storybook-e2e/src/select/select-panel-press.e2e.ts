import { Locator, expect, test } from '@playwright/test';
import { boxOf, openStory, settle, tap } from '../support';

const ASYNC_OPTIONS_STORY_ID = 'components-forms-select--async-options';
const OPTION_GROUP_SEARCH_STORY_ID = 'components-forms-select-option-group--with-search';

const press = (target: Locator, isMobile: boolean) => (isMobile ? tap(target) : target.click());

const countBlurs = (input: Locator) =>
  input.evaluate((element) => {
    element.dataset['blurs'] = '0';
    element.addEventListener('blur', () => (element.dataset['blurs'] = String(Number(element.dataset['blurs']) + 1)));
  });

const blurCount = async (input: Locator) => Number(await input.getAttribute('data-blurs'));

test.describe('select / a press inside the panel', () => {
  test('"Load more" leaves the focus in the search, so the keys go on in the list', async ({ page, isMobile }) => {
    const root = await openStory(page, ASYNC_OPTIONS_STORY_ID);
    const options = page.getByRole('option');
    const search = root.locator('input[etSelectSearch]');
    const loadMore = page.getByRole('button', { name: 'Load more' });

    await press(search, isMobile);
    await expect(options).toHaveCount(4);
    await countBlurs(search);

    await press(loadMore, isMobile);
    await expect(options).toHaveCount(8);
    await press(loadMore, isMobile);
    await expect(options).toHaveCount(12);
    await expect(loadMore).toHaveCount(0);

    await expect(search).toBeFocused();
    expect(await blurCount(search)).toBe(0);

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(root.getByText('Form value: null')).toBeHidden();
  });

  test('a second press on "Load more" while the page loads keeps the panel open', async ({ page, isMobile }) => {
    const root = await openStory(page, ASYNC_OPTIONS_STORY_ID);
    const options = page.getByRole('option');
    const search = root.locator('input[etSelectSearch]');
    const loadMore = page.locator('button.et-select-load-more');

    await press(search, isMobile);
    await expect(options).toHaveCount(4);
    await settle(page, 300);
    const box = await boxOf(loadMore);

    await press(loadMore, isMobile);
    await expect(loadMore).toBeDisabled();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

    await expect(options).toHaveCount(8);
    await expect(search).toBeFocused();
  });

  test('the "No options" row keeps the panel and the typed text', async ({ page, isMobile }) => {
    const root = await openStory(page, ASYNC_OPTIONS_STORY_ID);
    const search = root.locator('input[etSelectSearch]');
    const empty = page.locator('.et-select-state--empty');

    await press(search, isMobile);
    await expect(page.getByRole('option')).toHaveCount(4);
    await search.pressSequentially('zzz');
    await expect(empty).toBeVisible();
    await settle(page, 300);
    await press(empty, isMobile);
    await settle(page, 300);

    await expect(empty).toBeVisible();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('zzz');
  });

  test('a focusable element of the consumer takes the focus, and the panel stays open', async ({ page, isMobile }) => {
    const root = await openStory(page, ASYNC_OPTIONS_STORY_ID);
    const search = root.locator('input[etSelectSearch]');
    const empty = page.locator('.et-select-state--empty');

    await press(search, isMobile);
    await expect(page.getByRole('option')).toHaveCount(4);
    await search.pressSequentially('zzz');
    await expect(empty).toBeVisible();
    await settle(page, 300);
    await empty.evaluate((element) => {
      element.innerHTML = `
        <div role="button" tabindex="0"><span>Retry</span></div>
        <button type="button">Report</button>
        <a href="#help">Help</a>
        <input aria-label="Reason" />
      `;
    });

    for (const target of [
      empty.getByRole('button', { name: 'Retry' }),
      empty.getByRole('button', { name: 'Report' }),
      empty.getByRole('textbox', { name: 'Reason' }),
      empty.getByRole('link', { name: 'Help' }),
    ]) {
      await press(target, isMobile);
      await expect(target).toBeFocused();
      await settle(page, 300);
      await expect(empty).toBeVisible();
      await expect(search).toHaveAttribute('aria-expanded', 'true');
    }
  });

  test('a group label keeps the panel open', async ({ page, isMobile }) => {
    const root = await openStory(page, OPTION_GROUP_SEARCH_STORY_ID);
    const search = root.locator('input[etSelectSearch]');
    const label = page.locator('.et-select-overlay-pane .et-select-option-group-label').first();

    await press(search, isMobile);
    await expect(label).toBeVisible();
    await settle(page, 300);
    await press(label, isMobile);
    await settle(page, 300);

    await expect(search).toHaveAttribute('aria-expanded', 'true');
    await expect(search).toBeFocused();
  });
});
