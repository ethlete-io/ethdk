import { Page, expect, test } from '@playwright/test';
import { openStory } from '../support';

async function openDialog(page: Page) {
  const root = await openStory(page, 'components-overlays-alert-dialog--default');
  await root.getByRole('button', { name: 'Remove editor (component slot)' }).click();

  return page.locator('.et-overlay--dialog');
}

async function openBottomSheet(page: Page) {
  const root = await openStory(page, 'components-overlays-sheet-under-the-browser-bars--default');
  await root.getByRole('button', { name: 'Open sheet' }).click();

  return page.locator('.et-overlay--bottom-sheet');
}

test.describe('overlay / spacing and radius tokens', () => {
  test('the dialog keeps its pane padding, gaps, and radius with the tokens unset', async ({ page }) => {
    const pane = await openDialog(page);

    await expect(pane.locator('.et-overlay-body')).toHaveCSS('padding-inline', '16px');
    await expect(pane.locator('.et-alert-dialog-slot')).toHaveCSS('margin-block-start', '12px');
    await expect(pane.locator('.et-alert-dialog-actions')).toHaveCSS('gap', '8px');
    await expect(pane).toHaveCSS('border-radius', '16px');
  });

  test('the dialog padding and gaps follow the product spacing base', async ({ page }) => {
    const pane = await openDialog(page);
    const body = pane.locator('.et-overlay-body');
    await page.evaluate(() => document.documentElement.style.setProperty('--et-spacing', '0.8rem'));

    await expect(body).toHaveCSS('padding-inline', '32px');
    await expect(pane.locator('.et-alert-dialog-slot')).toHaveCSS('margin-block-start', '24px');
    await expect(pane.locator('.et-alert-dialog-actions')).toHaveCSS('gap', '16px');

    await pane.evaluate((el) => el.style.setProperty('--et-overlay-padding-inline', '7px'));

    await expect(body).toHaveCSS('padding-inline', '7px');
  });

  test('the dialog pane follows the product xl radius', async ({ page }) => {
    const pane = await openDialog(page);
    await page.evaluate(() => document.documentElement.style.setProperty('--et-radius-xl', '24px'));

    await expect(pane).toHaveCSS('border-radius', '24px');

    await pane.evaluate((el) => el.style.setProperty('--et-overlay-radius', '7px'));

    await expect(pane).toHaveCSS('border-radius', '7px');
  });

  test('the bottom sheet keeps its top radius with the token unset', async ({ page }) => {
    const pane = await openBottomSheet(page);

    await expect(pane).toHaveCSS('border-top-left-radius', '16px');
    await expect(pane).toHaveCSS('border-top-right-radius', '16px');
  });

  test('the bottom sheet top corners follow the product xl radius', async ({ page }) => {
    const pane = await openBottomSheet(page);
    await page.evaluate(() => document.documentElement.style.setProperty('--et-radius-xl', '24px'));

    await expect(pane).toHaveCSS('border-top-left-radius', '24px');
    await expect(pane).toHaveCSS('border-top-right-radius', '24px');
  });
});
