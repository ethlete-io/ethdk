import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawingMergeSummaryOf } from '../src/app/change/drawing-merge-summary.mts';

const subPart = { kind: 'sub-part', part: 'components/filmkarte' } as const;
const state = { kind: 'switch', switch: 'state', value: 'loading' } as const;

test('one old drawing gets a singular verdict and no count line that repeats the pair', () => {
  const summary = drawingMergeSummaryOf([{ destination: subPart }]);

  assert.equal(summary?.headline, null);
  assert.equal(summary?.verdict, 'Die alte Zeichnung hat ihr Ziel: ein Schalterwert oder ein Zustand im Unterteil.');
});

test('one old drawing sorted to a switch keeps the count line for the switch it adds', () => {
  assert.equal(
    drawingMergeSummaryOf([{ destination: state }])?.headline,
    'Heute 1 Zeichnung · Neu 1 Zeichnung, 1 Schalter',
  );
});

test('several old drawings keep the count line and the plural verdict', () => {
  const summary = drawingMergeSummaryOf([{ destination: subPart }, { destination: state }]);

  assert.equal(summary?.headline, 'Heute 2 Zeichnungen · Neu 1 Zeichnung, 1 Schalter');
  assert.equal(
    summary?.verdict,
    'Jede der 2 alten Zeichnungen hat ihr Ziel: ein Schalterwert oder ein Zustand im Unterteil.',
  );
});

test('an unsorted drawing withholds the verdict', () => {
  assert.equal(drawingMergeSummaryOf([{ destination: subPart }, { destination: null }])?.verdict, null);
});

test('one old drawing that is the base case has nothing to sort, so the review does not name it again', () => {
  assert.equal(drawingMergeSummaryOf([{ destination: { kind: 'base' } }]), null);
});
