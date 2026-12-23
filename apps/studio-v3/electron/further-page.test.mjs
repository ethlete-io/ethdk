import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameIdsOf, furtherPageFilesOf } from './further-page.mjs';

const SHOP = {
  html: `@let q = filterElement.q();
<header studio-element-kopf data-section="kopf" data-shared [laden]="laden" [suche]="q" (menue)="oeffne()" [anzahl]="anzahl()"></header>
<main class="spalten"><aside studio-element-seite data-section="seite" data-shared [offen]="offen()"></aside>
<section studio-element-filter #filterElement data-section="filter"></section><h2 class="titel">Neu</h2><div class="paar"><section studio-element-regal data-section="regal" [sorten]="sorten"></section></div></main>
<footer studio-element-fuss data-section="fuss" data-shared></footer>`,
  css: 'body { margin: 0; } .spalten { display: grid; } .paar, footer:hover { gap: 4px; } @media (max-width: 600px) { .titel { color: red; } } @keyframes auf { from { opacity: 0; } }',
  source: `import { helfer } from './helfer';
import { fern } from './fern';
export class Seite {
  laden = NAME; sorten = [fern]; offen = signal(false);
  regal = viewChild.required(DesignShopElementRegal);
  anzahl = computed(() => this.regal().anzahl());
  oeffne() { this.offen.set(helfer()); }
  constructor() { const art = 1; const rest = 2; effect(() => log(art, this.offen())); effect(() => this.sorten); }
}
const NAME = 'Nord'; const ALT = 'Alt';`,
};
const CLUB = {
  html: `<section data-section="spieltag"></section>
<section data-shared data-section="banner"></section>
<nav data-section="tabelle"></nav>
<nav studio-element-leiste data-section="leiste" data-shared [aktiv]="1"></nav>`,
  css: 'nav { position: fixed; }',
  source: 'export class Seite {}',
};
const CONTENT = { html: '<section data-section="team">Team</section>\n', css: '.team { color: blue; }', source: null };

test('the frame is what the agent marked as shared, whatever its tag', () => {
  assert.deepEqual(frameIdsOf(SHOP.html), ['kopf', 'seite', 'fuss']);
  assert.deepEqual(frameIdsOf(CLUB.html), ['banner', 'leiste']);
  const start = `<div data-section="leiste" data-shared></div>
<header data-section="begruessung"></header>
<aside data-section="filter"></aside>`;
  assert.deepEqual(frameIdsOf(start), ['leiste']);
  const { html } = furtherPageFilesOf({ start: { ...CLUB, html: start }, content: CONTENT });
  assert.match(html, /data-section="leiste"/u);
  assert.doesNotMatch(html, /begruessung|filter/u);
});

test('a page without a mark shares nothing', () => {
  const start =
    '<header data-section="kopf"></header><nav data-section="wege"></nav><footer data-section="fuss"></footer>';
  assert.deepEqual(frameIdsOf(start), []);
  const { html } = furtherPageFilesOf({ start: { ...CLUB, html: start }, content: CONTENT });
  assert.doesNotMatch(html, /kopf|wege|fuss/u);
});

test('a further page holds its content where the start page had its own, the frame stays as written', () => {
  const bausteine = [{ className: 'DesignShopElementRegal', attribute: 'studio-element-regal' }];
  const { html, css, source } = furtherPageFilesOf({ start: SHOP, content: CONTENT, bausteine });
  assert.equal(
    html.replace(/\s+/gu, ' ').trim(),
    '<header studio-element-kopf data-section="kopf" data-shared [laden]="laden" (menue)="oeffne()" ></header> <main class="spalten"><aside studio-element-seite data-section="seite" data-shared [offen]="offen()"></aside> <section data-section="team">Team</section></main> <footer studio-element-fuss data-section="fuss" data-shared></footer>',
  );
  assert.match(css, /body \{.*\.spalten \{.*footer:hover \{.*@keyframes auf \{ from .*\.team \{/su);
  assert.doesNotMatch(css, /paar|titel|@media/u);
  assert.match(source, /import \{ helfer \} from '\.\.\/start\/helfer';/u);
  assert.match(source, /laden = NAME;.*offen = signal.*oeffne\(\).*const art = 1;.*log\(art.*const NAME = 'Nord'/su);
  assert.doesNotMatch(source, /fern|sorten|anzahl|regal|rest|ALT\b/u);
});

test('two content sections beside frame sections on the page itself make room for one content', () => {
  const { html } = furtherPageFilesOf({ start: CLUB, content: CONTENT });
  assert.equal(
    html.replace(/\s+/gu, ' ').trim(),
    '<section data-section="team">Team</section> <section data-shared data-section="banner"></section> <nav studio-element-leiste data-section="leiste" data-shared [aktiv]="1"></nav>',
  );
});

const furtherOf = (html, content, without) =>
  furtherPageFilesOf({
    start: { html, css: '', source: 'export class Seite {}' },
    content: { html: content, css: '', source: null },
    without,
  })
    .html.replace(/\s+/gu, ' ')
    .trim();

const TWO = '<section data-section="a">A</section>\n<section data-section="b">B</section>';

test('a wrapper of the content with no shared part in it does not go along', () => {
  const html = `<header data-section="kopf" data-shared></header>
<main class="zweispaltig"><aside data-section="filter"></aside><section data-section="regal"></section></main>
<footer data-section="fuss" data-shared></footer>`;
  assert.equal(
    furtherOf(html, TWO),
    `<header data-section="kopf" data-shared></header> ${TWO.replace('\n', ' ')} <footer data-section="fuss" data-shared></footer>`,
  );
});

test('beside a shared part the content stays together in the one place the start page had for it', () => {
  const html = `<div class="werkzeug"><aside data-section="wege" data-shared></aside>
<div class="arbeit"><section data-section="liste"></section><section data-section="notiz"></section></div></div>`;
  assert.equal(
    furtherOf(html, TWO),
    `<div class="werkzeug"><aside data-section="wege" data-shared></aside> <div>${TWO.replace('\n', ' ')}</div></div>`,
  );
  assert.equal(
    furtherOf(html, '<section data-section="a">A</section>'),
    '<div class="werkzeug"><aside data-section="wege" data-shared></aside> <section data-section="a">A</section></div>',
  );
  assert.equal(furtherOf(html, TWO, ['wege']), TWO.replace('\n', ' '));
});

test('`without` leaves a frame section out, with what only it needs', () => {
  const { html, source } = furtherPageFilesOf({ start: SHOP, content: CONTENT, without: ['kopf', 'fuss'] });
  assert.doesNotMatch(html, /header|footer/u);
  assert.match(html, /<aside/u);
  assert.doesNotMatch(source, /laden|oeffne|NAME/u);
});

test('the content brings its own class; a name the frame already has is refused', () => {
  const content = (body) => ({ ...CONTENT, source: `export class Inhalt { ${body} }` });
  assert.match(
    furtherPageFilesOf({ start: SHOP, content: content('leute = [1];') }).source,
    /offen = .*leute = \[1\];/su,
  );
  assert.throws(() => furtherPageFilesOf({ start: SHOP, content: content('offen = 3;') }), /"offen" gibt es schon/u);
});

const keptOn = (body, css) =>
  furtherPageFilesOf({
    start: {
      html: '<header data-section="top" data-shared></header>\n<section data-section="old"></section>',
      css,
      source: 'export class Seite {}',
    },
    content: { html: `<main>${body}</main>`, css: '', source: null },
  }).css;

const BODY = `<section class="a" data-section="one" data-rule="a > b + c"><h2>Titel</h2><p>Text</p></section>
<section data-section="two"></section>`;

test('a rule of the start page stays for every way a combinator is written', () => {
  for (const selector of [
    'main > section',
    'main>section',
    'main >section',
    'header + *',
    'header+*',
    'header + main',
    'header ~ main',
    'header~main',
    'main section h2',
    'main > section > h2 + p',
    'h2~p',
    'main > :not(.b)',
    'header + *::after',
    'main > ::before',
    ':is(main > section) > h2',
    'main:has(> section)',
    'main:has(>section) h2',
    'main:not(:has(> aside)) > section',
    '[data-rule="a > b + c"] > h2',
    "[data-rule='a > b + c']>h2",
    '[data-rule~=">"] > p',
    'main >\n  section',
  ]) {
    const css = `${selector} { gap: 0; }`;
    assert.equal(keptOn(BODY, css), css);
  }
});

test('a rule with a combinator that matches nothing on the further page is left out', () => {
  for (const selector of ['main > h2', 'section + header', 'h2 ~ section', 'p+h2', '[data-rule="x > y"] > h2']) {
    assert.equal(keptOn(BODY, `${selector} { gap: 0; }`), '', selector);
  }
});

test('a selector list, a media rule and a nested rule keep what can match', () => {
  assert.equal(keptOn(BODY, 'main > h2, header + main { gap: 0; }'), 'header + main { gap: 0; }');
  const media = '@media (max-width: 600px) { main > section { gap: 0; } }';
  assert.equal(keptOn(BODY, media), media);
  const nested = 'main > section { & + section { gap: 0; } @media print { & > h2 { gap: 0; } } }';
  assert.equal(keptOn(BODY, nested), nested);
});

test('a component element written as closed, or a container that renders no element, does not hide a rule', () => {
  const css = 'main > section { gap: 0; }';
  assert.equal(keptOn('<app-mark [name]="a > b" /><section data-section="one"></section>', css), css);
  assert.equal(keptOn('<ng-container><section data-section="one"></section></ng-container>', css), css);
  assert.equal(keptOn('<ng-template><section data-section="one"></section></ng-template>', css), css);
});
