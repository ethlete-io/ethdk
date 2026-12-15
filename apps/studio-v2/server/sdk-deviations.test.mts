import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sdkClassRulesOf } from './sdk-deviations.mts';

const TYPOGRAPHY = `
  :host { display: block; --et-font-family: Inter; }
  .et-button { letter-spacing: 9px; }
  /* the product's own rules */
  @layer components {
    .et-button { text-transform: uppercase; letter-spacing: 0.04em; text-transform: none; }
    .et-card.is-wide, .et-badge:hover { padding: 4px }
    .tomflix-hero { color: red; }
    .et-color--error { color: red; }
  }
  @layer components.sdk { .et-input { height: 4px; } }
`;

test('a rule on an SDK class in the product layer is a deviation, with its properties once', () => {
  assert.deepEqual(sdkClassRulesOf(TYPOGRAPHY), [
    {
      className: 'et-button',
      selector: '.et-button',
      properties: ['text-transform', 'letter-spacing'],
      rule: '.et-button { text-transform: uppercase; letter-spacing: 0.04em; text-transform: none; }',
    },
    {
      className: 'et-card',
      selector: '.et-card.is-wide',
      properties: ['padding'],
      rule: '.et-card.is-wide { padding: 4px }',
    },
    {
      className: 'et-badge',
      selector: '.et-badge:hover',
      properties: ['padding'],
      rule: '.et-badge:hover { padding: 4px }',
    },
  ]);
});

test('an unlayered rule, a sublayer, a product class and a theme class are no deviation', () => {
  assert.deepEqual(
    sdkClassRulesOf(
      '.et-button { gap: 1px } @layer components.sdk { .et-input { height: 4px } } @layer components { .hero { gap: 2px } .et-color--error { color: red } .et-card { } }',
    ),
    [],
  );
});
