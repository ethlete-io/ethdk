import { expect, Locator, Page, test } from '@playwright/test';
import { openStory } from '../support';

const DEFAULT_ID = 'components-forms-rich-text-editor--default';
const UNDO = 'ControlOrMeta+z';
const REDO = 'ControlOrMeta+Shift+z';

type Mark = { name: string; tag: string; toggle: string | { tool: string }; markdown: [open: string, close: string] };

const BOLD: Mark = { name: 'bold', tag: 'strong', toggle: 'ControlOrMeta+b', markdown: ['**', '**'] };
const ITALIC: Mark = { name: 'italic', tag: 'em', toggle: 'ControlOrMeta+i', markdown: ['*', '*'] };

const MARKS: Mark[] = [
  BOLD,
  ITALIC,
  { name: 'underline', tag: 'u', toggle: 'ControlOrMeta+u', markdown: ['<u>', '</u>'] },
  { name: 'strike', tag: 'del', toggle: { tool: 'Strikethrough' }, markdown: ['~~', '~~'] },
  { name: 'code', tag: 'code', toggle: { tool: 'Inline code' }, markdown: ['`', '`'] },
  { ...ITALIC, name: 'italic from the toolbar', toggle: { tool: 'Italic' } },
];

const openEditor = async (page: Page, format: 'markdown' | 'html') => {
  const root = await openStory(page, DEFAULT_ID, { args: { valueFormat: format } });

  await root.locator('.et-rte-content').click();

  return root;
};

const toggle = (page: Page, root: Locator, { toggle: how }: Mark) =>
  typeof how === 'string'
    ? page.keyboard.press(how)
    : root.getByRole('button', { name: how.tool, exact: true }).click();

const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key);
};

const expectValue = (root: Locator, value: string) =>
  expect.poll(async () => ((await root.locator('pre.whitespace-pre-wrap').textContent()) ?? '').trim()).toBe(value);

const expectSameAfterReload = async (page: Page, root: Locator, value: string) => {
  await press(page, UNDO);
  await expect.poll(() => root.locator('pre.whitespace-pre-wrap').textContent()).not.toBe(value);
  await press(page, REDO);
  await expectValue(root, value);
};

for (const format of ['markdown', 'html'] as const) {
  test.describe(`rich-text-editor / blank line after a mark, ${format} value`, () => {
    test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard');

    const write = ({ tag, markdown: [open, close] }: Mark, text: string) =>
      format === 'html' ? `<${tag}>${text}</${tag}>` : `${open}${text}${close}`;
    // Markdown has no blank paragraphs, only blank lines inside a quote.
    const lines = (first: string, last: string) =>
      format === 'html' ? `<p>${first}</p><p><br></p><p>${last}</p>` : `${first}\n\n${last}`;

    const pick = <T>(markdown: T, html: T) => (format === 'html' ? html : markdown);

    for (const mark of MARKS) {
      test(`${mark.name} switched off`, async ({ page }) => {
        const root = await openEditor(page, format);

        await toggle(page, root, mark);
        await page.keyboard.type('it');
        await toggle(page, root, mark);
        await press(page, 'Enter', 'Enter');
        await page.keyboard.type('r');

        const value = lines(write(mark, 'it'), 'r');

        await expectValue(root, value);
        await expectSameAfterReload(page, root, value);
        await page.keyboard.type('x');
        await expectValue(root, lines(write(mark, 'it'), 'rx'));
      });

      test(`${mark.name} in a quote`, async ({ page }) => {
        const root = await openEditor(page, format);

        await page.keyboard.type('> ');
        await toggle(page, root, mark);
        await page.keyboard.type('it');
        await press(page, 'Shift+Enter', 'Shift+Enter');
        await toggle(page, root, mark);
        await page.keyboard.type('r');

        const first = write(mark, 'it');
        const value = pick<string | RegExp>(`> ${first}\n> \n> r`, /^<blockquote>.*it.*<br>.*<br>.*r<\/blockquote>$/);

        await expect(root.locator('pre.whitespace-pre-wrap')).toHaveText(value);
      });
    }

    test('a mark left on', async ({ page }) => {
      const root = await openEditor(page, format);

      await toggle(page, root, ITALIC);
      await page.keyboard.type('it');
      await press(page, 'Enter', 'Enter');
      await root.getByRole('button', { name: 'Bulleted list', exact: true }).click();
      await page.keyboard.type('r');

      const value = pick('*it*\n\n- *r*', '<p><em>it</em></p><p><br></p><ul><li><em>r</em></li></ul>');

      await expectValue(root, value);
      await expectSameAfterReload(page, root, value);
    });

    test('nested marks and two blank lines', async ({ page }) => {
      const root = await openEditor(page, format);

      await toggle(page, root, BOLD);
      await toggle(page, root, ITALIC);
      await page.keyboard.type('it');
      await toggle(page, root, BOLD);
      await toggle(page, root, ITALIC);
      await press(page, 'Enter', 'Enter', 'Enter');
      await page.keyboard.type('r');

      await expectValue(
        root,
        pick('***it***\n\nr', '<p><em><strong>it</strong></em></p><p><br></p><p><br></p><p>r</p>'),
      );
    });

    test('a heading with a mark', async ({ page }) => {
      const root = await openEditor(page, format);

      await page.keyboard.type('## ');
      await toggle(page, root, ITALIC);
      await page.keyboard.type('it');
      await toggle(page, root, ITALIC);
      await press(page, 'Enter', 'Enter');
      await page.keyboard.type('r');
      await expectValue(root, format === 'html' ? '<h2><em>it</em></h2><p><br></p><p>r</p>' : '## *it*\n\nr');
    });

    test('a list with a mark, left with a blank line', async ({ page }) => {
      const root = await openEditor(page, format);

      await page.keyboard.type('- ');
      await toggle(page, root, ITALIC);
      await page.keyboard.type('it');
      await toggle(page, root, ITALIC);
      await press(page, 'Enter', 'Enter', 'Enter');
      await page.keyboard.type('r');
      await expectValue(root, format === 'html' ? '<ul><li><em>it</em></li></ul><p><br></p><p>r</p>' : '- *it*\n\nr');
    });
  });
}
