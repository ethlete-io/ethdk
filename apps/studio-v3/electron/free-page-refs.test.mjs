import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freePageOf, partRefsOf } from './page.mjs';
import { usedByOf } from './parts.mjs';
import { missingPartErrorsOf } from './product-state.mjs';

test('a free page reports its part refs: used on, and a missing-ref finding', () => {
  const page = freePageOf({
    html: '<main data-section="kopf"><studio-part ref="knopf"></studio-part><studio-part ref="knopf"></studio-part></main><p data-section="fuss"><studio-part ref="weg"></studio-part></p>',
    css: '',
  });

  assert.deepEqual(partRefsOf(page).sort(), ['knopf', 'weg']);
  assert.deepEqual(usedByOf(page, 'knopf', {}), [{ sectionId: 'kopf' }, { sectionId: 'kopf' }]);
  assert.deepEqual(usedByOf(page, 'weg', {}), [{ sectionId: 'fuss' }]);
  assert.match(missingPartErrorsOf(new Set(partRefsOf(page)), { parts: { knopf: {} } }).join('\n'), /weg/u);
});
