import { expect, Locator, Page, test } from '@playwright/test';
import { openStory, pressKey, settle } from '../support';

const HISTORY_STEP_MS = 600;

type Line = { shown: string; html: string; markdown: string };
type Format = 'html' | 'markdown';

const FORMATS: { format: Format; id: string }[] = [
  { format: 'markdown', id: 'components-forms-rich-text-editor--default' },
  { format: 'html', id: 'components-forms-rich-text-editor--html-value' },
];

const BLOCKS: {
  name: string;
  html: (lines: string[]) => string;
  markdown: (lines: string[]) => string;
}[] = [
  {
    name: 'list items',
    html: (lines) => `<ul>${lines.map((line) => `<li>${line}</li>`).join('')}</ul>`,
    markdown: (lines) => lines.map((line) => `- ${line}`).join('\n'),
  },
  {
    name: 'headings',
    html: (lines) => lines.map((line) => `<h2>${line}</h2>`).join(''),
    markdown: (lines) => lines.map((line) => `## ${line}`).join('\n\n'),
  },
  {
    name: 'paragraphs',
    html: (lines) => lines.map((line) => `<p>${line}</p>`).join(''),
    markdown: (lines) => lines.join('\n\n'),
  },
  {
    name: 'a paragraph and a quote',
    html: ([first, second]) => `<p>${first}</p>${second ? `<blockquote><p>${second}</p></blockquote>` : ''}`,
    markdown: ([first, second]) => `${first}${second ? `\n\n> ${second}` : ''}`,
  },
];

const line = (shown: string, html = shown, markdown = shown): Line => ({ shown, html, markdown });

const GAP = line('alpha  delta', 'alpha &nbsp;delta');
const REPLACED = line('alpha y delta');

const EDITS: { edit: string; key: string; after: Line[]; typed: Line[] }[] = [
  { edit: 'a letter', key: 'x', after: [line('alpha x delta')], typed: [line('alpha xy delta')] },
  { edit: 'Backspace', key: 'Backspace', after: [GAP], typed: [REPLACED] },
  { edit: 'Delete', key: 'Delete', after: [GAP], typed: [REPLACED] },
  { edit: 'cut', key: 'ControlOrMeta+x', after: [GAP], typed: [REPLACED] },
  { edit: 'paste', key: 'ControlOrMeta+v', after: [line('alpha pasted delta')], typed: [line('alpha pastedy delta')] },
  {
    edit: 'Enter',
    key: 'Enter',
    after: [line('alpha ', 'alpha&nbsp;'), line(' delta', '&nbsp;delta')],
    typed: [line('alpha ', 'alpha&nbsp;'), line('y delta')],
  },
];

const write = async (page: Page, content: Locator, html: string) => {
  await content.evaluate((root, text) => {
    root.focus();
    root.innerHTML = text;
    root.dispatchEvent(new InputEvent('input', { bubbles: true }));
  }, html);
  await settle(page, HISTORY_STEP_MS);
};

const edgeOf = (content: Locator, options: { word: string; edge: 'left' | 'right' }) =>
  content.evaluate((root, { word, edge }) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

    while (walker.nextNode()) {
      const text = walker.currentNode as Text;
      const start = text.data.indexOf(word);

      if (start < 0) continue;

      const range = document.createRange();

      range.setStart(text, start);
      range.setEnd(text, start + word.length);

      const box = range.getBoundingClientRect();

      return { x: box[edge], y: box.y + box.height / 2 };
    }

    throw new Error(`"${word}" is not in the editor`);
  }, options);

const selectedText = (page: Page) => page.evaluate(() => getSelection()?.toString().replace(/\s+/g, ' '));

const selectWithMouse = async (page: Page, content: Locator, { from, to }: { from: string; to: string }) => {
  const start = await edgeOf(content, { word: from, edge: 'left' });
  const end = await edgeOf(content, { word: to, edge: 'right' });

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => selectedText(page)).toBe(`${from} ${to}`);
};

/** The lines a person sees: `innerText` leaves out the spaces that CSS collapses. */
const shownLines = (content: Locator) =>
  content.evaluate((root) => (root as HTMLElement).innerText.replaceAll('\u00a0', ' ').split('\n').filter(Boolean));

const copyText = async (page: Page, text: string) => {
  await page.evaluate((copied) => {
    const source = document.body.appendChild(document.createElement('textarea'));

    source.value = copied;
    source.select();
  }, text);
  await page.keyboard.press('ControlOrMeta+c');
};

test.describe('rich-text-editor / spaces beside a selection across two lines', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard and mouse');

  for (const { format, id } of FORMATS) {
    for (const { name, html, markdown } of BLOCKS) {
      const valueOf = (lines: Line[]) =>
        format === 'html' ? html(lines.map((part) => part.html)) : markdown(lines.map((part) => part.markdown));

      for (const { edit, key, after, typed } of EDITS) {
        test(`${format}: ${edit} over a selection in ${name} keeps them`, async ({ page }) => {
          const root = await openStory(page, id);
          const content = root.locator('.et-rte-content');
          const value = root.locator('pre').last();
          const readValue = () => value.evaluate((element) => element.textContent);

          await copyText(page, 'pasted');
          await write(page, content, html(['alpha beta', 'gamma delta']));

          const before = (await readValue()) ?? '';

          await selectWithMouse(page, content, { from: 'beta', to: 'gamma' });
          await pressKey(page, key);
          expect(await shownLines(content)).toEqual(after.map(({ shown }) => shown));
          await expect.poll(readValue).toBe(valueOf(after));

          await page.keyboard.press('ControlOrMeta+z');
          await expect.poll(readValue).toBe(before);
          await expect.poll(() => selectedText(page)).toBe('beta gamma');

          await pressKey(page, key);
          await page.keyboard.type('y');
          await expect.poll(() => shownLines(content)).toEqual(typed.map(({ shown }) => shown));
          await expect.poll(readValue).toBe(valueOf(typed));
        });
      }
    }

    test(`${format}: a space at the end or the start of the joined line stays while a person types on`, async ({
      page,
    }) => {
      const root = await openStory(page, id);
      const content = root.locator('.et-rte-content');

      await write(page, content, '<p>alpha beta</p><p>gamma</p>');
      await selectWithMouse(page, content, { from: 'beta', to: 'gamma' });
      await pressKey(page, 'Backspace');
      expect(await shownLines(content)).toEqual(['alpha ']);
      await page.keyboard.type('y');
      await expect.poll(() => shownLines(content)).toEqual(['alpha y']);

      await write(page, content, '<p>alpha</p><p>gamma delta</p>');
      await selectWithMouse(page, content, { from: 'alpha', to: 'gamma' });
      await pressKey(page, 'Backspace');
      expect(await shownLines(content)).toEqual([' delta']);
      await page.keyboard.type('y');
      await expect.poll(() => shownLines(content)).toEqual(['y delta']);
    });

    test(`${format}: a space typed over the selection stands between the two others`, async ({ page }) => {
      const root = await openStory(page, id);
      const content = root.locator('.et-rte-content');

      await write(page, content, '<p>alpha beta</p><p>gamma delta</p>');
      await selectWithMouse(page, content, { from: 'beta', to: 'gamma' });
      await pressKey(page, 'Space');
      expect(await shownLines(content)).toEqual(['alpha   delta']);
      await page.keyboard.type('y');
      await expect.poll(() => shownLines(content)).toEqual(['alpha  y delta']);
    });
  }
});
