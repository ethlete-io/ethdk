import { expect, Locator, Page, test } from '@playwright/test';
import { openStory } from '../support';

const DEFAULT_ID = 'components-forms-rich-text-editor--default';

type Step = { type: string } | { press: string } | { tool: string };

const BOLD: Step = { press: 'ControlOrMeta+b' };
const ITALIC: Step = { press: 'ControlOrMeta+i' };
const ENTER: Step = { press: 'Enter' };
const UNDO: Step = { press: 'ControlOrMeta+z' };
const REDO: Step = { press: 'ControlOrMeta+Shift+z' };
const BULLETS: Step = { tool: 'Bulleted list' };
const type = (text: string): Step => ({ type: text });

const CASES: { name: string; steps: Step[]; markdown: string; html: string }[] = [
  {
    name: 'bold switched off on a new line keeps the space and the plain text',
    steps: [type('line'), ENTER, BOLD, type('one'), BOLD, type(' two')],
    markdown: 'line\n\n**one** two',
    html: '<p>line</p><p><strong>one</strong> two</p>',
  },
  {
    name: 'bold switched off in a new list item keeps the space and the plain text',
    steps: [BULLETS, BOLD, type('one'), BOLD, type(' two')],
    markdown: '- **one** two',
    html: '<ul><li><strong>one</strong> two</li></ul>',
  },
  {
    name: 'a list after a switched-off italic word keeps its first letter',
    steps: [ITALIC, type('word'), ITALIC, ENTER, BULLETS, type('bul')],
    markdown: '*word*\n\n- bul',
    html: '<p><em>word</em></p><ul><li>bul</li></ul>',
  },
  {
    name: 'a list on an empty line takes the typed text',
    steps: [type('one'), ENTER, BULLETS, type('item')],
    markdown: 'one\n\n- item',
    html: '<p>one</p><ul><li>item</li></ul>',
  },
  {
    name: 'bold in a list on an empty line stays in the list',
    steps: [type('one'), ENTER, BULLETS, BOLD, type('item'), BOLD, type(' x')],
    markdown: 'one\n\n- **item** x',
    html: '<p>one</p><ul><li><strong>item</strong> x</li></ul>',
  },
  {
    name: 'a nested list takes the typed text',
    steps: [type('one'), ENTER, BULLETS, type('a'), ENTER, { press: 'Tab' }, type('b')],
    markdown: 'one\n\n- a\n  - b',
    html: '<p>one</p><ul><li>a<ul><li>b</li></ul></li></ul>',
  },
  {
    name: 'a list switched off again keeps its own line',
    steps: [type('one'), ENTER, BULLETS, BULLETS, type('item')],
    markdown: 'one\n\nitem',
    html: '<p>one</p><p>item</p>',
  },
  {
    name: 'a list made from a line with text keeps the text and the caret',
    steps: [type('one'), ENTER, type('two'), BULLETS, type('x')],
    markdown: 'one\n\n- twox',
    html: '<p>one</p><ul><li>twox</li></ul>',
  },
  {
    name: 'undo and redo bring the list back with the caret at its end',
    steps: [type('one'), ENTER, BULLETS, type('item'), UNDO, REDO, type('x')],
    markdown: 'one\n\n- itemx',
    html: '<p>one</p><ul><li>itemx</li></ul>',
  },
  {
    name: 'plain text typed before a line break at the end of bold text keeps the line break',
    steps: [
      type('rest'),
      { press: 'Home' },
      BOLD,
      type('x'),
      { press: 'Shift+Enter' },
      { press: 'ArrowLeft' },
      BOLD,
      type('Y'),
    ],
    markdown: '**x**Y  \nrest',
    html: '<p><strong>x</strong>Y<br>rest</p>',
  },
];

const run = async (page: Page, root: Locator, step: Step) => {
  if ('type' in step) return page.keyboard.type(step.type);
  if ('press' in step) return page.keyboard.press(step.press);

  return root.getByRole('button', { name: step.tool, exact: true }).click();
};

const readValue = async (root: Locator) =>
  ((await root.locator('pre.whitespace-pre-wrap').textContent()) ?? '').trim().replace(/&nbsp;|\u00a0/g, ' ');

for (const format of ['markdown', 'html'] as const) {
  test.describe(`rich-text-editor / empty line, ${format} value`, () => {
    test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard');

    for (const { name, steps, ...expected } of CASES) {
      test(name, async ({ page }) => {
        const root = await openStory(page, DEFAULT_ID, { args: { valueFormat: format } });

        await root.locator('.et-rte-content').click();
        for (const step of steps) await run(page, root, step);

        await expect.poll(() => readValue(root)).toBe(expected[format]);
      });
    }
  });
}
