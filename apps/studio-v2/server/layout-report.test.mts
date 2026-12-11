import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutReportOf } from '../src/app/layout-report.mts';

const input = (sketchKey: string) => ({ sketchKey, direction: 'a', frameWidth: 320, elements: [] });

test('a sketch cell reports its layout under product and sketch', () => {
  assert.deepEqual(layoutReportOf(input('product-a/header-sketch')), {
    product: 'product-a',
    sketch: 'header-sketch',
    direction: 'a',
    cell: 'w320',
    elements: [],
  });
});

test('the merged state of a change reports nothing', () => {
  assert.equal(layoutReportOf(input('product-a/components-site-header:vorher')), null);
});

// ready reads clipping of a change sketch only from the cells Studio draws it in (B1452).
test('a change case reports its layout under the change sketch, one cell per width and case', () => {
  const nachher = (values: Record<string, string> | null) => ({
    ...input('product-a/components-site-header:nachher'),
    elements: [{ kind: 'cut', label: 'nav' }],
    values,
  });
  const plain = layoutReportOf(nachher(null));
  const wide = layoutReportOf(nachher({ size: 'wide' }));

  assert.deepEqual(plain, {
    product: 'product-a',
    sketch: 'components-site-header',
    direction: 'a',
    cell: 'w320',
    elements: [{ kind: 'cut', label: 'nav' }],
  });
  assert.equal(wide?.sketch, 'components-site-header');
  assert.match(wide?.cell ?? '', /^w320-[\w]+$/u);
  assert.notEqual(wide?.cell, layoutReportOf(nachher({ size: 'narrow' }))?.cell);
});

test('a user change pair cell reports nothing', () => {
  assert.equal(layoutReportOf(input('product-a:components-site-header')), null);
});

test('a user page that hosts the changed part reports nothing under the change sketch', () => {
  const hero = {
    ...input('product-a/foundations-icons'),
    frameWidth: null,
    elements: [{ kind: 'cut', label: 'span "Instrumentenwerkstatt in Heikendorf"' }],
    host: { entry: 'components/hero/direction.component.ts', query: 'child=foundations-icons%3Aa&lang.ts' },
  };

  assert.equal(layoutReportOf(hero), null);
});

test('a change drawn in its parent page reports under the change sketch', () => {
  const inParent = {
    ...input('product-a/foundations-icons'),
    host: { entry: 'pages/kontakt/direction.component.ts', query: 'child=foundations-icons%3Aa&lang.ts', parent: true },
  };

  assert.equal(layoutReportOf(inParent)?.sketch, 'foundations-icons');
});
