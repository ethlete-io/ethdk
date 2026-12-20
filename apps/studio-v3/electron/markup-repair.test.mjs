import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markupFindingsOf } from './markup-rules.mjs';

const KNOWN = new Set([
  '--et-surface-text',
  '--et-surface-background',
  '--et-tone-fill-rest',
  '--et-tone-on-fill-rest',
  '--et-tone-text-rest',
]);

const hitsOf = (css) =>
  markupFindingsOf({
    page: { sections: [{ id: 's', name: 'Kopf', purpose: 'p', why: 'w', html: '<p class="a">x</p>', css }] },
    knownEtVars: KNOWN,
  }).filter((finding) => finding.rule === 'unknown-et-var');

test('an unknown tone colour names the variable that holds the product primary, never an ink variable', () => {
  for (const name of [
    '--et-tone-primary',
    '--et-tone-background',
    '--et-tone-accent',
    '--et-tone-green',
    '--et-tone-sky-blue',
  ]) {
    const [hit] = hitsOf(`.a { color: var(${name}); }`);
    assert.match(hit.agentText, /--et-tone-fill-rest/u, name);
    assert.match(hit.agentText, /--et-tone-on-fill-rest/u, name);
    assert.doesNotMatch(hit.agentText, /--et-surface-text|--et-tone-text-rest/u, name);
  }
});

test('the six unknown tone variables of the r1 page each get a notice naming a real variable', () => {
  const css =
    '.a{color:var(--et-tone-primary)}.b{background:var(--et-tone-primary)}.c{color:var(--et-tone-primary)}' +
    '.d{color:var(--et-tone-primary)}.e{color:var(--et-tone-primary)}.f{background:var(--et-tone-background)}';
  const hits = hitsOf(css);
  assert.equal(hits.length, 2);
  for (const hit of hits) {
    const named = hit.agentText.match(/--et-[a-z-]+/gu).slice(1);
    assert.ok(named.length > 0 && named.every((name) => KNOWN.has(name)), hit.agentText);
  }
});

test('a variable with no colour meaning keeps the generic notice', () => {
  const [hit] = hitsOf('.a { gap: var(--et-gap-huge); }');
  assert.match(hit.agentText, /nimm eine bekannte --et-\* Variable/u);
});
