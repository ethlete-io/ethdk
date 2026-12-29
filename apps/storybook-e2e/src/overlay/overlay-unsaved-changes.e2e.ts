import { expect, test } from '@playwright/test';
import { openStory } from '../support';

const STORY_ID = 'components-overlays-overlay-unsaved-changes--default';

test.describe('overlay unsaved changes / browser history', () => {
  test('back asks, stay keeps page and history, discard finishes the step', async ({ page }) => {
    const root = await openStory(page, STORY_ID);

    await root.getByRole('link', { name: 'Go to page one' }).click();
    await expect(page).toHaveURL(/#\/one$/);
    await root.getByRole('link', { name: 'Go to page two' }).click();
    await expect(page).toHaveURL(/#\/two$/);
    await root.getByRole('link', { name: 'Go to page one' }).click();
    await expect(page).toHaveURL(/#\/one$/);
    await page.goBack();
    await expect(root.getByText('Page two', { exact: true })).toBeVisible();

    await root.getByRole('button', { name: 'Edit item' }).click();
    const input = page.getByRole('textbox', { name: 'Title' });
    const stay = page.getByRole('button', { name: 'Keep editing' });

    await input.fill('Changed');

    for (const step of ['back', 'forward'] as const) {
      await page.evaluate((name) => window.history[name](), step);
      await stay.click();
      await expect(stay).toBeHidden();
      await expect(page).toHaveURL(/#\/two$/);
      await expect(input).toHaveValue('Changed');
      await expect(root.getByText('Page two', { exact: true })).toBeAttached();
    }

    await page.evaluate(() => window.history.back());
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(input).toBeHidden();
    await expect(page).toHaveURL(/#\/one$/);
    await expect(root.getByText('Page one', { exact: true })).toBeVisible();

    await page.goForward();
    await expect(root.getByText('Page two', { exact: true })).toBeVisible();
    await page.goForward();
    await expect(root.getByText('Page one', { exact: true })).toBeVisible();
  });
});
