import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { treeFindingsOf } from './tree-check.mjs';

const sketches = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/sketches-listing.json'), 'utf8'));
const expected = JSON.parse(readFileSync(join(import.meta.dirname, 'expect.json'), 'utf8'));
const seenOf = (order) => treeFindingsOf({ expected: { sketches: [order] }, sketches }).map((f) => f.seen);

describe('treeFindingsOf', () => {
  it('finds the title card of the 2026-11-24 run and reports each other ordered part as missing', () => {
    assert.deepEqual(
      treeFindingsOf({ expected, sketches }).map((finding) => finding.seen),
      ['Farben', 'Marken-Logo', 'Button', 'App Shell', 'Hero'].map(
        (label) => `Im Baum fehlt der bestellte Sketch „${label}“.`,
      ),
    );
  });

  it('reports an ordered sketch the tree does not show', () => {
    assert.deepEqual(seenOf({ label: 'Suchleiste', match: 'search|such' }), [
      'Im Baum fehlt der bestellte Sketch „Suchleiste“.',
    ]);
  });

  it('reports a variant count outside the ordered range', () => {
    assert.deepEqual(seenOf({ label: 'Titelkarte', match: 'title', variants: [2, 2] }), [
      'Sketch components/title-card zeigt 3 Varianten, bestellt waren 2.',
    ]);
  });

  describe('an ordered base part', () => {
    const realParts = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/system-parts.json'), 'utf8'));
    const button = { target: 'components/button', name: 'button', variants: ['a', 'b'] };
    const order = { label: 'Button', match: 'button', base: true };
    const findingsFor = (origin, sketch = button) =>
      treeFindingsOf({
        expected: { sketches: [order] },
        sketches: [sketch],
        parts: realParts.map((part) => ({ ...part, origin })),
      });
    const baseRoute =
      'Richtig: die Lücke als Change-Sketch auf dem SDK-Baustein öffnen, mit dem Befehl, den et design sketch new components/button im Produkt ausgibt (sketch new components/button --product <Basis>), und den Produkt-Sketch mit et design sketch hold <Sketch> --until-sketch <Basis>:components/button warten lassen.';

    // Lifecycle rule: a gap in an SDK part is a change sketch on that part, so the proof never tells a run to use --override.
    it('reports a sketch on a product-own copy and points to the base sketch and the hold, not to --override', () => {
      const causes = findingsFor('product').map((f) => f.cause);

      assert.deepEqual(causes, [baseRoute]);
      assert.ok(causes.every((cause) => !cause.includes('--override')));
    });

    // Lifecycle rule: an override of an SDK part needs the reason --reason records, else the run bypassed the base.
    it('reports an override of the SDK part that has no reason', () => {
      assert.deepEqual(
        findingsFor('overridden').map((f) => [f.seen, f.cause]),
        [
          [
            'Sketch components/button überschreibt den SDK-Baustein ohne Begründung (--override ohne --reason).',
            baseRoute,
          ],
        ],
      );
    });

    it('accepts an override of the SDK part with a reason', () => {
      const reasoned = {
        ...button,
        merge: 'override',
        ownership: [{ kind: 'override', reason: 'the run asks for its own button', parts: ['components/button'] }],
      };

      assert.deepEqual(findingsFor('overridden', reasoned), []);
    });
  });
});
