import { expect, Locator, test } from '@playwright/test';
import { openStory, settle } from '../support';

const FORMATS = [
  { format: 'Markdown', id: 'components-forms-rich-text-editor--default' },
  { format: 'HTML', id: 'components-forms-rich-text-editor--html-value' },
];

const selectWords = (content: Locator, options: { block: number; words: string }) =>
  content.evaluate((element, { block, words }) => {
    const text = element.children[block]?.firstChild as Text;
    const start = text.data.indexOf(words);

    getSelection()?.setBaseAndExtent(text, start, text, start + words.length);

    const { x, y, width, height } = (getSelection() as Selection).getRangeAt(0).getBoundingClientRect();

    return { left: x, x: x + width / 2, y: y + height / 2 };
  }, options);

for (const { format, id } of FORMATS) {
  test(`rich-text-editor / ${format}: one undo takes a drag of several words back`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'pointer-only: drag');

    const root = await openStory(page, id);
    const content = root.locator('.et-rte-content');
    const value = root.locator('pre').last();

    await content.evaluate((element) => {
      element.focus();
      element.innerHTML = '<p>One two three end</p><p>Four five</p>';
      element.dispatchEvent(new InputEvent('input', { bubbles: true }));
    });

    const before = (await value.textContent()) ?? '';
    const target = await selectWords(content, { block: 1, words: 'five' });
    const source = await selectWords(content, { block: 0, words: 'two three' });

    await page.mouse.move(source.x, source.y);
    await page.mouse.down();
    await settle(page, 250);
    await page.mouse.move(source.x + 12, source.y + 3, { steps: 4 });
    await page.mouse.move(target.left, target.y, { steps: 6 });
    await page.mouse.up();
    await expect(content.locator('p').last()).toContainText('two three');

    await page.keyboard.press('ControlOrMeta+z');
    await expect(value).toHaveText(before);
  });
}
