import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutHintOf } from '../src/app/layout-hint.mts';

test('a cut hint names up to three elements by tag and text with the sides they are cut at', () => {
  const nav = (text: string) => ({ label: `a "${text}"`, cutEdges: [{ side: 'right' as const }] });

  assert.equal(
    layoutHintOf('Abgeschnitten', [nav('Start'), nav('Preise'), nav('Modding'), nav('Kontakt')]),
    'Abgeschnitten: 4 Elemente – a "Start" (rechts), a "Preise" (rechts), a "Modding" (rechts) und 1 weiteres',
  );
  assert.equal(
    layoutHintOf('Mit … gekürzt', [{ label: 'p "Lange Zeile"', cutEdges: [] }]),
    'Mit … gekürzt: 1 Element – p "Lange Zeile"',
  );
});

test('equal cut entries are one line with a count, and the "weitere" tail counts distinct ones', () => {
  const clip = {
    label: 'article.slide > div.copy > img.art bei 320px, abgeschnitten von article.slide um 20px',
    cutEdges: [{ side: 'right' as const }],
  };

  assert.equal(
    layoutHintOf('Abgeschnitten', [clip, clip, clip]),
    `Abgeschnitten: 3 Elemente – ${clip.label} (rechts) (3x)`,
  );
});
