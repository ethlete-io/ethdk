import { expect, Locator, Page, test } from '@playwright/test';
import { openStory } from '../support';

const HTML_ID = 'components-forms-rich-text-editor--html-value';

type Step = { type: string } | { press: string } | { tool: string } | { caretAfter: string };

const ENTER: Step = { press: 'Enter' };
const UNDO: Step = { press: 'ControlOrMeta+z' };
const REDO: Step = { press: 'ControlOrMeta+Shift+z' };
const ALL: Step = { press: 'ControlOrMeta+a' };
const DELETE: Step = { press: 'Delete' };
const BACKSPACE: Step = { press: 'Backspace' };
const type = (text: string): Step => ({ type: text });
const after = (text: string): Step => ({ caretAfter: text });
const times = (count: number, step: Step) => Array.from({ length: count }, () => step);

const ADD_LINES = [ENTER, type('second'), ENTER, ENTER, type('third')];
const RETYPE = [type('one'), ENTER, ENTER, type('two')];
const RETYPED = '<p>one</p><p><br></p><p>two</p>';

const CASES: { name: string; stored: string; steps: Step[]; html: string }[] = [
  {
    name: 'lines added to a bare text are paragraphs, and so is the text',
    stored: 'Terms &amp; Conditions',
    steps: [after('Conditions'), ...ADD_LINES],
    html: '<p>Terms &amp; Conditions</p><p>second</p><p><br></p><p>third</p>',
  },
  {
    name: 'an edit inside a bare text keeps it bare',
    stored: 'Terms &amp; Conditions',
    steps: [after('Terms'), type(' x')],
    html: 'Terms x &amp; Conditions',
  },
  {
    name: 'a bare text split in two is two paragraphs',
    stored: 'onetwo',
    steps: [after('one'), ENTER, type('x')],
    html: '<p>one</p><p>xtwo</p>',
  },
  {
    name: 'a cleared bare text leaves nothing of its shape',
    stored: 'Terms',
    steps: [after('Terms'), ALL, DELETE, ...RETYPE],
    html: RETYPED,
  },
  {
    name: 'a bare text deleted letter by letter leaves nothing of its shape',
    stored: 'Terms',
    steps: [after('Terms'), ...times(5, BACKSPACE), type('one')],
    html: '<p>one</p>',
  },
  {
    name: 'a bare text typed over leaves nothing of its shape',
    stored: 'Terms',
    steps: [after('Terms'), ALL, ...RETYPE],
    html: RETYPED,
  },
  {
    name: 'stored div lines typed over leave nothing of their shape',
    stored: '<div>a</div><div>b</div>',
    steps: [after('b'), ALL, ...RETYPE],
    html: RETYPED,
  },
  {
    name: 'cleared div lines leave nothing of their shape',
    stored: '<div>a</div><div>b</div>',
    steps: [after('b'), ALL, DELETE, ...RETYPE],
    html: RETYPED,
  },
  {
    name: 'a line added to a bare text with a line break',
    stored: 'one<br>two',
    steps: [after('two'), ENTER, type('x')],
    html: '<p>one<br>two</p><p>x</p>',
  },
  {
    name: 'a bare text with a line break split in its second line',
    stored: 'one<br>two',
    steps: [after('tw'), ENTER, type('x')],
    html: '<p>one<br>tw</p><p>xo</p>',
  },
  {
    name: 'a bare text with a line break split in its first line',
    stored: 'one<br>two',
    steps: [after('on'), ENTER, type('x')],
    html: '<p>on</p><p>xe<br>two</p>',
  },
  {
    name: 'a bare text with a line break before bold text split in the bold text',
    stored: 'one<br><strong>two</strong>',
    steps: [after('tw'), ENTER, type('x')],
    html: '<p>one<br><strong>tw</strong></p><p><strong>xo</strong></p>',
  },
  {
    name: 'one undo of a split gives the bare text with its line break back',
    stored: 'one<br>two',
    steps: [after('two'), ENTER, UNDO],
    html: 'one<br>two',
  },
  {
    name: 'an edit inside a bare text with a line break keeps it',
    stored: 'one<br>two',
    steps: [after('one'), type('x')],
    html: 'onex<br>two',
  },
  {
    name: 'a line added between stored div lines is the only paragraph',
    stored: '<div>one</div><div>two</div>',
    steps: [after('one'), ENTER, type('x')],
    html: '<div>one</div><p>x</p><div>two</div>',
  },
  {
    name: 'a line added after stored div lines is the only paragraph',
    stored: '<div>one</div><div>two</div>',
    steps: [after('two'), ...ADD_LINES],
    html: '<div>one</div><div>two</div><p>second</p><p><br></p><p>third</p>',
  },
  {
    name: 'an edit inside a stored div line keeps every line',
    stored: 'bare<div>one</div><p>two</p>',
    steps: [after('one'), type('x')],
    html: 'bare<div>onex</div><p>two</p>',
  },
  {
    name: 'a line added away from the bare text of a mixed value keeps it bare',
    stored: 'bare<div>one</div><p>two</p>',
    steps: [after('two'), ENTER, type('x')],
    html: 'bare<div>one</div><p>two</p><p>x</p>',
  },
  {
    name: 'a list started below a bare text',
    stored: 'Terms',
    steps: [after('Terms'), ENTER, { tool: 'Bulleted list' }, type('a'), ENTER, type('b')],
    html: '<p>Terms</p><ul><li>a</li><li>b</li></ul>',
  },
  {
    name: 'a heading started below a bare text',
    stored: 'Terms',
    steps: [after('Terms'), ENTER, type('# '), type('Head')],
    html: '<p>Terms</p><h1>Head</h1>',
  },
  {
    name: 'a quote started below a bare text',
    stored: 'Terms',
    steps: [after('Terms'), ENTER, type('> '), type('said')],
    html: '<p>Terms</p><blockquote>said</blockquote>',
  },
  {
    name: 'a line added between a bare text and a stored table',
    stored: 'Terms<table><tbody><tr><td>cell</td></tr></tbody></table>',
    steps: [after('Terms'), ENTER, type('x')],
    html: '<p>Terms</p><p>x</p><table><tbody><tr><td>cell</td></tr></tbody></table>',
  },
  {
    name: 'a blank line added between a bare text and a stored table',
    stored: 'Terms<table><tbody><tr><td>cell</td></tr></tbody></table>',
    steps: [after('Terms'), ENTER],
    html: '<p>Terms</p><p><br></p><table><tbody><tr><td>cell</td></tr></tbody></table>',
  },
  {
    name: 'a line added between a bare text and a stored list',
    stored: 'Terms<ul><li>item</li></ul>',
    steps: [after('Terms'), ENTER, type('x')],
    html: '<p>Terms</p><p>x</p><ul><li>item</li></ul>',
  },
  {
    name: 'an edit in a stored table keeps the bare text beside it',
    stored: 'Terms<table><tbody><tr><td>cell</td></tr></tbody></table>',
    steps: [after('cell'), type('x')],
    html: 'Terms<table><tbody><tr><td>cellx</td></tr></tbody></table>',
  },
  {
    name: 'undo gives the stored bare text back',
    stored: 'Terms',
    steps: [after('Terms'), ENTER, type('two'), ...times(4, UNDO)],
    html: 'Terms',
  },
  {
    name: 'redo and typing on go on in the added line',
    stored: 'Terms',
    steps: [after('Terms'), ENTER, type('two'), ...times(4, UNDO), ...times(4, REDO), type('x')],
    html: '<p>Terms</p><p>twox</p>',
  },
  {
    name: 'undo of a typed over div line gives the line its shape back',
    stored: '<div>one</div>',
    steps: [after('one'), ALL, type('x'), ...times(3, UNDO), after('one'), type('y')],
    html: '<div>oney</div>',
  },
];

// A story URL cannot carry markup as an arg.
const storeValue = (page: Page, value: string) =>
  page.evaluate(
    (args) => {
      const { __STORYBOOK_ADDONS_CHANNEL__: channel } = window as unknown as {
        __STORYBOOK_ADDONS_CHANNEL__: { emit: (event: string, payload: unknown) => void };
      };

      channel.emit('updateStoryArgs', args);
    },
    { storyId: HTML_ID, updatedArgs: { value } },
  );

const placeCaretAfter = (content: Locator, text: string) =>
  content.evaluate((root, wanted) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const index = node.data.indexOf(wanted);

      if (index >= 0) return document.getSelection()?.collapse(node, index + wanted.length);
    }

    throw new Error(`"${wanted}" is not in the editor`);
  }, text);

const run = async (page: Page, root: Locator, step: Step) => {
  if ('type' in step) return page.keyboard.type(step.type);
  if ('press' in step) return page.keyboard.press(step.press);
  if ('caretAfter' in step) return placeCaretAfter(root.locator('.et-rte-content'), step.caretAfter);

  return root.getByRole('button', { name: step.tool, exact: true }).click();
};

test.describe('rich-text-editor / lines of a stored HTML value', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard');

  for (const { name, stored, steps, html } of CASES) {
    test(name, async ({ page }) => {
      const root = await openStory(page, HTML_ID);

      await storeValue(page, stored);
      await expect(root.locator('pre.whitespace-pre-wrap')).toHaveText(stored);

      await root.locator('.et-rte-content').focus();
      for (const step of steps) await run(page, root, step);

      await expect(root.locator('pre.whitespace-pre-wrap')).toHaveText(html);
    });
  }
});
