import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { type DirectionFacts, READY_CHECKS, runReadyChecks } from './ready-checks.mts';

const directionOf = (key: string, overrides: Partial<DirectionFacts> = {}): DirectionFacts => ({
  key,
  where: `sketch/${key}/direction.component.ts`,
  source: '',
  css: [],
  typeError: undefined,
  templateErrors: [],
  layout: [],
  switchFailures: [],
  switchKeys: [],
  tokens: { undefinedVars: [], channelVars: [] },
  ...overrides,
});

test('the runner lists each direction with its checks in order', () => {
  const reasons = runReadyChecks(
    [
      directionOf('a', {
        layout: [{ kind: 'cut', label: 'Titel' }],
        typeError: 'TS2322',
        css: [':host { color: #ff0000; }'],
      }),
      directionOf('b', { tokens: { undefinedVars: [], channelVars: ['--et-surface-background'] } }),
    ],
    { mergedParts: [], productHasTheme: true, piece: null, subSketch: null },
  );

  assert.deepEqual(
    reasons.map(({ message }) => message),
    [
      'Richtung a: Typfehler TS2322',
      'Richtung a: im Studio abgeschnitten: Titel - gib dem Inhalt Platz.',
      'Richtung a: feste Farben #ff0000 - nimm Theme-Tokens.',
      'Richtung b: --et-surface-background in sketch/b/direction.component.ts sind Farbkanäle - nur in rgb(var(...)).',
    ],
  );
});

test('a cut element blocks while shortened or spilling text only hints', () => {
  const findings = runReadyChecks(
    [
      directionOf('a', {
        layout: [
          { kind: 'cut', label: 'p "Unten"' },
          { kind: 'ellipsis', label: 'span "Ein sehr langer Titel"' },
          { kind: 'spill', label: 'p "Beschreibung"' },
        ],
      }),
    ],
    { mergedParts: [], productHasTheme: true, piece: null, subSketch: null },
  );

  assert.deepEqual(findings, [
    { message: 'Richtung a: im Studio abgeschnitten: p "Unten" - gib dem Inhalt Platz.', severity: 'block' },
    { message: 'Richtung a: mit … gekürzt: span "Ein sehr langer Titel"', severity: 'hint' },
    { message: 'Richtung a: Text läuft über die eigene Box: p "Beschreibung"', severity: 'hint' },
  ]);
});

test('a required input of the rendered piece that no switch sets blocks ready, naming the piece, input and fix', () => {
  const source = [
    "@Component({ selector: 'et-poster-card', template: '' })",
    'export class PosterCard {',
    '  readonly title = input.required<string>();',
    '  public year = input.required<number>();',
    "  readonly size = input<'s' | 'l'>('s');",
    '}',
  ].join('\n');
  const findingsOf = (switchKeys: string[], piece: string | null) =>
    runReadyChecks([directionOf('a', { source, switchKeys })], {
      mergedParts: [],
      productHasTheme: true,
      piece,
      subSketch: null,
    });

  assert.deepEqual(findingsOf(['year'], 'PosterCard'), [
    {
      message:
        'Richtung a: PosterCard braucht title, kein Schalter setzt es - allein zeigt die Zelle einen Fehler. ' +
        'Gib title einen Standardwert oder einen Schalter.',
      severity: 'block',
    },
  ]);
  assert.deepEqual(findingsOf(['title', 'year'], 'PosterCard'), []);
  assert.deepEqual(findingsOf([], null), []);
});

test('a clean direction passes every check', () => {
  assert.deepEqual(
    runReadyChecks([directionOf('a')], { mergedParts: [], productHasTheme: true, piece: null, subSketch: null }),
    [],
  );
});

test('every ready check has its own id', () => {
  const ids = READY_CHECKS.map(({ id }) => id);

  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 13);
});

test('an et-input bound to a date type names the lookup for a date field', () => {
  const [finding] = runReadyChecks(
    [
      directionOf('e', {
        templateErrors: [`in Zeile 10: Type '"date"' is not assignable to type 'InputType'.`],
      }),
    ],
    { mergedParts: [], productHasTheme: true, piece: null, subSketch: null },
  );

  assert.match(finding?.message ?? '', /et-input nimmt nur Texttypen .* lookup date/u);
});

test('a repeated plain block that is no piece is a sub-sketch candidate hint', () => {
  const source = [
    '@Component({',
    "  selector: 'et-direction',",
    '  template: `',
    '    <header class="top"><h1>Start</h1><nav>x</nav></header>',
    '    @for (film of films; track film.id) {',
    '      <article class="film-tile"><img alt="" /><h2>{{ film.title }}</h2></article>',
    '    }',
    '    <div class="stat"><b>1</b><span>a</span></div>',
    '    <div class="stat"><b>2</b><span>b</span></div>',
    '    <div class="note"><b>3</b></div>',
    '    <section class="rail"><et-header /><et-footer /></section>',
    '  `,',
    '})',
    'export default class Direction {}',
  ].join('\n');
  const messagesOf = (subSketch: { sketch: string; isPage: boolean; known: ReadonlySet<string> } | null) =>
    runReadyChecks([directionOf('a', { source })], {
      mergedParts: [],
      productHasTheme: true,
      piece: null,
      subSketch,
    }).map(({ message, severity }) => `${severity}: ${message}`);

  assert.deepEqual(messagesOf({ sketch: 'pages-start', isPage: true, known: new Set(['stat']) }), [
    'hint: Richtung a: .film-tile wiederholt sich (@for) und ist kein Stück - Kandidat für eine Unterskizze: ' +
      'nimm <elements|components>/film-tile in ready --blocks auf.',
  ]);
  assert.deepEqual(messagesOf({ sketch: 'components-hero', isPage: false, known: new Set() }), [
    'hint: Richtung a: .film-tile wiederholt sich (@for) und ist kein Stück - Kandidat für eine Unterskizze: ' +
      'create --parent components-hero --layer <elements|components> --name film-tile, dann importiere sein Stück.',
    'hint: Richtung a: .stat wiederholt sich (2×) und ist kein Stück - Kandidat für eine Unterskizze: ' +
      'create --parent components-hero --layer <elements|components> --name stat, dann importiere sein Stück.',
  ]);
  assert.deepEqual(messagesOf(null), []);
});

test('a repeated piece already drawn in a merged part names the create command with one direction', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ready-checks-'));
  const topic = ".topic { font: 400 1.3rem 'Ibm Plex Mono', monospace; color: var(--et-surface-color-subtle-solid); }";
  const componentOf = (template: string, styles: string) =>
    `@Component({ selector: 'et-x', template: \`${template}\`, styles: \`${styles}\` })\nexport class X {}\n`;

  try {
    const file = join(dir, 'components-post-card.ts');
    writeFileSync(file, componentOf('<span class="topic">{{ t }}</span>', topic));
    const [finding] = runReadyChecks(
      [directionOf('a', { source: componentOf('<span class="topic">CSS</span>', topic) })],
      {
        mergedParts: [{ part: 'components/post-card', file, importPath: '@design/components/post-card', exports: [] }],
        productHasTheme: true,
        piece: null,
        subSketch: null,
      },
    );

    assert.match(finding?.message ?? '', /create --product <product> --layer elements --name topic --directions a/u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
