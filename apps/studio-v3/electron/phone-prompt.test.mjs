import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALLOWED_ATTRIBUTES } from '../src/app/free-section.ts';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';
import { instructionsOf } from './agent-process.mjs';
import { repairPromptOf, workerPromptOf } from './layout-fan-out.mjs';

const ONE_HANDED = /one-handed/u;

test('the start page prompt asks for explicit phone navigation and a one-handed check, also for a Codex or later round', () => {
  const prompt = instructionsOf(false);

  assert.match(prompt, /390 px, not\s+the desktop page squeezed/u);
  assert.match(prompt, /bottom bar for a few peer destinations/u);
  assert.match(prompt, ONE_HANDED);
  assert.match(prompt.slice(prompt.indexOf('### Changes to the page')), ONE_HANDED);
});

test('the worker brief and the shot review carry the phone decisions', () => {
  const brief = [{ id: 'a', name: 'A', direction: 'd', recommended: true }];
  const worker = workerPromptOf(brief[0], brief, '/nonexistent');

  assert.match(worker, /Decide the phone \(390 px\) explicitly/u);
  assert.match(worker, /bottom bar for a few peer destinations/u);
  assert.match(
    repairPromptOf([], { shots: [{ device: 'phone', path: '/x.png', width: 390, height: 844 }], files: 'f' }),
    /einhändig/u,
  );
});

test('every rule for page files and the SDK part list stand under „Start page“, and none contradicts the free page', () => {
  const prompt = instructionsOf(false);
  const start = prompt
    .slice(prompt.indexOf('## Start page'), prompt.indexOf('### Changes to the page'))
    .replace(/\s+/gu, ' ');
  const [rules, parts, ...more] = start.split(' ### SDK parts ');

  assert.doesNotMatch(prompt, /### Section format/u);
  assert.equal(more.length, 0);
  for (const kind of Object.keys(SDK_PARTS)) assert.match(parts, new RegExp(`- \`${kind}\` \\(`, 'u'), kind);
  for (const [tag, attributes] of Object.entries(ALLOWED_ATTRIBUTES))
    assert.ok(rules.includes(`\`${tag}\` (${attributes.join(', ')})`), tag);
  for (const rule of [
    /two parts never share one name/u,
    /A picture the product has a file for is that real file/u,
    /`"replies"`, which ask for other layouts/u,
    /costs only that variant: fix only that file/u,
    /A class or css on `studio-media` or `studio-logo` always wins/u,
    /placeholder until the person swaps in a real file in Teile under „Bilder“/u,
    /keeps the same `asset` id/u,
    /Never one fixed `asset` inside a repeat/u,
    /is never cropped: write it with `fit="contain"`/u,
    /`by="<feld>"` puts that field's text on each row's own elements as `data-row`/u,
    /The person edits the rows in Teile under „Daten“/u,
    /`position: fixed` pins to the frame/u,
    /`var\(--material-surface\)`, `var\(--material-blur\)`, `var\(--material-edge\)`/u,
    /A row of cards people scroll is a `scrollable` part/u,
    /no copy from the examples in this prompt/u,
    /never invent a product fact \(a price, a date, a certificate, an opening time\)/u,
    /Leave out every section without real content yet and name it in the reply/u,
    /write only `parts\.json`, files in `pages\/start\/`/u,
    /follows the reply rules at the top/u,
  ])
    assert.match(rules, rule);
  for (const refused of [
    /never `?vw/u,
    /width `@media`/u,
    /@container/u,
    /No script, img/u,
    /No `url\(\)`/u,
    /Only these at-rules/u,
    /uses only these elements/u,
    /`href` is `#`/u,
    /`layoutCss`/u,
  ])
    assert.doesNotMatch(start, refused);
});

test('the start page prompt and the worker brief say how to declare a device-only node, and the review lists them', () => {
  const brief = [{ id: 'a', name: 'A', direction: 'd', recommended: true }];
  for (const prompt of [instructionsOf(false), workerPromptOf(brief[0], brief, '/nonexistent')]) {
    assert.match(prompt, /data-only="phone"` or `data-only="desktop"/u);
    assert.match(prompt, /one node restyled by CSS/u);
  }
  const review = repairPromptOf([], {
    shots: [{ device: 'phone', path: '/x.png', width: 390, height: 844 }],
    files: 'f',
    only: { phone: ['Leiste', 'form.suche'], desktop: [] },
  });
  assert.match(review, /Nur Mobil: Leiste, form\.suche\. Nur Desktop: keins\./u);
});

test('the start page prompt draws an Angular template with Tailwind, Studio elements and refusals fixed before done', () => {
  const prompt = instructionsOf(false);
  const start = prompt.slice(prompt.indexOf('## Start page'), prompt.indexOf('### Changes to the page'));

  assert.match(start, /an Angular template/u);
  assert.doesNotMatch(start, /any HTML/u);
  assert.match(start, /Styling is Tailwind utilities: layout, grid, position, size, type/u);
  assert.match(start, /only what utilities cannot say/u);
  assert.match(start, /No preflight, browser defaults apply/u);
  assert.match(start, /No Tailwind colour name exists/u);
  assert.doesNotMatch(start, /any CSS|\.leiste \{|your own media query/u);
  assert.match(start, /var\(--et-tone-fill-rest\)/u);
  for (const tag of ['studio-part', 'studio-logo', 'studio-icon', 'studio-media', 'studio-repeat', 'studio-field'])
    assert.match(start, new RegExp(`^- \`<${tag}[ >]`, 'mu'));
  assert.match(start, /never hand-build a\s+control an SDK part covers/u);
  assert.match(start, /\| assetUrl/u);
  assert.match(start, /fix every one before you end the turn/u);
});

test('a variant session knows the record of an SDK part and may write it, and no sentence prefers its own markup', () => {
  const brief = [{ id: 'a', name: 'A', direction: 'd', recommended: true }];
  const worker = workerPromptOf(brief[0], brief, '/nonexistent');
  assert.match(worker, /`pages\/start\/layouts-round-1\/parts\/a\.json`/u);
  assert.match(worker, /`pages\/start\/layouts-round-1\/data\/a\.json`/u);
  const prompt = instructionsOf(false);
  assert.equal(prompt.split('{ "parts": { "<id>": { "name"').length, 2, 'the record format stands once');
  assert.equal(prompt.split('"rows": [{ "<feld>": "<Text>" }]').length, 2, 'the data set format stands once');
  assert.match(prompt, /A field listed in `images` holds each row's own picture id/u);
  assert.match(prompt, /at most 100\) for THIS/u);
  assert.doesNotMatch(prompt, /plain markup is fine too|may build its own anatomy/u);
  assert.match(prompt, /own anatomy in plain markup only where none does/u);
});

test('the prompt names one page format, files: no section markup in JSON and no page.json to read sections from', () => {
  const prompt = instructionsOf(false).replace(/\s+/gu, ' ');

  assert.doesNotMatch(prompt, /JSON sections|"sections":|"html":|"css":|`section\.html`/u);
  assert.doesNotMatch(prompt, /Read `page\.json`|writes `page\.json`|layoutCss|on a split page/iu);
  const changes = prompt.slice(prompt.indexOf('### Changes to the page'), prompt.indexOf('## Further pages'));
  for (const file of ['json', 'html', 'css', 'component.ts'])
    assert.equal(changes.split(`- \`<alternative id>.${file}\`:`).length, 2, file);
});

test('the prompt says what the checks take: a part round may leave inputs out, a picture may be bound', () => {
  const prompt = instructionsOf(false).replace(/\s+/gu, ' ');

  assert.doesNotMatch(prompt, /always has both keys/u);
  assert.match(prompt, /An input or variable you leave out goes back to the SDK default/u);
  assert.match(prompt, /`studio-media` also takes `\[asset\]` and `\[label\]`/u);
});
