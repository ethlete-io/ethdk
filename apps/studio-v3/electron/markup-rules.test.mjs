import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { knownEtVarsOf, markupFindingsOf } from './markup-rules.mjs';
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

test('a finished page shows its markup findings once in the chat on an SDK product, never while the walk is open or on a plain product', async () => {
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
    writeFileSync(join(design, id, 'pages', 'start', 'walk.json'), JSON.stringify({ kopf: 'kept' }));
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
    events.filter((event) => event.key === key && event.type === 'error' && /Button-Teil/u.test(event.text));
  const walkDone = (id, extra = {}) =>
    writeFileSync(
      join(design, id, 'pages', 'start', 'walk.json'),
      JSON.stringify({ kopf: 'kept', spiele: 'kept', ...extra }),
    );
  try {
    await handlers.get('product:watch')({}, { key: 'a', productId: 'sdk' });
    await handlers.get('product:watch')({}, { key: 'b', productId: 'plain' });
    await settle();
    assert.equal(markupLines('a').length, 0, 'walk open: no finding');

    walkDone('sdk');
    walkDone('plain');
    await settle();
    assert.equal(markupLines('a').length, 1, 'page done: the drawn button shows');
    assert.match(markupLines('a')[0].text, /„Kopf“.*„cta“/u);
    assert.equal(markupLines('b').length, 0, 'plain product: none');

    walkDone('sdk', { extra: 'x' });
    await settle();
    assert.equal(markupLines('a').length, 1, 'the same finding shows once');
  } finally {
    stop();
    if (previous === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous;
  }
});
