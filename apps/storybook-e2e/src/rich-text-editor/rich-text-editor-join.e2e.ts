import { expect, Locator, Page, test } from '@playwright/test';
import { openStory, pressKey, settle } from '../support';

const EDITOR_ID = 'components-forms-rich-text-editor--default';
const EDITOR_HTML_ID = 'components-forms-rich-text-editor--html-value';

const RICH =
  'Four <strong>red</strong> <a href="https://example.com/a">link</a> <img src="https://example.com/a.png" alt="pic"> end';
const JOINED = `Three${RICH}`;

type Caret = { from: [selector: string, offset: number]; to?: [selector: string, offset: number] };

const write = async (page: Page, content: Locator, options: { html: string } & Caret) => {
  await page.route('https://example.com/**', (route) => route.fulfill({ status: 204 }));
  await content.evaluate((root, { html, from, to }) => {
    root.focus();
    root.innerHTML = html;
    root.dispatchEvent(new InputEvent('input', { bubbles: true }));

    const point = ([selector, offset]: [string, number]): [Node, number] => {
      let node: Node = root.querySelector(selector) as Element;

      while (node.firstChild) node = node.firstChild;

      return [node, offset];
    };
    const [start, end] = [point(from), point(to ?? from)];

    getSelection()?.setBaseAndExtent(start[0], start[1], end[0], end[1]);
  }, options);
  await settle(page, 50);
};

const plain = (content: Locator) =>
  content.evaluate((root) => root.innerHTML.replace(/ (?:rel|target|class|draggable|width|height)="[^"]*"/g, ''));

const JOINS: { name: string; html: string; first: string; second: string; joined: string }[] = [
  {
    name: 'a paragraph to a heading',
    html: `<h2>Three</h2><p>${RICH}</p>`,
    first: 'h2',
    second: 'p',
    joined: `<h2>${JOINED}</h2>`,
  },
  {
    name: 'a heading to a paragraph',
    html: `<p>Three</p><h2>${RICH}</h2>`,
    first: 'p',
    second: 'h2',
    joined: `<p>${JOINED}</p>`,
  },
  {
    name: 'a paragraph to a quote',
    html: `<blockquote><p>Three</p></blockquote><p>${RICH}</p>`,
    first: 'blockquote p',
    second: 'blockquote + p',
    joined: `<blockquote><p>${JOINED}</p></blockquote>`,
  },
  {
    name: 'a quote to a paragraph',
    html: `<p>Three</p><blockquote><p>${RICH}</p><p>Five</p></blockquote>`,
    first: 'p',
    second: 'blockquote p',
    joined: `<p>${JOINED}</p><blockquote><p>Five</p></blockquote>`,
  },
  {
    name: 'a paragraph to a list item',
    html: `<ul><li>Three</li></ul><p>${RICH}</p>`,
    first: 'li',
    second: 'p',
    joined: `<ul><li>${JOINED}</li></ul>`,
  },
  {
    name: 'a list item to a paragraph',
    html: `<p>Three</p><ul><li>${RICH}</li><li>Five</li></ul>`,
    first: 'p',
    second: 'li',
    joined: `<p>${JOINED}</p><ul><li>Five</li></ul>`,
  },
  {
    name: 'a list item with a nested list to a list item',
    html: `<ul><li>Three</li><li>${RICH}<ul><li>Five</li></ul></li></ul>`,
    first: 'li',
    second: 'li + li',
    joined: `<ul><li>${JOINED}<ul><li>Five</li></ul></li></ul>`,
  },
];

const FORMATS = [
  { format: 'Markdown', id: EDITOR_ID },
  { format: 'HTML', id: EDITOR_HTML_ID },
];

test.describe('rich-text-editor / joining blocks', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard');

  for (const { format, id } of FORMATS) {
    for (const { name, html, first, second, joined } of JOINS) {
      const edits = [
        { edit: 'Backspace', key: 'Backspace', caret: { from: [second, 0] } as Caret, result: joined, typed: 'Threex' },
        { edit: 'Delete', key: 'Delete', caret: { from: [first, 5] } as Caret, result: joined, typed: 'Threex' },
        {
          edit: 'deleting a selection',
          key: 'Backspace',
          caret: { from: [first, 2], to: [second, 2] } as Caret,
          result: joined.replace('ThreeFo', 'Th'),
          typed: 'Thx',
        },
        {
          edit: 'typing over a selection',
          key: 'y',
          caret: { from: [first, 2], to: [second, 2] } as Caret,
          result: joined.replace('ThreeFo', 'Thy'),
          typed: 'Thyx',
        },
      ];

      test(`${format}: every way to join ${name} keeps the text and one undo brings both back`, async ({ page }) => {
        const root = await openStory(page, id);
        const content = root.locator('.et-rte-content');
        const value = root.locator('pre').last();

        for (const { edit, key, caret, result, typed } of edits) {
          await test.step(edit, async () => {
            await write(page, content, { html, ...caret });

            const before = (await value.textContent()) ?? '';

            await pressKey(page, key);
            expect(await plain(content)).toBe(result);
            await expect(value).not.toHaveText(before);

            await page.keyboard.press('ControlOrMeta+z');
            await expect(value).toHaveText(before);

            await write(page, content, { html, ...caret });
            await pressKey(page, key);
            await page.keyboard.type('x');
            await expect(content).toContainText(typed);
          });
        }
      });
    }
  }

  test('Enter over a selection splits it and keeps the text and marks of both blocks', async ({ page }) => {
    const root = await openStory(page, EDITOR_ID);
    const content = root.locator('.et-rte-content');

    await write(page, content, { html: `<h2>Three</h2><p>${RICH}</p>`, from: ['h2', 2], to: ['p', 2] });
    await pressKey(page, 'Enter');

    expect(await plain(content)).toBe(`<h2>Th</h2><p>${RICH.replace('Fo', '')}</p>`);
  });

  test('cutting a selection across blocks keeps the rest and fills the clipboard', async ({ page }) => {
    const root = await openStory(page, EDITOR_ID);
    const content = root.locator('.et-rte-content');

    await write(page, content, { html: `<h2>Three</h2><p>${RICH}</p>`, from: ['h2', 2], to: ['p', 2] });
    await page.keyboard.press('ControlOrMeta+x');
    expect(await plain(content)).toBe(`<h2>${JOINED.replace('reeFo', '')}</h2>`);

    await page.keyboard.press('End');
    await page.keyboard.press('ControlOrMeta+v');
    await expect(content).toContainText('ree');
  });

  test('pasting plain text over a selection across blocks keeps the rest', async ({ page }) => {
    const root = await openStory(page, EDITOR_ID);
    const content = root.locator('.et-rte-content');
    const value = root.locator('pre').last();

    await page.evaluate(() => {
      const source = document.body.appendChild(document.createElement('textarea'));

      source.value = 'pasted';
      source.select();
    });
    await page.keyboard.press('ControlOrMeta+c');

    await write(page, content, { html: `<h2>Three</h2><p>${RICH}</p>`, from: ['h2', 2], to: ['p', 2] });

    // Edits within 500 ms share one undo step, and the content was written by an edit.
    await settle(page, 600);

    const before = (await value.textContent()) ?? '';

    await page.keyboard.press('ControlOrMeta+v');
    await expect(content.locator('h2')).toHaveText('Thpastedur red link  end');
    await expect(content.locator('p')).toHaveCount(0);

    await page.keyboard.press('ControlOrMeta+z');
    await expect(value).toHaveText(before);
  });

  test('Delete at the end of a code block keeps a line break inside bold text', async ({ page }) => {
    const root = await openStory(page, EDITOR_HTML_ID);
    const content = root.locator('.et-rte-content');

    await write(page, content, {
      html: '<pre><code>a</code></pre><p><strong>b<br>c</strong></p>',
      from: ['code', 1],
    });
    await pressKey(page, 'Delete');

    expect(await plain(content)).toBe('<pre><code>ab\nc</code></pre>');
  });

  test('joining a coloured block keeps its colour', async ({ page }) => {
    const root = await openStory(page, EDITOR_HTML_ID);
    const content = root.locator('.et-rte-content');
    const color = 'rgb(194, 65, 12)';

    await write(page, content, {
      html: `<h2>Three</h2><p style="color: ${color}">Four <strong>red</strong></p>`,
      from: ['p', 0],
    });
    await pressKey(page, 'Backspace');

    await expect(content.locator('h2 span')).toHaveCSS('color', color);
    await expect(root.locator('pre').last()).toContainText(`<span style="color: ${color};">Four <strong>red</strong>`);
  });
});
