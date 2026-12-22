import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameIdsOf, furtherPageFilesOf } from './further-page.mjs';

const SHOP = {
  html: `@let q = filterElement.q();
<header studio-element-kopf data-section="kopf" [laden]="laden" [suche]="q" (menue)="oeffne()" [anzahl]="anzahl()"></header>
<main class="spalten"><aside studio-element-seite data-section="seite" [offen]="offen()"></aside>
<section studio-element-filter #filterElement data-section="filter"></section><h2 class="titel">Neu</h2><div class="paar"><section studio-element-regal data-section="regal" [sorten]="sorten"></section></div></main>
<footer studio-element-fuss data-section="fuss"></footer>`,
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
<section data-area="top" data-section="banner"></section>
<nav data-area="main" data-section="tabelle"></nav>
<nav studio-element-leiste data-section="leiste" [aktiv]="1"></nav>`,
  css: 'nav { position: fixed; }',
  source: 'export class Seite {}',
};
const CONTENT = { html: '<section data-section="team">Team</section>\n', css: '.team { color: blue; }', source: null };

test('the frame is what names another area than main, else a header, footer, nav or aside', () => {
  assert.deepEqual(frameIdsOf(SHOP.html), ['kopf', 'seite', 'fuss']);
  assert.deepEqual(frameIdsOf(CLUB.html), ['banner', 'leiste']);
});

test('a further page holds its content where the start page had its own, the frame stays as written', () => {
  const bausteine = [{ className: 'DesignShopElementRegal', attribute: 'studio-element-regal' }];
  const { html, css, source } = furtherPageFilesOf({ start: SHOP, content: CONTENT, bausteine });
  assert.equal(
    html.replace(/\s+/gu, ' ').trim(),
    '<header studio-element-kopf data-section="kopf" [laden]="laden" (menue)="oeffne()" ></header> <main class="spalten"><aside studio-element-seite data-section="seite" [offen]="offen()"></aside> <section data-section="team">Team</section></main> <footer studio-element-fuss data-section="fuss"></footer>',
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
    '<section data-section="team">Team</section> <section data-area="top" data-section="banner"></section> <nav studio-element-leiste data-section="leiste" [aktiv]="1"></nav>',
  );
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
