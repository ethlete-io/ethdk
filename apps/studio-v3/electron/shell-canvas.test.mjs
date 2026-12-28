import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canMovePlace } from '../src/app/shell-canvas.ts';

const PRODUCT = '/home/x/project/.ethlete/design/produkt-a/';
const DRAWING = `${PRODUCT}components/zeile/drawings/zeile/zeile.component.ts`;
const LEVEL = `${PRODUCT}components/zeile/drawings/zeile-level-1/zeile-level-1.component.ts`;

test('a drawing Studio writes moves no component on its page', () => {
  assert.equal(canMovePlace([DRAWING, LEVEL]), false);
  assert.equal(canMovePlace([`${PRODUCT}elements/plan/drawings/plan/plan.component.ts`]), false);
});

test('a component, a section, a page and a helper move one, also beside a drawing', () => {
  for (const file of [
    'components/zeile/zeile.component.ts',
    'elements/plan/plan.component.ts',
    'pages/start/page.component.ts',
    'data/spiele.mjs',
    'components/drawings/drawings.component.ts',
  ]) {
    assert.equal(canMovePlace([`${PRODUCT}${file}`]), true, file);
    assert.equal(canMovePlace([DRAWING, `${PRODUCT}${file}`]), true, `${file} beside a drawing`);
  }
});
