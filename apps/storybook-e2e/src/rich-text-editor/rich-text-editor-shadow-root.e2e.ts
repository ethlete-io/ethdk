import { ElementHandle, expect, Page, test } from '@playwright/test';
import { openStory, settle } from '../support';

const DEFAULT_ID = 'components-forms-rich-text-editor--default';
const TEXT = 'one two three';

const expectValue = (page: Page, value: string) =>
  expect.poll(() => page.locator('#storybook-root pre').textContent()).toBe(value);

const openInShadowRoot = async (page: Page, mode: ShadowRootMode) => {
  const root = await openStory(page, DEFAULT_ID, { args: { value: TEXT } });
  const field = (await root.locator('et-form-field').elementHandle()) as ElementHandle<HTMLElement>;
  const editor = (await field.$('et-rich-text-editor')) as ElementHandle<HTMLElement>;
  const content = (await editor.$('.et-rte-content')) as ElementHandle<HTMLElement>;

  await field.evaluate((el, shadowMode) => {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: shadowMode });

    el.before(host);
    shadow.append(...[...document.querySelectorAll('style, link[rel="stylesheet"]')].map((s) => s.cloneNode(true)), el);
  }, mode);
  await settle(page, 300);

  return { editor, content };
};

const pointBefore = (content: ElementHandle<HTMLElement>, needle: string) =>
  content.evaluate((el, text) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const node = walker.nextNode() as Text;
    const range = document.createRange();

    range.setStart(node, node.data.indexOf(text));
    range.setEnd(node, node.data.indexOf(text) + 1);
    const rect = range.getBoundingClientRect();

    return { x: rect.left + 1, y: (rect.top + rect.bottom) / 2 };
  }, needle);

test.describe('rich-text-editor / a click into the text inside a shadow root', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: mouse clicks');

  for (const mode of ['open', 'closed'] as const) {
    test(`typing lands where the person clicked: ${mode}`, async ({ page }) => {
      const { content } = await openInShadowRoot(page, mode);
      const first = await pointBefore(content, 'ne two');

      await page.mouse.click(first.x, first.y);
      await page.keyboard.type('X');
      await expectValue(page, 'oXne two three');

      await settle(page, 600);
      const second = await pointBefore(content, 'hree');

      await page.mouse.click(second.x, second.y);
      await page.keyboard.type('Y');
      await expectValue(page, 'oXne two tYhree');
    });

    test(`a double click keeps its word selected: ${mode}`, async ({ page }) => {
      const { content } = await openInShadowRoot(page, mode);
      const word = await pointBefore(content, 'wo');

      await page.mouse.dblclick(word.x, word.y);
      await page.keyboard.type('X');

      await expectValue(page, 'one X three');
    });

    test(`a click beside the text lets the person type: ${mode}`, async ({ page }) => {
      const { editor } = await openInShadowRoot(page, mode);

      await editor.dispatchEvent('click');
      await page.keyboard.type('X');

      await expectValue(page, `X${TEXT}`);
    });
  }
});
