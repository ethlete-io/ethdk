import { expect, test } from '@playwright/test';
import { openStory } from '../support';

const FORMATS = [
  { format: 'Markdown', id: 'components-forms-rich-text-editor--default' },
  { format: 'HTML', id: 'components-forms-rich-text-editor--html-value' },
];

for (const { format, id } of FORMATS) {
  test(`rich-text-editor / ${format}: Ctrl+B, Ctrl+I and Ctrl+U mark a new line and the next typed text`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'pointer-only: keyboard');

    const root = await openStory(page, id);
    const content = root.locator('.et-rte-content');

    for (const { key, tag } of [
      { key: 'b', tag: 'strong' },
      { key: 'i', tag: 'em' },
      { key: 'u', tag: 'u' },
    ]) {
      await test.step(key, async () => {
        await content.click();
        await page.keyboard.press('ControlOrMeta+a');
        await page.keyboard.press('Backspace');
        await page.keyboard.type('First');
        await page.keyboard.press('Enter');
        await page.keyboard.type('Second');
        await page.keyboard.press('Shift+Home');
        await page.keyboard.press(`ControlOrMeta+${key}`);
        await expect(content.locator(tag)).toHaveText('Second');

        await page.keyboard.press(`ControlOrMeta+${key}`);
        await expect(content.locator(tag)).toHaveCount(0);

        await page.keyboard.press('End');
        await page.keyboard.press(`ControlOrMeta+${key}`);
        await page.keyboard.type('x');
        await expect(content.locator(tag)).toHaveText('x');
      });
    }
  });
}
