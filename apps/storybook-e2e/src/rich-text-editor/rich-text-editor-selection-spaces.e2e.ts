import { expect, Locator, Page, test } from '@playwright/test';
import { openStory, pressKey, settle } from '../support';

const HISTORY_STEP_MS = 600;

type Line = { shown: string; html: string; markdown: string };
type Format = 'html' | 'markdown';

const DEFAULT_ID = 'components-forms-rich-text-editor--default';

const FORMATS: { format: Format; id: string }[] = [
  { format: 'markdown', id: DEFAULT_ID },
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

const CODE_VALUE: Record<Format, (code: string) => string> = {
  html: (code) => `<pre><code>${code}</code></pre>`,
  markdown: (code) => `\`\`\`\n${code}\n\`\`\``,
};

const GAMMA_BELOW: Record<Format, string> = { html: '<p>gamma</p>', markdown: '\n\ngamma' };

const inBoth = (lines: string[]) => ({ html: lines, markdown: lines });

/** Markdown stores no space at the edge of a line, and shows two spaces in a row as one. */
const REDONE: { edit: string; key: string; shown: Record<Format, string[]>; typed: Record<Format, string[]> }[] = [
  { edit: 'a letter', key: 'y', shown: inBoth(['alpha y delta']), typed: inBoth(['alpha yx delta']) },
  {
    edit: 'paste',
    key: 'ControlOrMeta+v',
    shown: inBoth(['alpha pasted delta']),
    typed: inBoth(['alpha pastedx delta']),
  },
  {
    edit: 'Backspace',
    key: 'Backspace',
    shown: { html: ['alpha  delta'], markdown: ['alpha delta'] },
    typed: { html: ['alpha x delta'], markdown: ['alpha xdelta'] },
  },
  {
    edit: 'Enter',
    key: 'Enter',
    shown: { html: ['alpha ', ' delta'], markdown: ['alpha', 'delta'] },
    typed: { html: ['alpha ', 'x delta'], markdown: ['alpha', 'xdelta'] },
  },
];

const CODE_EDITS: { edit: string; key: string; lines: string[] }[] = [
  { edit: 'a letter', key: 'x', lines: ['alpha x delta'] },
  { edit: 'paste', key: 'ControlOrMeta+v', lines: ['alpha pasted delta'] },
  { edit: 'Shift+Enter', key: 'Shift+Enter', lines: ['alpha ', ' delta'] },
];

/** Markdown stores no empty line at the edge of a code block. */
const EMPTIED_CODE_EDITS: {
  edit: string;
  key: string;
  code: Record<Format, string>;
  typed: Record<Format, string>;
}[] = [
  { edit: 'a letter', key: 'x', code: { html: 'x', markdown: 'x' }, typed: { html: 'xy', markdown: 'xy' } },
  {
    edit: 'paste',
    key: 'ControlOrMeta+v',
    code: { html: 'pasted', markdown: 'pasted' },
    typed: { html: 'pastedy', markdown: 'pastedy' },
  },
  {
    edit: 'Shift+Enter',
    key: 'Shift+Enter',
    code: { html: '\n\n', markdown: '' },
    typed: { html: '\ny', markdown: 'y' },
  },
];

const LINE_ABOVE_BLOCKS: { name: string; html: string }[] = [
  { name: 'a paragraph', html: '<p>one</p>' },
  { name: 'a heading', html: '<h2>one</h2>' },
  { name: 'a list item', html: '<ul><li>one</li></ul>' },
  { name: 'a quote', html: '<blockquote>one</blockquote>' },
  { name: 'a code block', html: '<pre><code>one</code></pre>' },
];

const LINE_ABOVE_EDITS: { edit: string; key: string; shown: string[]; typed: string[] }[] = [
  { edit: 'a letter', key: 'x', shown: ['one', 'x'], typed: ['one', 'xy'] },
  { edit: 'paste', key: 'ControlOrMeta+v', shown: ['one', 'pasted'], typed: ['one', 'pastedy'] },
  { edit: 'cut', key: 'ControlOrMeta+x', shown: ['one'], typed: ['one', 'y'] },
  { edit: 'Delete', key: 'Delete', shown: ['one'], typed: ['one', 'y'] },
  { edit: 'Backspace', key: 'Backspace', shown: ['one'], typed: ['one', 'y'] },
  { edit: 'Enter', key: 'Enter', shown: ['one'], typed: ['one', 'y'] },
  { edit: 'Shift+Enter', key: 'Shift+Enter', shown: ['one'], typed: ['one', 'y'] },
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

const selectedText = (page: Page) => page.evaluate(() => getSelection()?.toString().replace(/\s+/g, ' ').trim());

const selectWithMouse = async (page: Page, content: Locator, { from, to }: { from: string; to: string }) => {
  const start = await edgeOf(content, { word: from, edge: 'left' });
  const end = await edgeOf(content, { word: to, edge: 'right' });

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => selectedText(page)).toBe(from === to ? from : `${from} ${to}`);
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

    for (const { edit, key, shown, typed } of REDONE) {
      test(`${format}: redo of ${edit} over a selection puts the caret back`, async ({ page }) => {
        const root = await openStory(page, id);
        const content = root.locator('.et-rte-content');

        await copyText(page, 'pasted');
        await write(page, content, '<p>alpha beta</p><p>gamma delta</p>');
        await selectWithMouse(page, content, { from: 'beta', to: 'gamma' });
        await pressKey(page, key);
        await page.keyboard.press('ControlOrMeta+z');
        await expect.poll(() => selectedText(page)).toBe('beta gamma');
        await page.keyboard.press('ControlOrMeta+Shift+z');
        await expect.poll(() => shownLines(content)).toEqual(shown[format]);
        await page.keyboard.type('x');
        await expect.poll(() => shownLines(content)).toEqual(typed[format]);
      });
    }

    test(`${format}: undo and redo of a code block keep the selection in an indented line`, async ({ page }) => {
      const root = await openStory(page, DEFAULT_ID, { args: { valueFormat: format } });
      const content = root.locator('.et-rte-content');

      await write(page, content, '<p>  alpha beta gamma</p>');
      await selectWithMouse(page, content, { from: 'beta', to: 'beta' });
      await root.getByRole('button', { name: 'Code block', exact: true }).click();
      await expect(content.locator('pre')).toHaveCount(1);
      await expect.poll(() => selectedText(page)).toBe('beta');

      for (const [key, blocks] of [
        ['ControlOrMeta+z', 0],
        ['ControlOrMeta+Shift+z', 1],
        ['ControlOrMeta+z', 0],
      ] as const) {
        await page.keyboard.press(key);
        await expect(content.locator('pre')).toHaveCount(blocks);
        await expect.poll(() => selectedText(page)).toBe('beta');
      }

      await page.keyboard.type('x');
      await expect.poll(async () => (await shownLines(content)).map((text) => text.trim())).toEqual(['alpha x gamma']);
    });

    for (const { edit, key, lines } of CODE_EDITS) {
      test(`${format}: ${edit} over a selection from a code block into a paragraph stays code`, async ({ page }) => {
        const root = await openStory(page, DEFAULT_ID, { args: { valueFormat: format } });
        const content = root.locator('.et-rte-content');
        const value = root.locator('pre').last();
        const readValue = () => value.evaluate((element) => element.textContent);
        const after = CODE_VALUE[format](lines.join('\n'));

        await copyText(page, 'pasted');
        await write(page, content, '<pre><code>alpha beta</code></pre><p>gamma delta</p>');

        const before = (await readValue()) ?? '';

        await selectWithMouse(page, content, { from: 'beta', to: 'gamma' });
        await pressKey(page, key);
        await expect.poll(readValue).toBe(after);

        await page.keyboard.press('ControlOrMeta+z');
        await expect.poll(readValue).toBe(before);
        await expect.poll(() => selectedText(page)).toBe('beta gamma');

        await page.keyboard.press('ControlOrMeta+Shift+z');
        await expect.poll(readValue).toBe(after);

        await page.keyboard.press('ControlOrMeta+z');
        await pressKey(page, key);
        await root.getByRole('button', { name: 'Code block', exact: true }).click();
        await expect(content.locator('pre')).toHaveCount(0);
        expect((await shownLines(content)).map((text) => text.trim())).toEqual(lines.map((text) => text.trim()));
      });
    }

    for (const { edit, key, code, typed } of EMPTIED_CODE_EDITS) {
      test(`${format}: ${edit} over a whole code block and the paragraph below leaves no extra line`, async ({
        page,
      }) => {
        const root = await openStory(page, DEFAULT_ID, { args: { valueFormat: format } });
        const content = root.locator('.et-rte-content');
        const value = root.locator('pre').last();
        const readValue = () => value.evaluate((element) => element.textContent);
        const valueOf = (text: string) => CODE_VALUE[format](text) + GAMMA_BELOW[format];

        await copyText(page, 'pasted');
        await write(page, content, '<pre><code>alpha</code></pre><p>beta</p><p>gamma</p>');

        const before = (await readValue()) ?? '';

        await selectWithMouse(page, content, { from: 'alpha', to: 'beta' });
        await pressKey(page, key);
        await expect.poll(readValue).toBe(valueOf(code[format]));

        await page.keyboard.press('ControlOrMeta+z');
        await expect.poll(readValue).toBe(before);
        await expect.poll(() => selectedText(page)).toBe('alpha beta');

        await page.keyboard.press('ControlOrMeta+Shift+z');
        await expect.poll(readValue).toBe(valueOf(code[format]));
        await page.keyboard.type('y');
        // Firefox keeps the newline after the typed letter, Chromium and WebKit drop it.
        await expect
          .poll(async () => (await readValue())?.replace('\n</code>', '</code>'))
          .toBe(valueOf(typed[format]));
      });
    }

    test(`${format}: a letter over a selection from an indented line of code keeps the indent and adds no line`, async ({
      page,
    }) => {
      const root = await openStory(page, DEFAULT_ID, { args: { valueFormat: format } });
      const content = root.locator('.et-rte-content');

      await write(page, content, '<pre><code>  alpha</code></pre><p>beta</p><p>gamma</p>');
      await selectWithMouse(page, content, { from: 'alpha', to: 'beta' });
      await pressKey(page, 'x');
      await page.keyboard.type('y');
      await expect.poll(() => shownLines(content)).toEqual(['  xy', 'gamma']);
      await expect(content.locator('br')).toHaveCount(0);
    });

    test(`${format}: a line break of the code above the selection stays`, async ({ page }) => {
      const root = await openStory(page, DEFAULT_ID, { args: { valueFormat: format } });
      const content = root.locator('.et-rte-content');

      await write(page, content, '<pre><code>one<br>two alpha</code></pre><p>beta</p><p>gamma</p>');
      await selectWithMouse(page, content, { from: 'alpha', to: 'beta' });
      await pressKey(page, 'x');
      await expect.poll(() => shownLines(content)).toEqual(['one', 'two x', 'gamma']);
    });

    // Firefox keeps the newline after the typed letter, Chromium and WebKit drop it. The shown lines cover Markdown.
    const comparable = (text: string | null) => (format === 'html' ? text?.replace('\n</code>', '</code>') : '');

    for (const { name, html } of LINE_ABOVE_BLOCKS) {
      for (const { edit, key, shown, typed } of LINE_ABOVE_EDITS) {
        test(`${format}: ${edit} over the second line of ${name} and the paragraph below keeps the line above`, async ({
          page,
        }) => {
          const root = await openStory(page, DEFAULT_ID, { args: { valueFormat: format } });
          const content = root.locator('.et-rte-content');
          const value = root.locator('pre').last();
          const readValue = () => value.evaluate((element) => element.textContent);

          await copyText(page, 'pasted');
          await write(page, content, `${html}<p>beta</p>`);

          const end = await edgeOf(content, { word: 'one', edge: 'right' });

          await page.mouse.click(end.x, end.y);
          await pressKey(page, 'End');
          await pressKey(page, 'Shift+Enter');
          await page.keyboard.type('alpha');
          await settle(page, HISTORY_STEP_MS);

          const before = (await readValue()) ?? '';
          // Markdown stores a line break in a heading and a list item as a space.
          const isBreakStored = !before.includes('one alpha');
          const lineBreak = /one(<br>|\n)alpha/.exec(before)?.[1] ?? '';
          const typedHtml =
            {
              Enter: before.replace('alpha', lineBreak).replace('beta', 'y'),
              'Shift+Enter': before
                .replace('alpha', `${name === 'a code block' ? '\n' : lineBreak}y`)
                .replace('<p>beta</p>', ''),
            }[edit] ?? before.replace('alpha', typed.at(-1) ?? '').replace('<p>beta</p>', '');

          await selectWithMouse(page, content, { from: 'alpha', to: 'beta' });
          await pressKey(page, key);
          expect(await shownLines(content)).toEqual(shown);

          const after = await readValue();

          await page.keyboard.press('ControlOrMeta+z');
          await expect.poll(readValue).toBe(before);
          await expect.poll(() => selectedText(page)).toBe('alpha beta');

          await page.keyboard.press('ControlOrMeta+Shift+z');
          await expect.poll(readValue).toBe(after);

          await page.keyboard.press('ControlOrMeta+z');
          await expect.poll(readValue).toBe(before);
          await pressKey(page, key);
          await page.keyboard.type('y');
          await settle(page, HISTORY_STEP_MS);
          await expect
            .poll(async () => (await shownLines(content)).map((text) => text.trim()))
            .toEqual(isBreakStored || key.endsWith('Enter') ? typed : [typed.join(' ')]);
          expect(comparable(await readValue())).toBe(comparable(typedHtml));
        });
      }
    }
  }
});
