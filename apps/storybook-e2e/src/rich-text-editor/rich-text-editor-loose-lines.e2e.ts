import { expect, Locator, Page, test } from '@playwright/test';
import { openStory } from '../support';

const DEFAULT_ID = 'components-forms-rich-text-editor--default';
const UNDO = 'ControlOrMeta+z';
const REDO = 'ControlOrMeta+Shift+z';

type Format = 'html' | 'markdown';
type Command = { name: string; block: Record<Format, (lines: string[]) => string> };

const list = (tag: string, marker: (index: number) => string): Command['block'] => ({
  html: (lines) => `<${tag}>${lines.map((line) => `<li>${line}</li>`).join('')}</${tag}>`,
  markdown: (lines) => lines.map((line, index) => `${marker(index)} ${line}`).join('\n'),
});

const COMMANDS: Command[] = [
  { name: 'Bulleted list', block: list('ul', () => '-') },
  { name: 'Numbered list', block: list('ol', (index) => `${index + 1}.`) },
  {
    name: 'Heading 2',
    block: {
      html: (lines) => lines.map((line) => `<h2>${line}</h2>`).join(''),
      markdown: (lines) => lines.map((line) => `## ${line}`).join('\n\n'),
    },
  },
  {
    name: 'Block quote',
    block: {
      html: (lines) => `<blockquote>${lines.join('<br>')}</blockquote>`,
      markdown: (lines) => lines.map((line) => `> ${line}`).join('  \n'),
    },
  },
  {
    name: 'Code block',
    block: {
      html: (lines) => `<pre><code>${lines.join('\n')}</code></pre>`,
      markdown: (lines) => `\`\`\`\n${lines.join('\n')}\n\`\`\``,
    },
  },
];

const SELECTIONS: { name: string; keys: string[]; before: string[]; taken: string[]; after: string[] }[] = [
  { name: 'the first line', keys: ['ArrowUp', 'ArrowUp'], before: [], taken: ['one'], after: ['two', 'three'] },
  { name: 'the middle line', keys: ['ArrowUp'], before: ['one'], taken: ['two'], after: ['three'] },
  { name: 'the last line', keys: [], before: ['one', 'two'], taken: ['three'], after: [] },
  {
    name: 'the first two lines',
    keys: ['ArrowUp', 'End', 'Shift+ArrowUp', 'Shift+Home'],
    before: [],
    taken: ['one', 'two'],
    after: ['three'],
  },
  {
    name: 'the last two lines',
    keys: ['End', 'Shift+ArrowUp', 'Shift+Home'],
    before: ['one'],
    taken: ['two', 'three'],
    after: [],
  },
];

const writeLines = async (page: Page, lines: string[]) => {
  for (const [index, line] of lines.entries()) {
    if (index > 0) await page.keyboard.press('Shift+Enter');
    if (line) await page.keyboard.type(line);
  }
};

const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key);
};

const apply = async (page: Page, root: Locator, name: string) => {
  if (!name.startsWith('Heading')) return root.getByRole('button', { name, exact: true }).click();

  await root.getByRole('button', { name: /^Text style/ }).click();
  await page.getByRole('menuitemradio', { name, exact: true }).click();
};

const expectValue = (root: Locator, value: string) =>
  expect.poll(async () => ((await root.locator('pre.whitespace-pre-wrap').textContent()) ?? '').trim()).toBe(value);

for (const format of ['html', 'markdown'] as const) {
  const text = (lines: string[]) => {
    if (lines.length === 0) return [];

    return [format === 'html' ? `<p>${lines.join('<br>')}</p>` : lines.join('  \n')];
  };
  const join = (parts: string[]) => parts.join(format === 'html' ? '' : '\n\n');

  test.describe(`rich-text-editor / a block made from lines with soft breaks, ${format} value`, () => {
    test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard');

    const openEditor = async (page: Page) => {
      const root = await openStory(page, DEFAULT_ID, { args: { valueFormat: format } });

      await root.locator('.et-rte-content').click();

      return root;
    };

    for (const { name, block } of COMMANDS) {
      for (const { name: where, keys, before, taken, after } of SELECTIONS) {
        test(`${name} on ${where}`, async ({ page }) => {
          const root = await openEditor(page);

          await writeLines(page, ['one', 'two', 'three']);
          await press(page, ...keys);
          await apply(page, root, name);

          const value = join([...text(before), block[format](taken), ...text(after)]);

          await expectValue(root, value);
          await press(page, UNDO);
          await expectValue(root, join(text(['one', 'two', 'three'])));
          await press(page, REDO);
          await expectValue(root, value);
        });
      }

      test(`${name} on a line keeps the caret in it`, async ({ page }) => {
        const root = await openEditor(page);

        await writeLines(page, ['one', 'two', 'three']);
        await press(page, 'ArrowUp', 'End');
        await apply(page, root, name);
        await press(page, 'End');
        await page.keyboard.type('x');
        await expectValue(root, join([...text(['one']), block[format](['twox']), ...text(['three'])]));
      });
    }

    test('a blank line below the line stays', async ({ page }) => {
      const root = await openEditor(page);

      await writeLines(page, ['one', 'two', '', 'three']);
      await press(page, 'ArrowUp', 'ArrowUp');
      await apply(page, root, 'Bulleted list');
      await expectValue(
        root,
        format === 'html' ? '<p>one</p><ul><li>two</li></ul><p><br>three</p>' : 'one\n\n- two\n\nthree',
      );
    });

    test('a blank line between two selected lines stays', async ({ page }) => {
      const root = await openEditor(page);

      await writeLines(page, ['one', '', 'two']);
      await press(page, 'ControlOrMeta+a');
      await apply(page, root, 'Block quote');
      await expectValue(root, format === 'html' ? '<blockquote>one<br><br>two</blockquote>' : '> one\n> \n> two');
    });

    test('a line with a mark', async ({ page }) => {
      const root = await openEditor(page);

      await writeLines(page, ['one', 'two ']);
      await press(page, 'ControlOrMeta+b');
      await page.keyboard.type('bold');
      await press(page, 'ControlOrMeta+b');
      await writeLines(page, ['', 'three']);
      await press(page, 'ArrowUp');
      await apply(page, root, 'Bulleted list');
      await expectValue(
        root,
        format === 'html'
          ? '<p>one</p><ul><li>two&nbsp;<strong>bold</strong></li></ul><p>three</p>'
          : 'one\n\n- two **bold**\n\nthree',
      );
    });

    for (const [prefix, name] of [
      ['-', 'Bulleted list'],
      ['1.', 'Numbered list'],
      ['##', 'Heading 2'],
      ['>', 'Block quote'],
      ['```', 'Code block'],
    ] as const) {
      test(`"${prefix} " at the start of the first line`, async ({ page }) => {
        const root = await openEditor(page);

        await writeLines(page, ['one', 'two', 'three']);
        await press(page, 'ArrowUp', 'ArrowUp', 'Home');
        await page.keyboard.type(`${prefix} `);

        const block = COMMANDS.find((command) => command.name === name)?.block[format](['one']) ?? '';

        await expectValue(root, join([block, ...text(['two', 'three'])]));
      });
    }

    test('lines inside one mark', async ({ page }) => {
      const root = await openEditor(page);

      await press(page, 'ControlOrMeta+b');
      await writeLines(page, ['one', 'two', 'three']);
      await press(page, 'ArrowUp', 'End');
      await apply(page, root, 'Bulleted list');
      await page.keyboard.type('x');
      await expectValue(
        root,
        format === 'html'
          ? '<p><strong>one</strong></p><ul><li><strong>twox</strong></li></ul><p><strong>three</strong></p>'
          : '**one**\n\n- **twox**\n\n**three**',
      );
    });
  });
}
