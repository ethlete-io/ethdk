// @ts-check
'use strict';

const { RuleTester } = require('eslint');
const templateParser = require('@angular-eslint/template-parser');
const rule = require('./no-literal-template-text');

const tester = new RuleTester({
  languageOptions: {
    parser: /** @type {any} */ (templateParser),
  },
});

const filename = 'test.html';
const error = [{ messageId: 'literalText' }];

tester.run('no-literal-template-text', rule, {
  valid: [
    { code: `<button>{{ LABELS.save }}</button>`, filename },
    { code: `<span>{{ count() }} · {{ total() }}</span>`, filename },
    { code: `<span>×</span><span>12</span>`, filename },
    { code: `<input [placeholder]="LABELS.search" />`, filename },
    { code: `<input [attr.aria-label]="LABELS.search" />`, filename },
    { code: `<span>Etho</span>`, filename, options: [{ allow: ['Etho'] }] },
    { code: `<code>npm install</code>`, filename },
    { code: `<pre><span>some text</span></pre>`, filename },
  ],
  invalid: [
    { code: `<button>Save</button>`, filename, errors: error },
    { code: `<span>{{ count() }} items</span>`, filename, errors: error },
    { code: `<input placeholder="Search" />`, filename, errors: error },
    { code: `<button aria-label="Close"></button>`, filename, errors: error },
    { code: `<img alt="Logo" />`, filename, errors: error },
    { code: `<div title="Hint"></div>`, filename, errors: error },
    { code: `<code>x</code><span>Other</span>`, filename, errors: error },
  ],
});
