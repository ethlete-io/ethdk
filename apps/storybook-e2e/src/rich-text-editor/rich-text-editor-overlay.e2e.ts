import { expect, Page, test } from '@playwright/test';
import { openStory, settle } from '../support';

const IN_OVERLAY_ID = 'components-forms-rich-text-editor-in-overlay--default';

const collectAngularErrors = (page: Page) => {
  const errors: string[] = [];

  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.text().includes('NG0')) errors.push(message.text());
  });

  return errors;
};

const countMutations = (page: Page, ms: number) =>
  page.locator('.et-overlay-body').evaluate(
    (body, duration) =>
      new Promise<number>((resolve) => {
        let count = 0;
        const observer = new MutationObserver((records) => (count += records.length));

        observer.observe(body, { attributes: true, subtree: true });
        setTimeout(() => {
          observer.disconnect();
          resolve(count);
        }, duration);
      }),
    ms,
  );

test.describe('rich-text-editor / in an overlay', () => {
  for (const kind of ['Dialog', 'Sheet', 'Anchored']) {
    test(`the page stays responsive with the editor in the body: ${kind}`, async ({ page }) => {
      const errors = collectAngularErrors(page);
      const root = await openStory(page, IN_OVERLAY_ID);

      await root.getByRole('button', { name: kind }).click();

      const content = page.locator('.et-overlay-body .et-rte-content');

      await expect(content).toBeVisible();
      await settle(page, 600);
      expect(await countMutations(page, 300)).toBe(0);

      await content.click();
      await page.keyboard.type('Won the cup');

      await expect(content).toHaveText('Won the cup');
      expect(errors).toEqual([]);

      await page.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(content).toHaveCount(0);
    });
  }
});
