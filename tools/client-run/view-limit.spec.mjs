import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findingsOf } from './judge.mjs';
import { headOf } from './findings-head.mjs';
import { MAX_SHOTS, splitViews, unjudgedFindingOf } from './view-limit.mjs';

// Run 2026-11-29-0107: 178 views, the old limit of 150 left 28 unjudged.
const views = Array.from({ length: 178 }, (_, i) => ({
  product: 'app-a',
  part: `components/part-${Math.floor(i / 4)}`,
  state: `state-${i % 4}`,
}));

describe('the view limit of a client run', () => {
  it('judges all 178 views of run 2026-11-29-0107', () => {
    const { judged, unjudged } = splitViews(views);
    assert.equal(judged.length, 178);
    assert.equal(unjudged.length, 0);
    assert.equal(unjudgedFindingOf(unjudged), null);
  });

  it('a run past the limit fails and names every unjudged picture', () => {
    const { unjudged } = splitViews(views, 150);
    assert.equal(unjudged.length, 28);
    const finding = unjudgedFindingOf(unjudged, 150);
    assert.match(finding.seen, /^28 Bilder nicht bewertet \(Grenze 150\)/);
    for (const view of unjudged) assert.ok(finding.seen.includes(`${view.part} Zustand ${view.state}`));
    const findings = findingsOf({ shots: [], refusals: [], result: {}, tree: [finding] });
    assert.match(headOf({ findings, previous: null }), /DURCHGEFALLEN/);
  });

  it('keeps a limit above the real run size', () => {
    assert.ok(MAX_SHOTS >= 178);
  });
});
