import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALLOWED_ATTRIBUTES } from '../src/app/free-section.ts';
import { instructionsOf, pageInstructionsOf } from './agent-process.mjs';
import { workerPromptOf } from './layout-fan-out.mjs';
import { repairPromptOf } from './round-look.mjs';

test('neither a page draft nor a section round sets a phone default', () => {
  const prompt = instructionsOf(false);
  const changes = prompt.indexOf('### Changes to the page');

  assert.doesNotMatch(prompt.slice(prompt.indexOf('## Start page'), changes), /one-handed|bottom bar|page squeezed/u);
  assert.doesNotMatch(prompt, /one-handed|smallest part/u);
  assert.match(prompt, /section by section: list what each section needs, decide what it is on the phone,\s+and take/u);
});

test('the worker brief and the looks hold no list of taste rules, and a look names what to see without calling it a fault', () => {
  const brief = [{ id: 'a', name: 'A', direction: 'd', recommended: true }];
  const look = repairPromptOf([], {
    shots: [{ device: 'phone', path: '/x.png', width: 390, height: 844 }],
    files: 'f',
  });

  assert.doesNotMatch(workerPromptOf(brief[0], brief, '/nonexistent'), /bottom bar|squeezed|first screen/u);
  assert.match(
    look,
    /je als ganze Seite: führt, was die Person laut Brief zuerst braucht, was trägt jede Fläche, wo ruht die Seite, was wiederholt sich\? Überarbeite sie, wenn du sie besser machen kannst, und behebe, was kaputt ist, sonst behalte sie\./u,
  );
  assert.doesNotMatch(look, /einhändig|Hierarchie|Verbessere das/u);
});

test('every session that draws a page builds nothing that is found only by chance, also what no wish asked for', () => {
  for (const sdkBase of [true, false])
    for (const prompt of [pageInstructionsOf(sdkBase), instructionsOf(sdkBase, 'startseite')])
      assert.match(
        prompt.replace(/\s+/gu, ' '),
        /Build nothing the person finds only by chance, for a wish or not: its control, even if it opens here, is such a link until they ask/u,
      );
});

test('every rule for page files stands under „Start page“, and none contradicts the free page', () => {
  const prompt = instructionsOf(false);
  const start = prompt
    .slice(prompt.indexOf('## Start page'), prompt.indexOf('### Changes to the page'))
    .replace(/\s+/gu, ' ');
  const [rules, parts, ...more] = start.split(' ### SDK parts ');

  assert.doesNotMatch(prompt, /### Section format/u);
  assert.equal(more.length, 0);
  assert.match(parts, /no SDK base: build its controls from native HTML/u);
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
    /never one fixed `asset` for all rows/u,
    /`fit="contain"` shows a picture whole/u,
    /comes from a field: `\[attr\.data-row\]="one\.<feld>"`/u,
    /The person edits the rows in Teile under „Daten“/u,
    /`position: fixed` pins to the frame/u,
    /`var\(--material-surface\)`, `var\(--material-blur\)`, `var\(--material-edge\)`/u,
    /never invent a product fact/u,
    /write only files in `pages\/start\/`/u,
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

test('the start page prompt says how to declare a device-only node, and the review lists them', () => {
  const prompt = instructionsOf(false);
  assert.match(prompt, /data-only="phone"` or `data-only="desktop"/u);
  assert.match(prompt, /one node restyled by CSS/u);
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
  assert.match(start, /Styling is Tailwind utilities/u);
  assert.match(start, /only what utilities cannot say/u);
  assert.match(start, /No preflight, browser defaults apply/u);
  assert.match(start, /No Tailwind colour name exists/u);
  assert.doesNotMatch(start, /any CSS|\.leiste \{|your own media query/u);
  assert.match(start, /var\(--et-tone-fill-rest\)/u);
  for (const tag of ['studio-logo', 'studio-icon', 'studio-media'])
    assert.match(start, new RegExp(`^- \`<${tag}[ >]`, 'mu'));
  assert.match(start, /\| assetUrl/u);
  assert.match(start, /fix every one before you end the turn/u);
});

test('a variant session may write its data sets, and no sentence prefers its own markup', () => {
  const brief = [{ id: 'a', name: 'A', direction: 'd', recommended: true }];
  const worker = workerPromptOf(brief[0], brief, '/nonexistent');
  assert.match(worker, /`pages\/start\/layouts-round-1\/data\/a\.json`/u);
  assert.match(worker, /`pages\/start\/layouts-round-1\/a\.component\.ts`/u);
  const prompt = instructionsOf(false);
  assert.equal(prompt.split('"rows": [{ "<feld>": "<Text>" }]').length, 2, 'the data set format stands once');
  assert.match(prompt, /A field listed in `images` holds each row's own picture id/u);
  assert.match(prompt, /at most 100\) for THIS/u);
  assert.doesNotMatch(prompt, /plain markup is fine too|may build its own anatomy/u);
  assert.equal(
    instructionsOf(true).split(/never\s+rebuild\s+its\s+behaviour/u).length,
    2,
    'the SDK part line stands once',
  );
});

test('the prompt names one page format, files: no section markup in JSON and no page.json to read sections from', () => {
  const prompt = instructionsOf(false).replace(/\s+/gu, ' ');

  assert.doesNotMatch(prompt, /JSON sections|"sections":|"html":|"css":|`section\.html`/u);
  assert.doesNotMatch(prompt, /Read `page\.json`|writes `page\.json`|layoutCss|on a split page/iu);
  const changes = prompt.slice(prompt.indexOf('### Changes to the page'), prompt.indexOf('## Further pages'));
  for (const file of ['json', 'html', 'css', 'component.ts'])
    assert.equal(changes.split(`- \`<alternative id>.${file}\`:`).length, 2, file);
});

test('the prompt says a picture may be bound', () => {
  const prompt = instructionsOf(false).replace(/\s+/gu, ' ');

  assert.match(prompt, /`studio-media` takes `\[asset\]` and `\[label\]`/u);
});

test('a session that only draws a page gets the page sections of the prompt, each word of them from the whole prompt', () => {
  const whole = instructionsOf(true);
  const page = pageInstructionsOf(true);

  for (const paragraph of page.split('\n\n')) assert.ok(whole.includes(paragraph.trim()), paragraph.slice(0, 80));
  for (const needed of [
    /an Angular template/u,
    /"rows": \[\{/u,
    /`<studio-media kind="image"/u,
    /`<studio-icon name="<name>">` shows/u,
    /assets\/images\.json/u,
    /data-only="phone"/u,
    /is a refusal/u,
    /--et-tone-fill-rest/u,
    /- carousel: /u,
    /sdk-theming/u,
  ])
    assert.match(page, needed);
  assert.doesNotMatch(
    page,
    /questions\.json|brief\.json|"replies"|-round-|elements\/|components\/|CONTRAST:|Start page|Further pages|Changes to the page|<!-- block:/u,
  );
  assert.doesNotMatch(pageInstructionsOf(false), /sdk-theming/u);
});
