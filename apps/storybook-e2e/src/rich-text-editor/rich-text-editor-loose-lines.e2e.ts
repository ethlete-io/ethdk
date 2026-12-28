import { expect, Locator, Page, test } from '@playwright/test';
import { openStory, settle } from '../support';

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

const storeValue = (page: Page, value: string) =>
  page.evaluate(
    (args) => {
      const { __STORYBOOK_ADDONS_CHANNEL__: channel } = window as unknown as {
        __STORYBOOK_ADDONS_CHANNEL__: { emit: (event: string, payload: unknown) => void };
      };

      channel.emit('updateStoryArgs', args);
    },
    { storyId: DEFAULT_ID, updatedArgs: { value } },
  );

const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key);
};

const apply = async (page: Page, root: Locator, name: string) => {
  if (!name.startsWith('Heading')) return root.getByRole('button', { name, exact: true }).click();

  await root.getByRole('button', { name: /^Text style/ }).click();
  await page.getByRole('menuitemradio', { name, exact: true }).click();
};

const lineRect = (root: Locator, text: string) =>
  root.locator('.et-rte-content').evaluate((element, text) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);

    while (walker.nextNode()) {
      if (walker.currentNode.textContent?.trim() !== text) continue;

      const range = document.createRange();

      range.selectNodeContents(walker.currentNode);

      const { x, y, width, height } = range.getBoundingClientRect();

      return { x, y: y + height / 2, width };
    }

    throw new Error(`No line "${text}"`);
  }, text);

const clickLine = async (page: Page, root: Locator, text: string, options?: { clickCount: number }) => {
  const { x, y, width } = await lineRect(root, text);

  await page.mouse.click(x + width / 2, y, options);
};

const PREFIXES = [
  ['-', 'Bulleted list'],
  ['1.', 'Numbered list'],
  ['##', 'Heading 2'],
  ['>', 'Block quote'],
  ['```', 'Code block'],
] as const;

const LINE_SELECTIONS: { name: string; select: (page: Page, root: Locator) => Promise<void> }[] = [
  { name: 'a triple click', select: (page, root) => clickLine(page, root, 'one', { clickCount: 3 }) },
  {
    name: 'Shift+Down',
    select: async (page, root) => {
      await clickLine(page, root, 'one');
      await press(page, 'Home', 'Shift+ArrowDown');
    },
  },
  {
    name: 'a drag to the start of the next line',
    select: async (page, root) => {
      const one = await lineRect(root, 'one');
      const two = await lineRect(root, 'two');

      await page.mouse.move(one.x + 1, one.y);
      await page.mouse.down();
      await page.mouse.move(two.x + 1, two.y, { steps: 5 });
      await page.mouse.up();
    },
  },
];

const ORDERS = [
  ['one', 'two', 'three'],
  ['one', 'three', 'two'],
  ['two', 'one', 'three'],
  ['two', 'three', 'one'],
  ['three', 'one', 'two'],
  ['three', 'two', 'one'],
];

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

    const valueOf = (block: Command['block'], taken: string[]) => {
      const parts: string[] = [];
      let rest: string[] = [];

      for (const line of ['one', 'two', 'three']) {
        if (!taken.includes(line)) {
          rest.push(line);
          continue;
        }

        parts.push(...text(rest), block[format]([line]));
        rest = [];
      }

      return join([...parts, ...text(rest)]);
    };

    for (const { name, block } of COMMANDS.filter(({ name }) => name !== 'Numbered list')) {
      for (const order of ORDERS) {
        test(`${name} on ${order.join(', then on ')}`, async ({ page }) => {
          const root = await openEditor(page);

          await writeLines(page, ['one', 'two', 'three']);

          for (const count of [1, 2]) {
            await clickLine(page, root, order[count - 1] ?? '');
            await apply(page, root, name);
            await expectValue(root, valueOf(block, order.slice(0, count)));
          }
        });
      }

      test(`${name} on a line after undo and redo`, async ({ page }) => {
        const root = await openEditor(page);

        await writeLines(page, ['one', 'two', 'three']);
        await clickLine(page, root, 'one');
        await apply(page, root, name);
        await expectValue(root, valueOf(block, ['one']));
        await press(page, UNDO);
        await expectValue(root, valueOf(block, []));
        await clickLine(page, root, 'two');
        await apply(page, root, name);
        await expectValue(root, valueOf(block, ['two']));
        await press(page, UNDO, REDO);
        await expectValue(root, valueOf(block, ['two']));
        await press(page, UNDO, UNDO, REDO);
        await expectValue(root, valueOf(block, []));
        await clickLine(page, root, 'one');
        await apply(page, root, name);
        await press(page, UNDO, REDO);
        await expectValue(root, valueOf(block, ['one']));
        await clickLine(page, root, 'three');
        await apply(page, root, name);
        await expectValue(root, valueOf(block, ['one', 'three']));
      });

      for (const { name: how, select } of LINE_SELECTIONS) {
        test(`${name} on a line selected by ${how}`, async ({ page }) => {
          const root = await openEditor(page);

          await writeLines(page, ['one', 'two', 'three']);
          await select(page, root);
          await apply(page, root, name);
          await expectValue(root, valueOf(block, ['one']));
        });
      }
    }

    for (const { name: how, select } of LINE_SELECTIONS) {
      test(`a paragraph selected by ${how}`, async ({ page }) => {
        const root = await openEditor(page);

        await page.keyboard.type('one');
        await press(page, 'Enter');
        await page.keyboard.type('two');
        await select(page, root);
        await apply(page, root, 'Heading 2');
        await expectValue(root, format === 'html' ? '<h2>one</h2><p>two</p>' : '## one\n\ntwo');
      });

      test(`a line above a list selected by ${how}`, async ({ page }) => {
        const root = await openEditor(page);

        await writeLines(page, ['one', 'two']);
        await apply(page, root, 'Bulleted list');
        await select(page, root);
        await apply(page, root, 'Block quote');
        await expectValue(
          root,
          format === 'html' ? '<blockquote>one</blockquote><ul><li>two</li></ul>' : '> one\n\n- two',
        );
      });
    }

    test('Enter in a line below a taken one', async ({ page }) => {
      const root = await openEditor(page);

      await writeLines(page, ['one', 'two', 'three']);
      await clickLine(page, root, 'one');
      await apply(page, root, 'Heading 2');
      await clickLine(page, root, 'three');
      await press(page, 'End', 'Enter');
      await page.keyboard.type('four');
      await expectValue(
        root,
        join([COMMANDS[2]?.block[format](['one']) ?? '', ...text(['two', 'three']), ...text(['four'])]),
      );
    });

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

    for (const [prefix, name] of PREFIXES) {
      test(`"${prefix} " at the start of the first line`, async ({ page }) => {
        const root = await openEditor(page);

        await writeLines(page, ['one', 'two', 'three']);
        await press(page, 'ArrowUp', 'ArrowUp', 'Home');
        await page.keyboard.type(`${prefix} `);

        const block = COMMANDS.find((command) => command.name === name)?.block[format](['one']) ?? '';

        await expectValue(root, join([block, ...text(['two', 'three'])]));
      });
    }

    for (const [prefix, name] of PREFIXES) {
      const block = COMMANDS.find((command) => command.name === name)?.block[format];

      test(`"${prefix} " at the start of the second line`, async ({ page }) => {
        const root = await openEditor(page);

        await writeLines(page, ['one', 'two', 'three']);
        await press(page, 'ArrowUp', 'Home');
        await page.keyboard.type(prefix);
        await settle(page, 600);

        const before = (await root.locator('pre.whitespace-pre-wrap').textContent())?.trim() ?? '';

        await page.keyboard.type(' ');
        await expectValue(root, join([...text(['one']), block?.(['two']) ?? '', ...text(['three'])]));
        await press(page, UNDO);
        await expectValue(root, before);
      });

      test(`"${prefix} " in a new last line`, async ({ page }) => {
        const root = await openEditor(page);

        await writeLines(page, ['one', `${prefix} x`]);
        await expectValue(root, join([...text(['one']), block?.(['x']) ?? '']));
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

  const openTyped = async (page: Page) => {
    const root = await openStory(page, DEFAULT_ID, { args: { valueFormat: format } });

    await root.locator('.et-rte-content').click();
    await page.keyboard.type('zero');
    await press(page, 'Enter');
    await writeLines(page, ['one', 'two', 'three']);

    return root;
  };

  const openStored = async (page: Page, value: string, line = 'three') => {
    const root = await openStory(page, DEFAULT_ID, { args: { valueFormat: format } });

    await storeValue(page, value);
    await expectValue(root, value);
    await clickLine(page, root, line);
    await press(page, 'End');

    return root;
  };

  const lines = text(['one', 'two', 'three']);
  const PARAGRAPHS = [
    { how: 'typed', first: ['zero'], above: text(['zero']), open: openTyped },
    { how: 'stored', first: [], above: [], open: (page: Page) => openStored(page, join(lines)) },
  ];

  test.describe(`rich-text-editor / a block made from lines of a paragraph, ${format} value`, () => {
    test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard');

    for (const { how, above, open } of PARAGRAPHS) {
      for (const { name, block } of COMMANDS) {
        for (const { name: where, keys, before, taken, after } of SELECTIONS) {
          test(`${name} on ${where} of a ${how} paragraph`, async ({ page }) => {
            const root = await open(page);

            await press(page, ...keys);
            await apply(page, root, name);

            const value = join([...above, ...text(before), block[format](taken), ...text(after)]);

            await expectValue(root, value);
            await press(page, UNDO);
            await expectValue(root, join([...above, ...lines]));
            await press(page, REDO);
            await expectValue(root, value);
          });
        }

        test(`${name} on a line of a ${how} paragraph keeps the caret in it, also after undo`, async ({ page }) => {
          const root = await open(page);

          await press(page, 'ArrowUp', 'End');
          await apply(page, root, name);
          await press(page, 'End');
          await page.keyboard.type('x');
          await expectValue(root, join([...above, ...text(['one']), block[format](['twox']), ...text(['three'])]));
          await press(page, UNDO, UNDO);
          await expectValue(root, join([...above, ...lines]));
          await page.keyboard.type('y');
          await expectValue(root, join([...above, ...text(['one', 'twoy', 'three'])]));
        });
      }

      for (const [prefix, name] of PREFIXES) {
        test(`"${prefix} " at the start of a ${how} paragraph`, async ({ page }) => {
          const root = await open(page);

          await press(page, 'ArrowUp', 'ArrowUp', 'Home');
          await page.keyboard.type(`${prefix} `);

          const block = COMMANDS.find((command) => command.name === name)?.block[format](['one']) ?? '';

          await expectValue(root, join([...above, block, ...text(['two', 'three'])]));
        });
      }

      test(`two lines of a ${how} paragraph stay selected`, async ({ page }) => {
        const root = await open(page);

        await press(page, 'End', 'Shift+ArrowUp', 'Shift+Home');
        await apply(page, root, 'Bulleted list');
        await expect
          .poll(() => page.evaluate(() => document.getSelection()?.toString().split(/\s+/).filter(Boolean)))
          .toEqual(['two', 'three']);
      });
    }

    const MARKED = {
      'a mark': { html: ['<strong>', '</strong>'], markdown: ['**', '**'] },
      'a link': { html: ['<a href="https://example.com">', '</a>'], markdown: ['[', '](https://example.com)'] },
    };

    for (const [name, { [format]: edges }] of Object.entries(MARKED)) {
      test(`${name} across the lines stays on each of them`, async ({ page }) => {
        const wrap = (content: string) => edges.join(content);
        // The editor reads a Markdown mark within one line only.
        const stored = join(
          format === 'html' ? text([wrap('one<br>two<br>three')]) : text(['one', 'two', 'three'].map(wrap)),
        );
        const root = await openStored(page, stored, 'two');

        await apply(page, root, 'Bulleted list');
        await expectValue(
          root,
          join([...text([wrap('one')]), COMMANDS[0]?.block[format]([wrap('two')]) ?? '', ...text([wrap('three')])]),
        );
      });
    }

    const selectedText = (page: Page) =>
      page.evaluate(() => document.getSelection()?.toString().split(/\s+/).filter(Boolean));

    for (const { name, block } of COMMANDS) {
      test(`${name} on lines of two paragraphs`, async ({ page }) => {
        const stored = join([...text(['one', 'two']), ...text(['three', 'four'])]);
        const value = join([...text(['one']), block[format](['two', 'three']), ...text(['four'])]);
        const root = await openStored(page, stored, 'four');
        const two = await lineRect(root, 'two');
        const three = await lineRect(root, 'three');

        await page.mouse.move(two.x + two.width / 2, two.y);
        await page.mouse.down();
        await page.mouse.move(three.x + three.width / 2, three.y, { steps: 5 });
        await page.mouse.up();
        await expect.poll(async () => (await selectedText(page))?.length).toBe(2);
        await apply(page, root, name);
        await expectValue(root, value);
        await expect(root.locator('.et-rte-content :is(li, h2)')).toHaveCount(/list|Heading/.test(name) ? 2 : 0);
        await press(page, UNDO);
        await expectValue(root, stored);
        await press(page, REDO);
        await expectValue(root, value);

        const reloaded = await openStored(page, value, 'four');

        await page.keyboard.type('x');
        await expectValue(reloaded, value.replace('four', 'fourx'));
      });

      for (const { how, first, above, open } of PARAGRAPHS) {
        test(`${name} with the caret inside a line of a ${how} paragraph`, async ({ page }) => {
          const root = await open(page);

          await press(page, 'ArrowUp', 'Home', 'ArrowRight');
          await apply(page, root, name);
          await page.keyboard.type('x');
          await expectValue(root, join([...above, ...text(['one']), block[format](['txwo']), ...text(['three'])]));
        });

        test(`${name} on a ${how} paragraph after select all`, async ({ page }) => {
          const root = await open(page);
          const all = [...first, 'one', 'two', 'three'];

          await press(page, 'ControlOrMeta+a');
          await apply(page, root, name);
          await expectValue(root, block[format](all));
          await expect.poll(() => selectedText(page)).toEqual(all);
        });
      }
    }

    const marked = format === 'html' ? 'alpha <strong>beta</strong> gamma' : 'alpha **beta** gamma';
    const twoLines = ['alpha beta', 'gamma delta'];
    const repeat = (key: string, count: number) => Array.from({ length: count }, () => key);

    const typeLines = async (page: Page, typed: string[]) => {
      const root = await openStory(page, DEFAULT_ID, { args: { valueFormat: format } });

      await root.locator('.et-rte-content').click();
      await writeLines(page, typed);

      return root;
    };

    const PARTS: { how: string; open: (page: Page) => Promise<Locator>; selected: string; rest: string }[] = [
      {
        how: 'a word by a double click',
        open: async (page) => {
          const root = await typeLines(page, ['alpha beta gamma']);

          await clickLine(page, root, 'alpha beta gamma', { clickCount: 2 });

          return root;
        },
        selected: 'beta',
        rest: 'alpha x gamma',
      },
      {
        how: 'a word backwards',
        open: async (page) => {
          const root = await typeLines(page, ['alpha beta gamma']);

          await press(page, ...repeat('ArrowLeft', 6), ...repeat('Shift+ArrowLeft', 4));

          return root;
        },
        selected: 'beta',
        rest: 'alpha x gamma',
      },
      {
        how: 'parts of two typed lines',
        open: async (page) => {
          const root = await typeLines(page, twoLines);

          await press(page, 'ArrowUp', 'Home', ...repeat('ArrowRight', 7), ...repeat('Shift+ArrowRight', 7));

          return root;
        },
        selected: 'eta gam',
        rest: 'alpha bxma delta',
      },
      {
        how: 'parts of two stored paragraphs backwards',
        open: async (page) => {
          const root = await openStored(page, join(twoLines.flatMap((line) => text([line]))), 'gamma delta');

          await press(page, 'Home', ...repeat('ArrowRight', 3), ...repeat('Shift+ArrowLeft', 7));

          return root;
        },
        selected: 'eta gam',
        rest: 'alpha bxma delta',
      },
      {
        how: 'text around a mark',
        open: async (page) => {
          const root = await openStored(page, join(text([marked])), 'gamma');

          await press(page, 'Home', ...repeat('ArrowRight', 2), ...repeat('Shift+ArrowRight', 11));

          return root;
        },
        selected: 'pha beta ga',
        rest: 'alxmma',
      },
      {
        how: 'text from inside a mark',
        open: async (page) => {
          const root = await openStored(page, join(text([marked])), 'gamma');

          await press(page, 'Home', ...repeat('ArrowRight', 8), ...repeat('Shift+ArrowRight', 5));

          return root;
        },
        selected: 'ta ga',
        rest: 'alpha bexmma',
      },
      {
        how: 'all',
        open: async (page) => {
          const root = await typeLines(page, twoLines);

          await press(page, 'ControlOrMeta+a');

          return root;
        },
        selected: 'alpha beta gamma delta',
        rest: 'x',
      },
    ];

    for (const { name } of COMMANDS) {
      for (const { how, open, selected, rest } of PARTS) {
        test(`${name} keeps the selection of ${how}`, async ({ page }) => {
          const root = await open(page);
          const words = selected.split(' ');

          await expect.poll(() => selectedText(page)).toEqual(words);
          await apply(page, root, name);
          await expect(root.locator('.et-rte-content :is(ul, ol, h2, blockquote, pre)').first()).toBeVisible();
          await expect.poll(() => selectedText(page)).toEqual(words);
          await page.keyboard.type('x');
          await expect(root.locator('.et-rte-content')).toHaveText(rest);
        });
      }
    }

    for (const name of ['Block quote', 'Code block']) {
      test(`a refused ${name.toLowerCase()} changes nothing`, async ({ page }) => {
        const stored = join([...lines, COMMANDS[0]?.block[format](['item']) ?? '']);
        const root = await openStored(page, stored, 'two');

        await press(page, 'Shift+ArrowDown', 'Shift+ArrowDown', 'Shift+End');
        await expect.poll(() => page.evaluate(() => document.getSelection()?.toString())).toContain('item');
        await apply(page, root, name);
        await page.keyboard.press('ArrowRight');
        await page.keyboard.type('x');
        await expectValue(root, stored.replace('item', 'itemx'));
      });
    }
  });

  test(`a paragraph keeps its alignment and its blank line, ${format} value`, async ({ page, isMobile }) => {
    test.skip(isMobile || format === 'markdown', 'pointer-only: keyboard, and a style needs an HTML value');

    const root = await openStored(page, '<p style="text-align: center;">one<br>two<br><br>three</p>', 'two');

    await apply(page, root, 'Heading 2');
    await expectValue(
      root,
      '<p style="text-align: center;">one</p><h2 style="text-align: center;">two</h2><p style="text-align: center;"><br>three</p>',
    );
  });
}
