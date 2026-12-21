import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { knownEtVarsOf, markupFindingsOf, navTwinFindingsOf } from './markup-rules.mjs';

const ROOT = new URL('../../../', import.meta.url).pathname;
const KNOWN = new Set(['--et-surface-background', '--et-surface-text-muted']);

const check = (html, css, known = KNOWN) =>
  markupFindingsOf({
    page: { sections: [{ id: 's', name: 'Kopf', purpose: 'p', why: 'w', html, css }] },
    knownEtVars: known,
  });
const rulesOf = (...args) => check(...args).map((finding) => finding.rule);

test('unknown-et-var: an unknown name hits with its closest match, known and own ones miss', () => {
  const hit = check('<div class="a">x</div>', '.a { color: var(--et-text-surface-muted); }');
  assert.deepEqual(
    hit.map((finding) => finding.rule),
    ['unknown-et-var'],
  );
  assert.match(hit[0].agentText, /--et-text-surface-muted/u);
  assert.deepEqual(rulesOf('<div class="a">x</div>', '.a { color: var(--et-surface-background); }'), []);
  assert.deepEqual(rulesOf('<div class="a">x</div>', '.a { --et-mine: red; color: var(--et-mine); }'), []);
});

test('a carousel row that runs to the frame edge with --et-carousel-track-inset passes the check', () => {
  const css =
    '.edge { padding: var(--space-6) var(--space-5); }\n.row { margin-inline: calc(var(--space-5) * -1); --et-carousel-track-inset: var(--space-5); padding-inline: var(--et-carousel-track-inset); }';
  const found = markupFindingsOf({
    page: {
      sections: [
        {
          id: 's',
          name: 'News',
          purpose: 'p',
          why: 'w',
          html: '<div class="edge"><div class="row">x</div></div>',
          css,
        },
      ],
    },
    knownEtVars: knownEtVarsOf(ROOT),
  });
  assert.deepEqual(found, []);
  assert.ok(knownEtVarsOf(ROOT).has('--et-carousel-track-inset'));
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
  assert.deepEqual(markupFindingsOf({ page, knownEtVars: knownEtVarsOf(ROOT) }), []);
});

const TOMFLIX = JSON.parse(readFileSync(new URL('./fixtures/tomflix-start-page.json', import.meta.url), 'utf8'));

test('viewport rules: the real Tomflix start page is clean, a width @media and vw/vh name their line and fix', () => {
  const viewportRules = (page) =>
    markupFindingsOf({ page, parts: {}, knownEtVars: new Set() }).filter((finding) =>
      finding.rule.startsWith('viewport-'),
    );
  assert.deepEqual(viewportRules(TOMFLIX), []);

  const hero = TOMFLIX.sections.find((section) => section.id === 'hero');
  const css = [
    hero.css,
    '@media (max-width: 700px) { .slide { grid-template-columns: 1fr; } }',
    '@media (prefers-reduced-motion: reduce) { .slides { scroll-behavior: auto; } }',
    '.slide { min-height: 80svh; width: 100vw; }',
    '/* 50vw */',
    '@container (max-width: 700px) { .slide { inline-size: 100cqw; } }',
  ].join('\n');
  const line = css.split('\n').length - 4;
  const found = viewportRules({ sections: [{ ...hero, css }] });
  assert.deepEqual(
    found.map(({ rule, key }) => [rule, key]),
    [
      ['viewport-media', `viewport-media:hero:${line}:@media (max-width: 700px)`],
      ['viewport-unit', `viewport-unit:hero:${line + 2}:80svh`],
      ['viewport-unit', `viewport-unit:hero:${line + 2}:100vw`],
    ],
  );
  assert.match(found[0].agentText, new RegExp(`Zeile ${line}: „@media \\(max-width: 700px\\)“.*@container`, 'u'));
  assert.match(found[1].agentText, /80svh.*rem/u);
  assert.match(found[2].agentText, /100vw.*cqw/u);
});

test('every markup rule names its section in the agent text', () => {
  const page = (html, css) => ({
    sections: [{ id: 'kopf-id-7', name: 'Fuß', purpose: 'p', why: 'w', html, css }],
  });
  const cases = [
    ['<div class="a">x</div>', '.a { color: var(--et-text-surface-muted); }'],
    ['<div class="a">x</div>', '@media (min-width: 64rem) { .a { gap: 2rem; } }'],
    ['<div class="a">x</div>', '.a { width: 50vw; }'],
  ];
  const seen = new Set();
  for (const [html, css] of cases) {
    const [finding] = markupFindingsOf({ page: page(html, css), knownEtVars: KNOWN });
    seen.add(finding.rule);
    assert.match(finding.agentText, /Fuß/u);
  }
  assert.equal(seen.size, 3);
});

test('an unknown tone variable names the real one with the same words first, the fill pair otherwise', () => {
  const known = new Set(['--et-tone-text-rest', '--et-tone-primary-rest', '--et-tone-on-primary-rest']);
  const [reordered] = check('<p>x</p>', '.a{color:var(--et-tone-rest-text)}', known);
  assert.match(reordered.agentText, /meinst du --et-tone-text-rest\?/u);
  assert.doesNotMatch(reordered.agentText, /Primärfarbe/u);
  const [other] = check('<p>x</p>', '.a{color:var(--et-tone-brand)}', known);
  assert.match(other.agentText, /Primärfarbe.*--et-tone-primary-rest/u);
});

const TWIN_PAGE = readFileSync(new URL('./fixtures/b1989-per-breakpoint/page.html', import.meta.url), 'utf8');

test('nav-twin: a desktop nav and a phone bar with the same link texts pass, also in another order', () => {
  assert.deepEqual(navTwinFindingsOf(TWIN_PAGE), []);
  const swapped = TWIN_PAGE.replace('<span>Themen</span>', '<span>@</span>')
    .replace('<span>Merkliste</span>', '<span>Themen</span>')
    .replace('<span>@</span>', '<span>Merkliste</span>');
  assert.deepEqual(navTwinFindingsOf(swapped), []);
});

test('nav-twin: one label renamed in the phone bar only names both places and both entries', () => {
  const found = navTwinFindingsOf(TWIN_PAGE.replace('<span>Merkliste</span>', '<span>Gemerkt</span>'));
  assert.deepEqual(
    found.map(({ rule }) => rule),
    ['nav-twin'],
  );
  assert.match(found[0].agentText, /„Kopfzeile“ › nav\.top-nav \(nur Desktop\)/u);
  assert.match(found[0].agentText, /„Leiste“ \(nur Mobil\)/u);
  assert.match(found[0].agentText, /nur Desktop „Merkliste“; nur Mobil „Gemerkt“/u);
});

test('nav-twin: link lists on one device or with other destinations are no twins', () => {
  const footer =
    '<footer data-section="fuss" data-only="phone"><a class="f" href="#">Impressum</a><a class="f" href="#">Datenschutz</a></footer>';
  assert.deepEqual(navTwinFindingsOf(`${TWIN_PAGE}${footer}`), []);
  assert.deepEqual(navTwinFindingsOf(TWIN_PAGE.replaceAll('data-only="phone"', '')), []);
});
