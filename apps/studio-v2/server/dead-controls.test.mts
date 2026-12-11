import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { deadControlsOf } from './dead-controls.mts';
import { type DirectionFacts, type PassFacts, READY_CHECKS, runReadyChecks } from './ready-checks.mts';

const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, '__fixtures__', `${name}.direction.component.ts.txt`), 'utf8');

const SITE_HEADER = fixture('site-header');
const MAP_CONSENT = fixture('map-consent');

const directionOf = (source: string): DirectionFacts => ({
  key: 'a',
  where: 'sketch/a/direction.component.ts',
  source,
  css: [],
  typeError: undefined,
  templateErrors: [],
  unusedImports: [],
  layout: [],
  switchFailures: [],
  switchKeys: [],
  tokens: { undefinedVars: [], channelVars: [] },
});

const passOf = (part: string, overrides: Partial<PassFacts> = {}): PassFacts => ({
  mergedParts: [],
  productHasSpacing: true,
  productHasTheme: true,
  piece: null,
  part,
  subSketch: null,
  ...overrides,
});

const blocksOf = (source: string, part: string, overrides: Partial<PassFacts> = {}) =>
  runReadyChecks(
    [directionOf(source)],
    passOf(part, overrides),
    READY_CHECKS.filter(({ id }) => id === 'dead-control'),
  )
    .filter(({ severity }) => severity === 'block')
    .map(({ message }) => message);

const partOf = (template: string, body = '', after = '') =>
  `@Component({ selector: 'et-x', template: \`${template}\` })\nexport class X {${body}}\n${after}`;

const labelsOf = (source: string) => deadControlsOf(source).map(({ label }) => label);

test('ready refuses the real site-header: the menu button opens nothing', () => {
  assert.deepEqual(blocksOf(SITE_HEADER, 'components/site-header'), [
    'Richtung a: „Menü öffnen“ (Z. 26) hat kein Ziel - gib ihm einen Link (href, routerLink), einen Zustand ' +
      '((click) setzt ein Signal, das die Vorlage liest), ein Ereignis nach außen ((click)="x.emit()") oder ' +
      'data-et-action="opens:<teil>". Verdrahtet erst die App den Klick: export const consumerAction = \'<Grund>\'.',
  ]);
});

test('ready refuses the real map-consent and names the loading, loaded and error states', () => {
  const [message, ...rest] = blocksOf(MAP_CONSENT, 'components/map-consent');

  assert.equal(rest.length, 0);
  assert.match(message ?? '', /^Richtung a: „Karte laden“ \(Z\. 15\) hat kein Ziel/u);
  assert.match(message ?? '', /braucht die Zustände lädt, geladen, Fehler/u);
});

test('the site-header passes once the menu button sets a state the template reads', () => {
  const fixed = SITE_HEADER.replace(
    '<button et-icon-button type="button" aria-label="Menü öffnen">',
    '<button et-icon-button type="button" aria-label="Menü öffnen" (click)="menuOpen.set(true)">',
  ).replace(
    '</span>\n    </div>\n  `',
    '</span>\n    </div>\n    @if (menuOpen()) { <nav class="mobile"></nav> }\n  `',
  );

  assert.deepEqual(blocksOf(fixed, 'components/site-header'), []);
});

test('the map-consent passes once its button starts loading and the part draws loading, loaded and error', () => {
  const fixed =
    MAP_CONSENT.replace('type="button">Karte laden', 'type="button" (click)="load.emit()">Karte laden') +
    "\nexport const switches = { map: ['consent', 'loading', 'loaded', 'error'] } as const;\n";

  assert.deepEqual(blocksOf(fixed, 'components/map-consent'), []);
});

test('only an async control without all three states names the missing ones', () => {
  const partly = partOf(
    `<button type="button" (click)="save.emit()">Speichern</button>`,
    '',
    "export const switches = { state: ['idle', 'saving'] } as const;\n",
  );

  assert.deepEqual(
    deadControlsOf(partly).map(({ missingAsyncStates }) => missingAsyncStates),
    [['geladen', 'Fehler']],
  );
  assert.deepEqual(labelsOf(partOf(`<button type="button" (click)="open.emit()">Mehr</button>`)), []);
});

test('links, handlers, forms, SDK triggers, native commands and disabled controls have a target', () => {
  const source = partOf(`
    <a href="/kontakt">Kontakt</a>
    <a routerLink="/preise">Preise</a>
    <a [href]="item.href">Item</a>
    <button type="button" (click)="picked.emit(1)">Wählen</button>
    <button type="button" [etMenuTrigger]="menu">Menü</button>
    <button type="button" etOverlayClose>Schließen</button>
    <button type="button" popovertarget="tip">Info</button>
    <button type="button" disabled>Aus</button>
    <form (ngSubmit)="next()"><button>Weiter</button></form>
    <details><summary>Frage</summary></details>
    <et-chip>SDK</et-chip>
  `);

  assert.deepEqual(labelsOf(source), []);
});

test('an empty link, a bare role control and a handler that only prevents the default are dead', () => {
  const source = partOf(`
    <a href="#">Leer</a>
    <a class="more">Mehr</a>
    <div role="tab">Tab</div>
    <button type="button" (click)="$event.preventDefault()">Nichts</button>
    <form><button>Senden</button></form>
    <div tabindex="0">Region</div>
  `);

  assert.deepEqual(labelsOf(source), ['Leer', 'Mehr', 'Tab', 'Nichts', 'Senden']);
});

test('a handler that sets a signal nothing reads is dead, one read anywhere in the part is not', () => {
  const unread = partOf(`<button type="button" (click)="open.set(true)">Öffnen</button>`, ' open = signal(false);');
  const read = partOf(
    `<button type="button" (click)="open.set(true)">Öffnen</button>`,
    ' open = signal(false); label = computed(() => (this.open() ? "a" : "b"));',
  );

  assert.deepEqual(
    deadControlsOf(unread).map(({ problem }) => problem),
    ['setzt open, liest es aber nirgends'],
  );
  assert.deepEqual(labelsOf(read), []);
});

test('data-et-action keeps the v1 vocabulary and checks a named state against the switches', () => {
  const switches = "export const switches = { menu: ['closed', 'open'] } as const;\n";
  const known = partOf(
    `<button data-et-action="open">a</button><button data-et-action="opens:components/menu">b</button>` +
      `<button data-et-action="emit:picked">c</button>`,
    '',
    switches,
  );
  const unknown = partOf(`<button data-et-action="expanded">a</button>`, '', switches);

  assert.deepEqual(labelsOf(known), []);
  assert.deepEqual(
    deadControlsOf(unknown).map(({ problem }) => problem),
    ['data-et-action="expanded" nennt den Zustand expanded, den kein Schalter (export const switches) hat'],
  );
});

test('a part whose consumer wires the click, a foundation specimen and an SDK part are not checked', () => {
  const dead = partOf(`<button et-button type="button">Film ansehen</button>`);

  assert.deepEqual(deadControlsOf(`${dead}export const consumerAction = 'Die App setzt das Ziel.';\n`), []);
  assert.equal(deadControlsOf(`${dead}export const consumerAction = '';\n`).length, 1);
  assert.deepEqual(blocksOf(dead, 'foundations/colors'), []);
  assert.deepEqual(blocksOf(dead, 'components/button', { isSdk: true }), []);
  assert.equal(blocksOf(dead, 'pages/home').length, 1);
  assert.equal(blocksOf(dead, 'elements/card').length, 1);
});
