import { expect, test } from '@playwright/test';
import { openStory } from '../support';

test.describe('forms / spacing and radius tokens', () => {
  for (const [control, story] of [
    ['input', 'components-forms-input--default'],
    ['select trigger', 'components-forms-select--default'],
  ] as const) {
    test(`the ${control} keeps its default padding and radius`, async ({ page }) => {
      const root = await openStory(page, story);
      const frame = root.locator('.et-form-field-control-frame').first();

      await expect(frame).toHaveCSS('padding-inline', '12px');
      await expect(frame).toHaveCSS('padding-block', '6px');
      await expect(frame).toHaveCSS('border-radius', '5px');
    });

    test(`the ${control} follows the product tokens and accepts field overrides`, async ({ page }) => {
      const root = await openStory(page, story);
      const field = root.locator('et-form-field').first();
      const frame = field.locator('.et-form-field-control-frame');

      await page.evaluate(() => {
        document.documentElement.style.setProperty('--et-spacing', '0.8rem');
        document.documentElement.style.setProperty('--et-radius-sm', '12px');
      });

      await expect(frame).toHaveCSS('padding-inline', '24px');
      await expect(frame).toHaveCSS('padding-block', '12px');
      await expect(frame).toHaveCSS('border-radius', '12px');

      await field.evaluate((el) => {
        el.style.setProperty('--et-form-field-control-padding-inline', '9px');
        el.style.setProperty('--et-form-field-control-border-radius', '7px');
      });

      await expect(frame).toHaveCSS('padding-inline', '9px');
      await expect(frame).toHaveCSS('border-radius', '7px');
    });
  }
});

test.describe('forms / overlay panel corner radius', () => {
  for (const [name, radius, corners] of [
    ['caps a pill field', '9999px', ['12px', '12px', '12px', '12px']],
    ['caps each corner of a multi-value field', '9999px 8px 0 0', ['12px', '8px', '0px', '0px']],
    ['keeps the radius of a slightly rounded field', '4px', ['4px', '4px', '4px', '4px']],
  ] as const) {
    test(`the select panel ${name}`, async ({ page }) => {
      const root = await openStory(page, 'components-forms-select--default');
      const field = root.locator('et-form-field').first();

      await field.evaluate((el, value) => el.style.setProperty('--et-form-field-control-border-radius', value), radius);
      await field.locator('.et-form-field-control-frame').click();

      const panel = page.locator('.et-select-panel');

      for (const [index, corner] of ['top-left', 'top-right', 'bottom-right', 'bottom-left'].entries()) {
        await expect(panel).toHaveCSS(`border-${corner}-radius`, corners[index] as string);
      }
    });
  }
});
