import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { knownEtVarsOf, markupFindingsOf } from './markup-rules.mjs';

const ROOT = new URL('../../../', import.meta.url).pathname;
const PARTS = {
  parts: {
    'primary-button': { name: 'Hauptbutton', kind: 'button' },
    'info-card': { name: 'Infokarte', kind: 'card' },
  },
};
const KNOWN = new Set(['--et-surface-background', '--et-surface-text-muted']);

const check = (html, css, known = KNOWN) =>
  markupFindingsOf({
    page: { sections: [{ id: 's', name: 'Kopf', purpose: 'p', why: 'w', html, css }] },
    parts: PARTS,
    knownEtVars: known,
  });
const rulesOf = (...args) => check(...args).map((finding) => finding.rule);

test('drawn-button: a div styled as a button hits, a button part misses', () => {
  const hit = check('<div class="cta">Los</div>', '');
  assert.deepEqual(rulesOf('<div class="cta">Los</div>', ''), ['drawn-button']);
  assert.match(hit[0].text, /Kopf.*Button-Teil/u);
  assert.equal(hit[0].key, 'drawn-button:s:cta/div');
  assert.deepEqual(rulesOf('<studio-part ref="primary-button">Los</studio-part>', ''), []);
});

test('drawn-button: a wrapper holding a button part is a button row', () => {
  assert.deepEqual(
    rulesOf('<div class="button-row"><studio-part ref="primary-button">Los</studio-part></div>', ''),
    [],
  );
});

test('sdk-host: a hand-drawn card surface hits, a card part and an unstyled card class miss', () => {
  const css = '.info-card { border: 1px solid red; }';
  assert.deepEqual(rulesOf('<div class="info-card"><p>Text</p></div>', css), ['sdk-host']);
  assert.deepEqual(
    rulesOf('<studio-part ref="info-card"><div class="info-card"><p>Text</p></div></studio-part>', css),
    [],
  );
  assert.deepEqual(rulesOf('<div class="info-card"><p>Text</p></div>', '.info-card { padding: 1rem; }'), []);
});

test('bare-tag-hits-sdk: a bare a rule beside a button part hits, a scoped or :not rule misses', () => {
  const html = '<nav class="links"><a href="#">Eins</a></nav><studio-part ref="primary-button">Los</studio-part>';
  assert.deepEqual(rulesOf(html, 'a { color: red; }'), ['bare-tag-hits-sdk']);
  assert.deepEqual(rulesOf(html, 'nav a, p { color: red; }'), []);
  assert.deepEqual(rulesOf(html, '.links a { color: red; }'), []);
  assert.deepEqual(rulesOf(html, 'a:not([et-button]) { color: red; }'), []);
  assert.deepEqual(rulesOf('<nav><a href="#">Eins</a></nav>', 'a { color: red; }'), []);
});

test('sdk-rebuild: a hand-built chip hits and names et-chip, a plain class misses', () => {
  const hit = check('<span class="chip-live">Live</span>', '');
  assert.deepEqual(
    hit.map((finding) => finding.rule),
    ['sdk-rebuild'],
  );
  assert.match(hit[0].text, /et-chip/u);
  assert.deepEqual(rulesOf('<span class="chipper">Live</span>', ''), []);
});

test('unknown-et-var: an unknown name hits with its closest match, known and own ones miss', () => {
  const hit = check('<div class="a">x</div>', '.a { color: var(--et-text-surface-muted); }');
  assert.deepEqual(
    hit.map((finding) => finding.rule),
    ['unknown-et-var'],
  );
  assert.match(hit[0].text, /--et-text-surface-muted/u);
  assert.deepEqual(rulesOf('<div class="a">x</div>', '.a { color: var(--et-surface-background); }'), []);
  assert.deepEqual(rulesOf('<div class="a">x</div>', '.a { --et-mine: red; color: var(--et-mine); }'), []);
});

test('a drawn button inside a card part is still found', () => {
  const html = '<studio-part ref="info-card"><span class="btn-primary">Los</span></studio-part>';
  assert.deepEqual(rulesOf(html, ''), ['drawn-button']);
});

test('findings are deduplicated by key', () => {
  const found = check('<div class="cta">A</div><div class="cta">B</div>', '');
  assert.equal(found.length, 1);
});

test('knownEtVarsOf reads the SDK and Studio theme names and caches per root', () => {
  const known = knownEtVarsOf(ROOT);
  assert.ok(known.has('--et-surface-next-background'));
  assert.ok(known.size > 100);
  assert.equal(knownEtVarsOf(ROOT), known);
});

test('the free-page fixture is clean', () => {
  const read = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
  const page = read('free-page.json');
  assert.deepEqual(markupFindingsOf({ page, parts: read('free-parts.json'), knownEtVars: knownEtVarsOf(ROOT) }), []);
});
