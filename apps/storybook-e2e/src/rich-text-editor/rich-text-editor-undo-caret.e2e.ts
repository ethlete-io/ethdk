import { expect, Locator, Page, test } from '@playwright/test';
import { openStory, settle } from '../support';

const DEFAULT_ID = 'components-forms-rich-text-editor--default';

type Step = { type: string } | { press: string } | { tool: string } | { wait: number };

const ENTER: Step = { press: 'Enter' };
const SOFT: Step = { press: 'Shift+Enter' };
const HOME: Step = { press: 'Home' };
const UP: Step = { press: 'ArrowUp' };
const SELECT_LINE: Step = { press: 'Shift+Home' };
const DELETE: Step = { press: 'Delete' };
const LEFT: Step = { press: 'ArrowLeft' };
const UNDO: Step = { press: 'ControlOrMeta+z' };
const REDO: Step = { press: 'ControlOrMeta+Shift+z' };
const BULLETS: Step = { tool: 'Bulleted list' };
const NEW_UNDO_STEP: Step = { wait: 600 };
const type = (text: string): Step => ({ type: text });

const CASES: { name: string; steps: Step[]; markdown?: string; html?: string }[] = [
  {
    name: 'the start of a paragraph',
    steps: [type('a'), ENTER, type('b'), HOME, NEW_UNDO_STEP, type('x'), UNDO, type('Y')],
    markdown: 'a\n\nYb',
    html: '<p>a</p><p>Yb</p>',
  },
  {
    name: 'the start of a paragraph a second time',
    steps: [
      type('a'),
      ENTER,
      type('b'),
      HOME,
      NEW_UNDO_STEP,
      type('x'),
      UNDO,
      NEW_UNDO_STEP,
      type('x'),
      UNDO,
      type('Y'),
    ],
    markdown: 'a\n\nYb',
    html: '<p>a</p><p>Yb</p>',
  },
  {
    name: 'the end of the paragraph before',
    steps: [type('a'), ENTER, type('b'), LEFT, LEFT, NEW_UNDO_STEP, type('x'), UNDO, type('Y')],
    markdown: 'aY\n\nb',
    html: '<p>aY</p><p>b</p>',
  },
  {
    name: 'the start of a list item',
    steps: [BULLETS, type('a'), ENTER, type('b'), HOME, NEW_UNDO_STEP, type('x'), UNDO, type('Y')],
    markdown: '- a\n- Yb',
    html: '<ul><li>a</li><li>Yb</li></ul>',
  },
  {
    name: 'the start of a nested list item',
    steps: [BULLETS, type('a'), ENTER, { press: 'Tab' }, type('b'), HOME, NEW_UNDO_STEP, type('x'), UNDO, type('Y')],
    markdown: '- a\n  - Yb',
    html: '<ul><li>a<ul><li>Yb</li></ul></li></ul>',
  },
  {
    // Markdown stores no empty list item, so undo has none to come back to.
    name: 'an empty list item',
    steps: [BULLETS, type('a'), ENTER, NEW_UNDO_STEP, type('x'), UNDO, type('Y')],
    html: '<ul><li>a</li><li>Y</li></ul>',
  },
  {
    name: 'the start of a line after a line break',
    steps: [type('a'), SOFT, type('b'), HOME, NEW_UNDO_STEP, type('x'), UNDO, type('Y')],
    markdown: 'a  \nYb',
    html: '<p>a<br>Yb</p>',
  },
  {
    name: 'the start of a list made from a paragraph, after redo',
    steps: [type('a'), ENTER, type('b'), HOME, BULLETS, UNDO, REDO, type('Y')],
    markdown: 'a\n\n- Yb',
    html: '<p>a</p><ul><li>Yb</li></ul>',
  },
  {
    name: 'a selected paragraph',
    steps: [type('a'), ENTER, type('b'), HOME, { press: 'Shift+End' }, { press: 'ControlOrMeta+b' }, UNDO, type('Y')],
    markdown: 'a\n\nY',
    html: '<p>a</p><p>Y</p>',
  },
  {
    // Markdown stores no empty paragraph, so the caret goes to the end of the one before.
    name: 'an emptied paragraph, after redo',
    steps: [type('a'), ENTER, type('b'), ENTER, type('c'), UP, SELECT_LINE, DELETE, UNDO, REDO, type('Y')],
    markdown: 'aY\n\nc',
    html: '<p>a</p><p>Y</p><p>c</p>',
  },
  {
    name: 'an emptied line between line breaks, after redo',
    steps: [type('a'), SOFT, type('b'), SOFT, type('c'), UP, SELECT_LINE, DELETE, UNDO, REDO, type('Y')],
    markdown: 'aY\n\nc',
    html: '<p>a<br>Y<br>c</p>',
  },
  {
    name: 'a line broken off above a text',
    steps: [type('a'), ENTER, type('b'), HOME, SOFT, UP, NEW_UNDO_STEP, type('x'), UNDO, type('Y')],
    markdown: 'a\n\nYb',
  },
  {
    name: 'an emptied list item, after redo',
    steps: [BULLETS, type('a'), ENTER, type('b'), ENTER, type('c'), UP, SELECT_LINE, DELETE, UNDO, REDO, type('Y')],
    markdown: '- aY\n- c',
    html: '<ul><li>a</li><li>Y</li><li>c</li></ul>',
  },
];

const run = async (page: Page, root: Locator, step: Step) => {
  if ('type' in step) return page.keyboard.type(step.type);
  if ('wait' in step) return settle(page, step.wait);
  if ('tool' in step) return root.getByRole('button', { name: step.tool, exact: true }).click();

  await page.keyboard.press(step.press);

  return settle(page, 50);
};

const readValue = async (root: Locator) => ((await root.locator('pre.whitespace-pre-wrap').textContent()) ?? '').trim();

for (const format of ['markdown', 'html'] as const) {
  test.describe(`rich-text-editor / caret after undo, ${format} value`, () => {
    test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard');

    for (const { name, steps, ...expected } of CASES.filter((testCase) => testCase[format] !== undefined)) {
      test(`comes back to ${name}`, async ({ page }) => {
        const root = await openStory(page, DEFAULT_ID, { args: { valueFormat: format } });

        await root.locator('.et-rte-content').click();
        for (const step of steps) await run(page, root, step);

        await expect.poll(() => readValue(root)).toBe(expected[format]);
      });
    }
  });
}
