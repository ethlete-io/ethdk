import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hintsByDirectionOf } from './ready-direction-hints.mts';

const hint = (message: string) => ({ message, severity: 'hint' as const });

test('a hint lands at its direction without the lead, a grouped one at each direction it names', () => {
  const byDirection = hintsByDirectionOf([
    hint('Richtung a: .btn auf <a> ist ein nachgemalter Button'),
    hint('Richtung a, c: Kontrast 3,1:1 (2x)'),
    hint('Richtung b (where): zeichnet eine eigene Skala'),
  ]);

  assert.deepEqual(
    [...byDirection],
    [
      ['a', ['.btn auf <a> ist ein nachgemalter Button', 'Kontrast 3,1:1']],
      ['c', ['Kontrast 3,1:1']],
      ['b', ['zeichnet eine eigene Skala']],
    ],
  );
});

test('blocks, hints with no direction and the layout facts the cell shows itself are left out', () => {
  assert.equal(
    hintsByDirectionOf([
      { message: 'Richtung a: feste Farben #fff', severity: 'block' },
      hint('Block components/film-card'),
      hint('Richtung a: mit … gekürzt: p "Lang"'),
      hint('Richtung a: Text läuft über die eigene Box: p "Lang"'),
    ]).size,
    0,
  );
});
