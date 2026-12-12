import assert from 'node:assert/strict';
import { test } from 'node:test';
import { overpaintsOf, type PaintedBox } from '../src/app/overpaint.mts';

const hero = { key: '1', label: 'section.hero' };
const row = { key: '2', label: 'section.row' };

const glow: PaintedBox = { label: 'span.ambi', section: hero, box: { x: 0, y: 224, width: 390, height: 500 } };
const heading = (section: PaintedBox['section'], y: number): PaintedBox => ({
  label: 'h2 "Serien weiterschauen"',
  section,
  box: { x: 20, y, width: 200, height: 30 },
});

test('a glow reaching onto a heading of the next section names both places', () => {
  assert.deepEqual(
    overpaintsOf([glow], [heading(row, 600)]).map(({ label }) => label),
    ['span.ambi (section.hero) über h2 "Serien weiterschauen" (section.row)'],
  );
});

test('a glow over text of its own section stays silent', () => {
  assert.deepEqual(overpaintsOf([glow], [heading(hero, 300)]), []);
});

test('a glow that ends above the next section stays silent', () => {
  assert.deepEqual(overpaintsOf([glow], [heading(row, 800)]), []);
});

test('several texts of one foreign section give one entry', () => {
  assert.equal(overpaintsOf([glow], [heading(row, 600), heading(row, 650)]).length, 1);
});
