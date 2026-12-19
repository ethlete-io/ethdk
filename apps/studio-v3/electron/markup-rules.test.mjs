import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { knownEtVarsOf, markupFindingsOf, markupToShowOf } from './markup-rules.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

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
  assert.match(hit[0].agentText, /Kopf.*Button-Teil/u);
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
  assert.match(hit[0].agentText, /et-chip/u);
  assert.deepEqual(rulesOf('<span class="chipper">Live</span>', ''), []);
});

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
    parts: PARTS,
    knownEtVars: knownEtVarsOf(ROOT),
  });
  assert.deepEqual(found, []);
  assert.ok(knownEtVarsOf(ROOT).has('--et-carousel-track-inset'));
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

test('a plain product shows only the viewport findings of a finished page', () => {
  const page = {
    sections: [{ id: 'kopf', name: 'Kopf', html: '<div class="cta">Los</div>', css: '.cta { width: 50vw; }' }],
  };
  const show = (base) =>
    markupToShowOf({ state: { base, page }, knownEtVars: null, reported: new Set() }).map((finding) => finding.rule);
  assert.deepEqual(show(undefined), ['viewport-unit']);
  assert.deepEqual(show('sdk'), ['drawn-button', 'viewport-unit']);
});

test('an adopted page shows its markup findings at once and once in the chat on an SDK product, never on a plain product', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v3-markup-'));
  after(() => rmSync(root, { recursive: true, force: true }));
  const design = join(root, '.ethlete', 'design');
  const page = {
    sections: [
      {
        id: 'kopf',
        name: 'Kopf',
        purpose: 'p',
        why: 'w',
        html: '<header><div class="cta">Los</div></header>',
        css: '',
      },
      { id: 'spiele', name: 'Spiele', purpose: 'p', why: 'w', html: '<p>Heute</p>', css: '' },
    ],
    replies: ['Mehr Spiele'],
  };
  for (const id of ['sdk', 'plain']) {
    mkdirSync(join(design, id, 'pages', 'start'), { recursive: true });
    writeFileSync(join(design, id, 'product.json'), JSON.stringify({ name: id }));
    writeFileSync(join(design, id, 'pages', 'start', 'page.json'), JSON.stringify(page));
  }
  writeFileSync(
    join(design, 'config.json'),
    JSON.stringify({ products: { sdk: { base: '@ethlete/components' }, plain: {} } }),
  );
  const previous = process.env.STUDIO_V3_PROJECT;
  process.env.STUDIO_V3_PROJECT = root;
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => join(root, 'user-data') },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_channel, event) => events.push(event) },
    },
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 600));
  const markupLines = (key) =>
    events.filter((event) => event.key === key && event.type === 'notice' && /Knopf/u.test(event.text));
  try {
    await handlers.get('product:watch')({}, { key: 'a', productId: 'sdk' });
    await handlers.get('product:watch')({}, { key: 'b', productId: 'plain' });
    await settle();
    assert.equal(markupLines('a').length, 1, 'adopted page: the drawn button shows');
    assert.match(markupLines('a')[0].text, /„Kopf“.*„Los“/u);
    assert.equal(events.filter((event) => event.type === 'error').length, 0, 'a finding is no error');
    assert.equal(markupLines('b').length, 0, 'plain product: none');

    writeFileSync(join(design, 'sdk', 'pages', 'start', 'page.json'), JSON.stringify({ ...page, replies: ['Mehr'] }));
    await settle();
    assert.equal(markupLines('a').length, 1, 'the same finding shows once');
  } finally {
    stop();
    if (previous === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous;
  }
});

test('every markup rule tells the user in plain German without tags, class names, variables or section ids, the agent text keeps them', () => {
  const page = (html, css) => ({
    sections: [{ id: 'kopf-id-7', name: 'Fuß', purpose: 'p', why: 'w', html, css }],
  });
  const cases = [
    [
      '<a class="btn-more">Alle Sorten</a>',
      '',
      'In „Fuß“ ist der Knopf „Alle Sorten“ selbst gezeichnet statt ein Button aus dem SDK.',
    ],
    ['<div class="info-card"><p>Titel</p></div>', '.info-card { border: 1px solid red; }', null],
    ['<span class="chip-live">Live</span>', '', null],
    ['<p>x</p><studio-part ref="primary-button">Los</studio-part>', 'a { color: red; }', null],
    ['<div class="a">x</div>', '.a { color: var(--et-text-surface-muted); }', null],
    ['<div class="a">x</div>', '@media (min-width: 64rem) { .a { gap: 2rem; } }', null],
    ['<div class="a">x</div>', '.a { width: 50vw; }', null],
  ];
  const seen = new Set();
  for (const [html, css, expected] of cases) {
    const [finding] = markupFindingsOf({ page: page(html, css), parts: PARTS, knownEtVars: KNOWN });
    seen.add(finding.rule);
    assert.ok(finding.text.includes('„Fuß“'), finding.rule);
    assert.doesNotMatch(
      finding.text,
      /[<>]|kopf-id-7|btn-more|info-card|chip-live|--et-|et-chip|studio-part|\ba:not|cta/u,
      finding.text,
    );
    assert.match(finding.agentText, /Fuß/u);
    if (expected) assert.equal(finding.text, expected);
  }
  assert.equal(seen.size, 7);
  const [button] = markupFindingsOf({ page: page(cases[0][0], ''), parts: PARTS, knownEtVars: KNOWN });
  assert.match(button.agentText, /btn-more.*<studio-part ref="…">/u);
});

const TEST_3_HERO = JSON.parse(readFileSync(new URL('./fixtures/test-3-hero.json', import.meta.url), 'utf8'));
const heroFindingsOf = (section, parts = TEST_3_HERO.parts) =>
  markupFindingsOf({ page: { sections: [section] }, parts, knownEtVars: KNOWN });

test('test-3 hero: the scroll-snap carousel and every bare image hit, with the place and the fix', () => {
  const findings = heroFindingsOf(TEST_3_HERO.section);
  const carousel = findings.filter(({ rule }) => rule === 'hand-carousel');
  assert.equal(carousel.length, 1);
  assert.match(carousel[0].agentText, /Highlights.*„\.slides“, CSS Zeile 3.*Karussell-Teil.*"carousel"/u);
  assert.deepEqual(
    findings.filter(({ rule }) => rule === 'bare-image').map(({ key }) => key),
    ['bare-image:hero:highlight-cover', 'bare-image:hero:highlight-titel-art'],
  );
  assert.match(findings.find(({ rule }) => rule === 'bare-image').agentText, /Bild-Teil \(kind "picture"\)/u);
});

test('test-3 hero rebuilt with a carousel part and picture parts gives no carousel or image hint', () => {
  const parts = {
    parts: {
      ...TEST_3_HERO.parts.parts,
      'karussell-highlights': { name: 'Highlights', kind: 'carousel', appearance: { itemSize: 'full' } },
      'bild-cover': { name: 'Cover', kind: 'picture', appearance: {} },
      'bild-titel-art': { name: 'Titel-Art', kind: 'picture', appearance: {} },
    },
  };
  const html = TEST_3_HERO.section.html
    .replace(
      '<studio-repeat set="highlights" class="slides">',
      '<studio-part ref="karussell-highlights" class="slides"><studio-repeat set="highlights">',
    )
    .replace('</studio-repeat>', '</studio-repeat></studio-part>')
    .replaceAll(
      /(<studio-media kind="image" asset="highlight-(cover|titel-art)"[^>]*><\/studio-media>)/gu,
      (media, _, asset) =>
        `<studio-part ref="bild-${asset === 'cover' ? 'cover' : 'titel-art'}">${media}</studio-part>`,
    );
  const rules = heroFindingsOf({ ...TEST_3_HERO.section, html }, parts).map(({ rule }) => rule);
  assert.ok(!rules.includes('hand-carousel'), rules.join());
  assert.ok(!rules.includes('bare-image'), rules.join());
});

test('an unknown tone variable names the real one with the same words first, the fill pair otherwise', () => {
  const known = new Set(['--et-tone-text-rest', '--et-tone-primary-rest', '--et-tone-on-primary-rest']);
  const [reordered] = check('<p>x</p>', '.a{color:var(--et-tone-rest-text)}', known);
  assert.match(reordered.agentText, /meinst du --et-tone-text-rest\?/u);
  assert.doesNotMatch(reordered.agentText, /Primärfarbe/u);
  const [other] = check('<p>x</p>', '.a{color:var(--et-tone-brand)}', known);
  assert.match(other.agentText, /Primärfarbe.*--et-tone-primary-rest/u);
});
