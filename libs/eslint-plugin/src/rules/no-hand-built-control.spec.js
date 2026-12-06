// @ts-check
'use strict';

const { readdirSync, readFileSync } = require('fs');
const { join } = require('path');
const { RuleTester } = require('eslint');
const templateParser = require('@angular-eslint/template-parser');
const plugin = require('../index');
const rule = require('./no-hand-built-control');

const templates = new RuleTester({ languageOptions: { parser: /** @type {any} */ (templateParser) } });
const css = new RuleTester({ plugins: { ethlete: plugin }, language: 'ethlete/css' });
const filename = 'test.html';

templates.run('no-hand-built-control (templates)', rule, {
  valid: [
    { code: `<a etFocusRing class="flex gap-2"></a>`, filename },
    { code: `<button et-button>Save</button>`, filename },
    { code: `<a class="outline-none ring-1 hover:ring-2 focus-visible:outline-none"></a>`, filename },
    { code: `<a class="[--et-focus-ring-offset:-2px] focus-visible:bg-et-surface-hover"></a>`, filename },
    { code: `<div class="et-button-group"></div>`, filename },
  ],
  invalid: [
    { code: `<a class="focus-visible:ring-2"></a>`, filename, errors: [{ messageId: 'handFocusRing' }] },
    {
      code: `<a class="focus-visible:shadow-[inset_0_0_0_1.5px_var(--focus-ring)]"></a>`,
      filename,
      errors: [{ messageId: 'handFocusRing' }],
    },
    { code: `<a class="group-focus-within:outline-2"></a>`, filename, errors: [{ messageId: 'handFocusRing' }] },
    { code: `<a class="[&:focus-visible]:outline-offset-2"></a>`, filename, errors: [{ messageId: 'handFocusRing' }] },
    { code: `<a [class]="on() ? 'focus:ring-1' : ''"></a>`, filename, errors: [{ messageId: 'handFocusRing' }] },
    { code: `<button class="et-button"></button>`, filename, errors: [{ messageId: 'buttonInternals' }] },
    { code: `<span [class.et-button-icon]="true"></span>`, filename, errors: [{ messageId: 'buttonInternals' }] },
    {
      code: `<button et-button [class]="wide() ? '[&>.et-button-contents]:items-start' : ''"></button>`,
      filename,
      errors: [{ messageId: 'buttonInternals' }],
    },
    {
      code: `<ng-template><span class="et-button-contents"></span></ng-template>`,
      filename,
      errors: [{ messageId: 'buttonInternals' }],
    },
  ],
});

css.run('no-hand-built-control (css)', rule, {
  valid: [
    { code: `.row:focus-visible { background: var(--et-surface-hover); }` },
    { code: `.row:focus-visible { outline: none; --et-focus-ring-offset: 2px; }` },
    { code: `.et-button-group { gap: 4px; }` },
    { code: `/* .a .et-button-icon { margin: 0; } */ .a { color: red; }` },
  ],
  invalid: [
    { code: `.row:focus-visible { outline: 2px solid red; }`, errors: [{ messageId: 'handFocusRing' }] },
    { code: `.row { &:focus { box-shadow: 0 0 0 2px blue; } }`, errors: [{ messageId: 'handFocusRing' }] },
    { code: `.card .et-button-icon { margin: 0; }`, errors: [{ messageId: 'buttonInternals' }] },
  ],
});

const buttonDir = join(__dirname, '../../../components/src/lib/button');
const buttonSheets = readdirSync(buttonDir).filter((file) => file.endsWith('.css'));

css.run('no-hand-built-control (the SDK button)', rule, {
  valid: buttonSheets.map((file) => ({
    code: readFileSync(join(buttonDir, file), 'utf8'),
    filename: `libs/components/src/lib/button/${file}`,
  })),
  invalid: [
    {
      code: readFileSync(join(buttonDir, 'button.component.css'), 'utf8'),
      filename: 'apps/app/src/button.component.css',
      errors: 7,
    },
  ],
});
