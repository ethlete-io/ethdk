import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { contrastLabelOf, lowContrastOf, type Rgba } from '../src/app/text-contrast.mts';
import { type DirectionFacts, type PassFacts, READY_CHECKS, runReadyChecks } from './ready-checks.mts';

const directionOf = (key: string, overrides: Partial<DirectionFacts> = {}): DirectionFacts => ({
  key,
  where: `sketch/${key}/direction.component.ts`,
  source: '',
  css: [],
  typeError: undefined,
  templateErrors: [],
  unusedImports: [],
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
    { mergedParts: [], productHasSpacing: true, productHasTheme: true, piece: null, subSketch: null },
  );

  assert.deepEqual(
    reasons.map(({ message }) => message),
    [
      'Richtung a: Typfehler TS2322',
      'Richtung a: im Studio abgeschnitten: Titel - gib dem Inhalt Platz: verkleinere das Element bei dieser Breite oder lass den abschneidenden Container wachsen.',
      'Richtung a: feste Farben #ff0000 - nimm Theme-Tokens.',
      'Richtung b: --et-surface-background in sketch/b/direction.component.ts sind Farbkanäle - nur in rgb(var(...)).',
    ],
  );
});

test('a cut element blocks while scroll-cut, shortened or spilling text only hints', () => {
  const findings = runReadyChecks(
    [
      directionOf('a', {
        layout: [
          { kind: 'cut', label: 'p "Unten"' },
          { kind: 'scroll', label: 'span.label "Kinderrad"' },
          { kind: 'ellipsis', label: 'span "Kinderrad" → "Kinder…" bei 390px' },
          { kind: 'spill', label: 'p "Beschreibung"' },
        ],
      }),
    ],
    { mergedParts: [], productHasSpacing: true, productHasTheme: true, piece: null, subSketch: null },
  );

  assert.deepEqual(findings, [
    {
      message:
        'Richtung a: im Studio abgeschnitten: p "Unten" - gib dem Inhalt Platz: verkleinere das Element bei dieser Breite oder lass den abschneidenden Container wachsen.',
      severity: 'block',
    },
    {
      message:
        'Richtung a: am Rand eines Scroll-Bereichs angeschnitten, ganz lesbar erst nach Scrollen: span.label "Kinderrad" - so gewollt, wenn der Streifen scrollen soll; sonst gib den Einträgen Platz (Umbruch, kürzere Texte).',
      severity: 'hint',
    },
    {
      message:
        'Richtung a: mit … gekürzt: span "Kinderrad" → "Kinder…" bei 390px - gib dem Label Platz (Umbruch oder breiteres Feld). Bleibt es offen, notiere es vor dem Merge.',
      severity: 'hint',
    },
    { message: 'Richtung a: Text läuft über die eigene Box: p "Beschreibung"', severity: 'hint' },
  ]);
});

test('a neutral placeholder is valid before colours merge and hints after the merge', () => {
  const direction = directionOf('a', {
    css: [':host { color: var(--studio-placeholder-text, var(--et-surface-text)); }'],
    tokens: { undefinedVars: ['--et-surface-text'], channelVars: [] },
  });
  const pass = { mergedParts: [], productHasSpacing: false, productHasTheme: false, piece: null, subSketch: null };
  assert.deepEqual(runReadyChecks([direction], pass), []);
  const [finding, ...other] = runReadyChecks([direction], { ...pass, productHasTheme: true });

  assert.deepEqual(other, []);
  assert.equal(finding?.severity, 'hint');
  assert.match(finding?.message ?? '', /--studio-placeholder-text.*Text/u);

  const bare = directionOf('b', {
    css: [...direction.css, 'span { outline-color: var(--et-surface-text); }'],
    tokens: direction.tokens,
  });
  assert.match(runReadyChecks([bare], pass)[0]?.message ?? '', /--et-surface-text.*nicht definiert/u);
});

test('an undefined token is named with the closest defined token as its replacement', () => {
  const css = ['span { outline-color: var(--et-surface-text-muted); border-color: var(--et-surface-bogus); }'];
  const tokens = {
    undefinedVars: ['--et-surface-text-muted', '--et-surface-bogus'],
    channelVars: [],
    replacements: { '--et-surface-text-muted': '--et-surface-color-muted' },
  };
  const message = runReadyChecks([directionOf('a', { css, tokens })], {
    mergedParts: [],
    productHasSpacing: false,
    productHasTheme: true,
    piece: null,
    subSketch: null,
  })[0]?.message;

  assert.match(message ?? '', /--et-surface-text-muted \(Ersatz: --et-surface-color-muted\), --et-surface-bogus in /u);
});

test('an undefined token in a copied line is a hint that names its replacement', () => {
  const tokens = {
    undefinedVars: [],
    copiedUndefinedVars: ['--et-surface-text-muted'],
    channelVars: [],
    replacements: { '--et-surface-text-muted': '--et-surface-color-muted' },
  };
  const findings = runReadyChecks([directionOf('a', { tokens })], {
    mergedParts: [],
    productHasSpacing: false,
    productHasTheme: true,
    piece: null,
    subSketch: null,
  });

  assert.equal(findings[0]?.severity, 'hint');
  assert.match(
    findings[0]?.message ?? '',
    /--et-surface-text-muted \(Ersatz: --et-surface-color-muted\) in .*kopiert/u,
  );
});

test('the mod-list clipping refusal shows three labels unless ready is verbose', () => {
  const labels = ['img', 'span', 'span', 'a "Preise"', 'a "Modding"', 'a "Kontakt"', 'span "Modding"'];
  const directions = [directionOf('a', { layout: labels.map((label) => ({ kind: 'cut', label })) })];
  const pass = {
    mergedParts: [],
    productHasSpacing: true,
    productHasTheme: true,
    piece: null,
    subSketch: null,
    verbose: false,
  };
  const [compact] = runReadyChecks(directions, pass);
  const verbose = { ...pass, verbose: true };
  const [full] = runReadyChecks(directions, verbose);

  assert.equal(compact?.severity, 'block');
  assert.match(
    compact.message,
    /^Richtung a: im Studio abgeschnitten: img, span \(2x\), a "Preise" \+3 more \(--verbose\) - /u,
  );
  assert.equal(
    full?.message,
    `Richtung a: im Studio abgeschnitten: img, span (2x), a "Preise", a "Modding", a "Kontakt", span "Modding" - gib dem Inhalt Platz: verkleinere das Element bei dieser Breite oder lass den abschneidenden Container wachsen.`,
  );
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
      productHasSpacing: true,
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
    runReadyChecks([directionOf('a')], {
      mergedParts: [],
      productHasSpacing: true,
      productHasTheme: true,
      piece: null,
      subSketch: null,
    }),
    [],
  );
});

test('every ready check has its own id', () => {
  const ids = READY_CHECKS.map(({ id }) => id);

  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 44);
});

test('an et-input bound to a date type names the lookup for a date field', () => {
  const [finding] = runReadyChecks(
    [
      directionOf('e', {
        templateErrors: [`in Zeile 10: Type '"date"' is not assignable to type 'InputType'.`],
      }),
    ],
    { mergedParts: [], productHasSpacing: true, productHasTheme: true, piece: null, subSketch: null },
  );

  assert.match(finding?.message ?? '', /et-input nimmt nur Texttypen .* lookup date/u);
});

test('one candidate hint groups directions and skips classes confined to a non-page piece', () => {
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
    '  styles: `.top, .film-tile, .stat, .own, .shared, .loop { display: block; }`,',
    '})',
    'export default class Direction {}',
  ].join('\n');
  const pieceOf = (name: string, template: string) =>
    `@Component({ template: \`<div class="${name}">${template}</div>\` }) export class ${name} {}`;
  const blockOf = (name: string) => `<div class="${name}"><b>1</b><span>a</span></div>`;
  const pieces = [
    pieceOf('First', blockOf('own') + blockOf('own') + blockOf('shared')),
    pieceOf('Second', blockOf('shared')),
    `@Component({ template: \`@for (x of xs; track x) { ${blockOf('loop')} }\` }) export class Third {}`,
  ].join('\n');
  const messagesOf = (subSketch: { isPage: boolean; known: ReadonlySet<string>; createSub: string } | null) =>
    runReadyChecks([directionOf('a', { source: source + pieces }), directionOf('b', { source })], {
      mergedParts: [],
      productHasSpacing: true,
      productHasTheme: true,
      piece: null,
      subSketch,
    }).map(({ message, severity }) => `${severity}: ${message}`);

  assert.deepEqual(
    messagesOf({
      isPage: true,
      known: new Set(['stat']),
      createSub: 'create --product tomflix --parent pages-start --layer components',
    }),
    [
      'hint: Kandidaten für Unterskizzen: .film-tile (a, b), .own (a), .shared (a), .loop (a)',
      'hint: Eigenes Markup der Seite außerhalb ihrer Teile: .top (a, b: h1 „Start“) - Kandidat für ein eigenes Teil: ' +
        'create --product tomflix --parent pages-start --layer components --name top; passende Teile gehören dort als ' +
        'Unterteile hinein.',
    ],
  );
  assert.deepEqual(
    messagesOf({
      isPage: false,
      known: new Set(),
      createSub: 'create --product tomflix --parent pages-start --layer components',
    }),
    ['hint: Kandidaten für Unterskizzen: .film-tile (a, b), .stat (a, b), .shared (a)'],
  );
  assert.deepEqual(messagesOf(null), []);
});

test('a split page names its own section with headline and phone link as a part candidate', () => {
  const source = [
    '@Component({',
    "  selector: 'et-kontakt',",
    '  template: `',
    '    <et-site-header active="kontakt" />',
    '    <main>',
    '      <header class="intro wrap">',
    '        <span class="eyebrow">Kontakt</span>',
    '        <h1>Ein Anruf genügt.</h1>',
    '        <a class="big-phone" href="tel:+49">0177 1727220</a>',
    '        <p class="lead">Lieber schreiben?</p>',
    '      </header>',
    '      <et-contact-channels />',
    '    </main>',
    '  `,',
    '  styles: `.intro { display: block; }`,',
    '})',
    'export default class Kontakt {}',
  ].join('\n');
  const messagesOf = (isPage: boolean, page = source) =>
    runReadyChecks([directionOf('a', { source: page })], {
      mergedParts: [],
      productHasSpacing: true,
      productHasTheme: true,
      piece: null,
      subSketch: {
        isPage,
        known: new Set(['kontakt']),
        createSub: 'create --product product-a --parent pages-kontakt --layer components',
      },
    }).map(({ message }) => message);

  assert.deepEqual(messagesOf(true), [
    'Eigenes Markup der Seite außerhalb ihrer Teile: .intro (a: h1 „Ein Anruf genügt.“, a „0177 1727220“) - ' +
      'Kandidat für ein eigenes Teil: create --product product-a --parent pages-kontakt --layer components ' +
      '--name intro; passende Teile gehören dort als Unterteile hinein.',
  ]);
  assert.deepEqual(messagesOf(false), []);
  assert.deepEqual(messagesOf(true, source.replace(/<et-[^>]+\/>/gu, '')), [], 'a page with no part yet is not split');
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
        productHasSpacing: true,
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

const PASS = { mergedParts: [], productHasTheme: true, productHasSpacing: true, piece: null, subSketch: null };

const hintsOf = (direction: DirectionFacts, pass = PASS) =>
  runReadyChecks([direction], pass, READY_CHECKS).map(({ message }) => message);

const COLORS = `@Component({
  template: \`
    <div class="card" etProvideSurface="card">
      <span class="muted">Saitenlage, Halskrümmung, Oktave</span>
      <span class="cta">Termin anfragen</span>
    </div>
  \`,
})
export default class DirectionComponent {}`;

test('unused-sdk-import hints an unused import from @ethlete/components only', () => {
  const source = "import { ButtonComponent } from '@ethlete/components';\nimport { Other } from './other';";

  assert.deepEqual(hintsOf(directionOf('a', { source, unusedImports: ['ButtonComponent', 'Other'] })), [
    'Richtung a: ButtonComponent ist importiert, aber die Vorlage nutzt es nicht - nimm den Import heraus.',
  ]);
  assert.deepEqual(hintsOf(directionOf('a', { source, unusedImports: [] })), []);
});

test('own-spacing-var hints a plain-length base used twice, only when the product has --et-spacing', () => {
  const css = [
    ':host { --s: 0.6rem; --hair: 1px solid red; }',
    ':host .ornament { gap: calc(var(--s) * 3); padding: calc(var(--s) * 10) calc(var(--s) * 4); }',
  ];
  const message = 'Richtung a: --s ist eine eigene Abstands-Basis - nimm calc(var(--et-spacing) * n).';

  assert.deepEqual(hintsOf(directionOf('a', { css })), [message]);
  assert.deepEqual(hintsOf(directionOf('a', { css }), { ...PASS, productHasSpacing: false }), []);
  assert.deepEqual(
    hintsOf(directionOf('a', { css: [':host { --s: 0.6rem; }', ':host .a { gap: calc(var(--s) * 3); }'] })),
    [],
  );
});

test('font-tokens blocks a typography direction without both product fonts on :host', () => {
  const typography = { ...PASS, part: 'foundations/typography' };
  const bare = [":host { font-family: 'Inter', sans-serif; }", ".h1 { font-family: 'Fraunces', serif; }"];
  const declared = [
    ":host { --et-font-family: 'Inter', sans-serif; --et-font-family-heading: 'Fraunces', serif; }",
    '.h1 { font-family: var(--et-font-family-heading), serif; }',
  ];

  assert.deepEqual(hintsOf(directionOf('a', { css: bare }), typography), [
    'Richtung a: --et-font-family und --et-font-family-heading fehlt auf :host - setze dort die Schriften des Produkts ' +
      '(Fließtext und Überschriften) und nutze sie per var(); Studio gibt sie an jede Zelle weiter.',
  ]);
  assert.deepEqual(hintsOf(directionOf('a', { css: declared }), typography), []);
  assert.deepEqual(hintsOf(directionOf('a', { css: bare })), []);
});

test('drawn-button hints a cta span and leaves an et-button alone', () => {
  assert.deepEqual(hintsOf(directionOf('a', { source: COLORS })), [
    'Richtung a: .cta auf <span> ist ein nachgemalter Button - nimm <button et-button> oder <a et-button>.',
  ]);
  assert.deepEqual(
    hintsOf(
      directionOf('a', {
        source: '@Component({ template: `<a et-button class="cta" href="#">Termin anfragen</a>` })\nclass A {}',
      }),
    ),
    [],
  );
});

test('bare-tag-hits-sdk hints an a { color } rule beside <a et-button>, not a:not([et-button])', () => {
  const source = '@Component({ template: `<a et-button class="fine" href="#">WhatsApp</a>` })\nclass A {}';

  assert.deepEqual(
    hintsOf(
      directionOf('a', {
        source,
        css: ['a { color: color-mix(in srgb, var(--et-theme-color-ink-solid) 90%, transparent); }'],
      }),
    ),
    ['Richtung a: a { color } trifft auch <a et-button> - schreib a:not([et-button]).'],
  );
  assert.deepEqual(
    hintsOf(directionOf('a', { source, css: ['a:not([et-button]) { color: inherit; text-decoration: none; }'] })),
    [],
  );
});

const checkOf = (id: string) => READY_CHECKS.filter((check) => check.id === id);

test('token-lint blocks a fixed colour and an undefined token, and hints a placeholder and a colour channel', () => {
  const direction = directionOf('a', {
    css: [
      ':host { color: #6b8f5a; }',
      '.a { color: var(--studio-placeholder-text, var(--et-surface-text)); background: var(--et-x); }',
    ],
    tokens: { undefinedVars: ['--et-x'], channelVars: ['--et-surface-background'] },
  });
  const findings = runReadyChecks([direction], PASS, [...checkOf('token-lint'), ...checkOf('sdk-theming')]);

  assert.deepEqual(
    findings.map(({ severity }) => severity),
    ['block', 'block', 'hint', 'hint'],
  );
  assert.match(findings[0]?.message ?? '', /feste Farben #6b8f5a/u);
  assert.match(findings[1]?.message ?? '', /--et-x in .* nicht definiert/u);
  assert.match(findings[2]?.message ?? '', /--studio-placeholder-text ist ein Farbplatzhalter/u);
  assert.match(findings[3]?.message ?? '', /--et-surface-background in .* Farbkanäle/u);
});

test('a product without the SDK base skips the SDK-only checks and keeps the product rules', () => {
  const direction = directionOf('a', {
    source: '@Component({ template: `<a class="cta" href="#">Termin anfragen</a>` })\nclass A {}',
    css: [':host { color: #6b8f5a; }', '.cta { color: var(--studio-placeholder-text, var(--et-surface-text)); }'],
  });
  const ids = (base: 'sdk' | null) =>
    runReadyChecks([direction], { ...PASS, base }).map(({ message }) =>
      /nachgemalter Button/u.test(message)
        ? 'drawn-button'
        : /Farbplatzhalter|SDK-Farbe/u.test(message)
          ? 'sdk-theming'
          : 'other',
    );

  assert.deepEqual(ids('sdk'), ['drawn-button', 'other', 'sdk-theming']);
  assert.deepEqual(ids(null), ['other']);
});

test('without the SDK base an undefined token points to the product colours foundation', () => {
  const direction = directionOf('a', {
    css: ['.a { color: var(--shop-ink); }'],
    tokens: { undefinedVars: ['--shop-ink'], channelVars: [] },
  });
  const [finding] = runReadyChecks([direction], { ...PASS, productHasTheme: false, base: null });

  assert.equal(finding?.severity, 'block');
  assert.match(finding?.message ?? '', /--shop-ink in .* nicht definiert - deklariere es in der Farb-Foundation/u);
});

test('switch-failure blocks a failing combination and an unset required piece input', () => {
  const source =
    "@Component({ selector: 'et-card', template: '' })\nexport class Card {\n  readonly title = input.required<string>();\n}";
  const findings = runReadyChecks(
    [directionOf('a', { source, switchFailures: ['Schalter state=leer: Fehler'] })],
    { ...PASS, piece: 'Card' },
    checkOf('switch-failure'),
  );

  assert.deepEqual(
    findings.map(({ severity }) => severity),
    ['block', 'block'],
  );
  assert.match(findings[1]?.message ?? '', /Card braucht title, kein Schalter setzt es/u);
});

test('switch-failure lets a required piece input pass that a sample or the user page sets', () => {
  const source = [
    "@Component({ selector: 'et-series-about', template: '' })",
    'export class SeriesAbout {',
    '  readonly series = input.required<Series>();',
    '}',
  ].join('\n');
  const host = '<et-series-about class="mt-4 block" [series]="currentSeries()" />';
  const findingsOf = (facts: { sampleInputs?: string[]; hostSources?: string[] }) =>
    runReadyChecks(
      [directionOf('a', { source })],
      {
        mergedParts: [],
        productHasSpacing: true,
        productHasTheme: true,
        piece: 'SeriesAbout',
        subSketch: null,
        ...facts,
      },
      checkOf('switch-failure'),
    );

  assert.equal(findingsOf({}).length, 1);
  assert.deepEqual(findingsOf({ hostSources: [host] }), []);
  assert.deepEqual(findingsOf({ sampleInputs: ['series'] }), []);
  assert.equal(
    findingsOf({ hostSources: ['<et-series-about [other]="x()" /><et-series-about-board [series]="s" />'] }).length,
    1,
  );
});

test('shared-styles only hints', () => {
  const findings = runReadyChecks(
    [
      directionOf('a', {
        source: '@Component({ encapsulation: ViewEncapsulation.None })',
        css: ['.a { color: var(--x); }'],
      }),
    ],
    PASS,
    checkOf('shared-styles'),
  );

  assert.deepEqual(findings, [
    {
      message: 'Richtung a: encapsulation ViewEncapsulation.None teilt Stile mit den anderen Richtungen - lass es weg.',
      severity: 'hint',
    },
  ]);
});

test('shared-styles keeps quiet about ViewEncapsulation.None in an SDK override, which its scaffold needs', () => {
  const findings = runReadyChecks(
    [
      directionOf('a', {
        source: '@Component({ encapsulation: ViewEncapsulation.None })',
        css: ['.a { color: var(--x); }'],
      }),
    ],
    { ...PASS, sdkOverride: true },
    checkOf('shared-styles'),
  );

  assert.deepEqual(findings, []);
});

// B1599: a warning badge, measured in a live cell: tonal on its tint over paper, and filled.
test('contrast blocks an SDK badge whose text misses AA on its tint or on its fill in the rendered cell', () => {
  const paper: Rgba = [250, 246, 238, 1];
  const warning: Rgba = [176, 112, 24, 1];
  const measure = (label: string, text: Rgba, backgrounds: Rgba[]) => {
    const low = lowContrastOf({ text, opacity: 1, backgrounds, base: [255, 255, 255, 1], fontPx: 12, weight: 600 });

    return low ? [{ kind: 'contrast' as const, label: contrastLabelOf(label, low) }] : [];
  };
  const layout = [
    ...measure('span "Wartet"', warning, [[176, 112, 24, 0.16], paper]),
    ...measure('span "Wartet"', [255, 255, 255, 1], [warning]),
  ];

  assert.deepEqual(runReadyChecks([directionOf('a', { layout })], PASS, checkOf('contrast')), [
    {
      message:
        'Richtung a: Kontrast unter WCAG AA: span "Wartet" 3.1:1 (braucht 4.5:1), span "Wartet" 4:1 (braucht 4.5:1) - ' +
        'nimm eine Textfarbe aus den Flächen-Tokens des Produkts (Text, gedämpft, dezent) statt eigener Farbe oder opacity.',
      severity: 'block',
    },
  ]);
});

test('a tonal badge unreadable on its tint gets the one rendered contrast block, no second tint hint', () => {
  const root = mkdtempSync(join(tmpdir(), 'ready-one-contrast-'));
  const productDir = join(root, 'p');

  try {
    mkdirSync(join(productDir, 'foundations'), { recursive: true });
    cpSync(
      join(import.meta.dirname, '../../../libs/studio/src/lib/design/system/__fixtures__/colors-badge-contrast'),
      join(productDir, 'foundations/colors'),
      { recursive: true },
    );
    writeFileSync(join(productDir, 'merged.json'), JSON.stringify({ 'foundations/colors': {} }));

    const low = lowContrastOf({
      text: [120, 150, 110, 1],
      opacity: 1,
      backgrounds: [
        [60, 90, 50, 0.4],
        [46, 28, 33, 1],
      ],
      base: [27, 13, 17, 1],
      fontPx: 12,
      weight: 600,
    });
    assert.ok(low);
    const direction = directionOf('a', {
      source: '<div etProvideSurface="dark-elevated"><et-badge color="success">Neu</et-badge></div>',
      layout: [{ kind: 'contrast', label: contrastLabelOf('et-badge "Neu"', low) }],
    });
    const sketch = {
      designRoot: root,
      product: 'p',
      sketchDir: join(productDir, 'sketches/components-badge'),
      json: {} as NonNullable<PassFacts['sketch']>['json'],
      themeOwner: { designRoot: root, product: 'p' },
      files: new Map<string, string>(),
    };
    const findings = runReadyChecks(
      [direction],
      { ...PASS, sketch },
      READY_CHECKS.filter(({ id }) => id.includes('contrast')),
    );

    assert.equal(findings.length, 1);
    assert.equal(findings[0]?.severity, 'block');
    assert.match(findings[0]?.message ?? '', /^Richtung a: Kontrast unter WCAG AA: et-badge "Neu"/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const radwerkTable = () => {
  const source = readFileSync(
    new URL('./__fixtures__/radwerk-10/auftrag-tabelle-pre-colours.ts.txt', import.meta.url),
    'utf8',
  );
  assert.ok(source.includes(`'et-color--' + theme(o.status)`));
  assert.ok(source.includes(`: 'success';`));
  const fertig = {
    kind: 'contrast' as const,
    label: 'span "Fertig" 4:1 (braucht 4.5:1)',
    colourTheme: 'et-color--success',
  };

  return directionOf('a', { source, layout: [fertig] });
};

test('the Radwerk 10 Fertig badge at 4:1 keeps its theme while the product colours are open', () => {
  const direction = radwerkTable();
  direction.layout.push({ kind: 'contrast', label: 'span "Ohne Thema" 4:1 (braucht 4.5:1)' });
  const findings = runReadyChecks([direction], { ...PASS, productHasColours: false }, checkOf('contrast'));

  assert.deepEqual(
    findings.map(({ severity }) => severity),
    ['block', 'hint'],
  );
  assert.match(findings[0]?.message ?? '', /Ohne Thema/u);
  assert.match(findings[1]?.message ?? '', /Fertig.*4:1.*et-color--success.*beibehalten.*nach dem Farben-Merge/u);
});

test('a low contrast measurement in the Radwerk badge still blocks after the product colours merge', () => {
  const findings = runReadyChecks([radwerkTable()], { ...PASS, productHasColours: true }, checkOf('contrast'));

  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.severity, 'block');
  assert.match(findings[0]?.message ?? '', /Kontrast unter WCAG AA: span "Fertig" 4:1/u);
});

// B1355: typography left with light text on the paper after the colours went from dark to light.
test('contrast blocks a typography direction with light text on the product paper after the colours turn light', () => {
  const paper: Rgba = [250, 246, 238, 1];
  const ink: Rgba = [30, 27, 24, 1];
  const darkEraText: Rgba = [236, 232, 225, 1];
  const measure = (label: string, text: Rgba, opacity: number) => {
    const low = lowContrastOf({
      text,
      opacity,
      backgrounds: [paper],
      base: [255, 255, 255, 1],
      fontPx: 12,
      weight: 400,
    });

    return low ? [{ kind: 'contrast' as const, label: contrastLabelOf(label, low) }] : [];
  };
  const layout = [
    ...measure('p "Instrumentenwerkstatt in Heikendorf"', darkEraText, 0.7),
    ...measure('span "Display · Fraunces 600 · 56/60"', ink, 0.55),
  ];

  assert.deepEqual(runReadyChecks([directionOf('a', { layout })], PASS, checkOf('contrast')), [
    {
      message:
        'Richtung a: Kontrast unter WCAG AA: p "Instrumentenwerkstatt in Heikendorf" 1:1 (braucht 4.5:1), ' +
        'span "Display · Fraunces 600 · 56/60" 3.7:1 (braucht 4.5:1) - nimm eine Textfarbe aus den Flächen-Tokens ' +
        'des Produkts (Text, gedämpft, dezent) statt eigener Farbe oder opacity.',
      severity: 'block',
    },
  ]);
});

test('a component fixed at a desktop width hints with its place and a phone version to draw', () => {
  const source = [
    '@Component({',
    "  selector: 'et-board',",
    '  styles: `',
    '    :host { display: flex; width: 1120px; }',
    '    .cards { display: grid; grid-template-columns: 1fr 1fr; }',
    '  `,',
    '})',
  ].join('\n');
  const pass = { mergedParts: [], productHasSpacing: true, productHasTheme: true, piece: null, subSketch: null };
  const hintsOf = (part: string, phoneWidth: number) =>
    runReadyChecks([directionOf('a', { source })], { ...pass, part, phoneWidth })
      .filter(({ severity }) => severity === 'hint')
      .map(({ message }) => message);

  assert.deepEqual(hintsOf('components/price-list', 390), [
    'Richtung a: feste Breite in sketch/a/direction.component.ts:4: :host { width: 1120px } ist breiter als die ' +
      'Phone-Breite 390px - am Telefon läuft die Richtung über. Zeichne eine Phone-Fassung: Breite aus dem Platz ' +
      '(width: 100% oder max-width), Raster mit Umbruch (@container-Regel oder repeat(auto-fit, minmax(…, 1fr))).',
  ]);
  assert.deepEqual(hintsOf('foundations/colors', 390), []);
});

test('a direction that draws its part in its own Desktop and Mobil frames hints with both places', () => {
  const source = readFileSync(
    new URL('./__fixtures__/site-header.direction.component.ts.txt', import.meta.url),
    'utf8',
  );
  const pass = { mergedParts: [], productHasSpacing: true, productHasTheme: true, piece: null, subSketch: null };
  const ownWidthsOf = (part: string) =>
    runReadyChecks([directionOf('a', { source })], { ...pass, part, isSdk: true })
      .filter(({ severity, message }) => severity === 'hint' && message.includes('eigenen Rahmen'))
      .map(({ message }) => message);

  assert.deepEqual(ownWidthsOf('components/site-header'), [
    'Richtung a: zeichnet <et-site-header> 2-mal in eigenen Rahmen für verschiedene Breiten ' +
      '(sketch/a/direction.component.ts:168 „Desktop“ 1280px, sketch/a/direction.component.ts:170 „Mobil“ 390px). ' +
      'Eine Richtung rendert ihr Teil genau einmal; Studio zeigt es selbst in Phone- und Desktop-Breite. Zeichne das ' +
      'Teil einmal, mit Umbruch über @container oder @media, und lösche die eigenen Rahmen und Beschriftungen.',
  ]);
  assert.deepEqual(ownWidthsOf('foundations/logo'), []);
});

test('a logo of a product without colours draws with its own colours, never with placeholders', () => {
  const pass = {
    mergedParts: [],
    productHasSpacing: true,
    productHasTheme: false,
    productHasColours: false,
    part: 'foundations/logo',
    piece: null,
    subSketch: null,
  };
  const messagesOf = (css: string, overrides = {}) =>
    runReadyChecks([directionOf('a', { css: [css], source: 'export class LogoMark { size = input<number>(); }' })], {
      ...pass,
      ...overrides,
    }).map(({ message }) => message);

  assert.deepEqual(
    messagesOf(':host { --logo-background: #10241a; --logo-text: #f2f5ee; } p { color: var(--logo-text); }'),
    [],
  );
  assert.deepEqual(messagesOf('p { color: var(--studio-placeholder-text, var(--et-surface-text)); }'), [
    'Richtung a: --studio-placeholder-text ist ein Farbplatzhalter - das Logo schlägt eigene Farben vor: deklariere --logo-* auf :host (Rolle Text).',
    'Richtung a: das Logo schlägt keine eigenen Farben vor - deklariere --logo-background, --logo-text und --logo-accent auf :host und zeichne damit.',
  ]);
  assert.deepEqual(messagesOf(':host { --logo-text: oklch(0.5 0.1 120); } p { color: #fff; }'), [
    'Richtung a: feste Farben #fff - nimm Theme-Tokens.',
    'Richtung a: --logo-text braucht eine Farbe als #rrggbb.',
  ]);
  assert.deepEqual(messagesOf(':host { --logo-text: #f2f5ee; }', { productHasColours: true, productHasTheme: true }), [
    'Richtung a: feste Farben #f2f5ee - nimm Theme-Tokens.',
  ]);
});

test('fixed-foundation-value blocks a part that redefines a merged scale variable, never a local value', () => {
  const facts = {
    mergedParts: [],
    productHasSpacing: true,
    productHasTheme: true,
    piece: null,
    subSketch: null,
    product: 'kino',
    part: 'components/film-card',
    productScale: { '--et-spacing': '0.4rem', '--et-radius-md': '8px', '--et-font-family': 'Inter' },
  };
  const messagesOf = (css: string) =>
    runReadyChecks([directionOf('a', { css: [css] })], facts)
      .filter(({ message }) => message.includes('weicht von'))
      .map(({ message }) => message);

  const redefined = messagesOf(':host { --et-spacing: 0.5rem; --et-radius-md: 8px; }');
  assert.equal(redefined.length, 1);
  assert.match(redefined[0] ?? '', /--et-spacing: 0\.5rem weicht von foundations\/spacing ab \(0\.4rem\)/u);
  assert.match(
    redefined[0] ?? '',
    /edit --product kino --part foundations\/spacing \(Vorher\/Nachher für jeden Verwender\)/u,
  );
  assert.deepEqual(messagesOf(':host { padding: 1.3rem; gap: 7px; border-radius: 3px; }'), []);
});

test('drawn-foundation-scale blocks a spacing or radius direction that draws a scale of its own', () => {
  const spacing = { ...PASS, part: 'foundations/spacing' };
  const radius = { ...PASS, part: 'foundations/radius' };
  const card = { ...PASS, part: 'components/card' };
  const declared = directionOf('a', { css: [':host { --et-spacing: 0.5rem; --et-radius-md: 0.4rem; }'] });
  const tiles = directionOf('b', {
    source: "<span [style.border-radius]=\"'var(--et-radius-' + r + ')'\">{{ r }}</span>",
    css: [':host { --et-spacing: 0.5rem; }'],
  });
  const ladder = directionOf('c', {
    source: '@Component({ template: `<div class="scale"><p class="bar">1x</p></div>` }) class A {}',
    css: [':host { --et-spacing: 0.5rem; }'],
  });
  const valuesOnly = directionOf('d', {
    source: '@Component({ template: ``, styles: `:host { --et-spacing: 0.5rem; }` }) class A {}',
    css: [':host { --et-spacing: 0.5rem; }'],
  });
  const commentOnly = directionOf('e', { source: '@Component({ template: `<!-- nur Werte -->` }) class A {}' });

  assert.equal(
    hintsOf(declared, spacing)[0],
    'Richtung a (sketch/a/direction.component.ts): zeichnet eine eigene Radius-Skala (--et-radius-md) - Abstand und ' +
      'Radius sind getrennte Grundlagen, ein Abstands-Teil zeigt nur seine Abstände. Nimm die --et-radius-*-Werte ' +
      'heraus; die Radien gehören in foundations/radius.',
  );
  assert.match(hintsOf(tiles, spacing)[0] ?? '', /--et-radius-<Stufe>/u);
  assert.match(
    hintsOf(ladder, spacing)[0] ?? '',
    /^Richtung c \(sketch\/c\/direction\.component\.ts\): zeichnet eine eigene Skala in der Vorlage/u,
  );
  assert.match(hintsOf(ladder, radius)[0] ?? '', /eigene Skala in der Vorlage/u);
  assert.deepEqual(hintsOf(valuesOnly, spacing), []);
  assert.deepEqual(hintsOf(commentOnly, spacing), []);
  assert.deepEqual(hintsOf(ladder, card), []);
  assert.deepEqual(hintsOf(declared, radius), []);
});

test('a decoration that paints onto text of another section hints and names both places', () => {
  const findings = runReadyChecks(
    [
      directionOf('a', {
        layout: [{ kind: 'overpaint', label: 'span.ambi (section.hero) über h2 "Serien weiterschauen" (section.row)' }],
      }),
    ],
    { mergedParts: [], productHasSpacing: true, productHasTheme: true, piece: null, subSketch: null },
  );

  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.severity, 'hint');
  assert.match(findings[0]?.message ?? '', /span\.ambi \(section\.hero\).*h2 "Serien weiterschauen" \(section\.row\)/u);
});

test('a decoration inside its own section stays silent', () => {
  const findings = runReadyChecks([directionOf('a', { layout: [] })], {
    mergedParts: [],
    productHasSpacing: true,
    productHasTheme: true,
    piece: null,
    subSketch: null,
  });

  assert.deepEqual(findings, []);
});

test('the same overpaint reported by the phone and desktop cell is named once', () => {
  const entry = { kind: 'overpaint' as const, label: 'span.ambi (section.hero) über h2 "Titel" (section.row)' };
  const [finding] = runReadyChecks([directionOf('a', { layout: [entry, entry] })], {
    mergedParts: [],
    productHasSpacing: true,
    productHasTheme: true,
    piece: null,
    subSketch: null,
  });

  assert.equal(finding?.message.split(entry.label).length, 2);
});

const RADWERK_4_LABEL_ERROR =
  "in Zeile 12: '\"@ethlete/components\"' has no exported member named 'LabelComponent'. Did you mean 'FabComponent'?";

const sdkLabelProduct = () => {
  const project = mkdtempSync(join(tmpdir(), 'studio-label-export-'));
  const designRoot = join(project, '.ethlete', 'design');
  mkdirSync(designRoot, { recursive: true });
  writeFileSync(join(project, 'package.json'), '{ "name": "app" }');
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { radwerk: { base: '@ethlete/components' } } }),
  );
  const sdkDir = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'types'), { recursive: true });
  writeFileSync(join(sdkDir, 'package.json'), '{ "name": "@ethlete/components", "version": "1.0.0-next.79" }');
  cpSync(
    new URL('../agent/fixtures/components-radwerk-4-label.d.ts.txt', import.meta.url),
    join(sdkDir, 'types', 'ethlete-components.d.ts'),
  );

  return { project, designRoot };
};

test('a type error for an unknown SDK export names the real export and the Edit tool (radwerk-4 S1)', () => {
  const { project, designRoot } = sdkLabelProduct();

  try {
    const findings = runReadyChecks(
      [directionOf('a', { typeError: RADWERK_4_LABEL_ERROR })],
      {
        mergedParts: [],
        productHasSpacing: true,
        productHasTheme: true,
        piece: null,
        subSketch: null,
        product: 'radwerk',
        sketch: {
          designRoot,
          product: 'radwerk',
          sketchDir: join(designRoot, 'radwerk', 'sketches', 'x'),
          json: {} as never,
          themeOwner: { designRoot, product: 'radwerk' },
          files: new Map(),
        },
      },
      READY_CHECKS.filter(({ id }) => id === 'type-error'),
    );

    assert.equal(findings.length, 1);
    assert.match(findings[0]?.message ?? '', /Typfehler in Zeile 12: .*LabelComponent/u);
    assert.match(findings[0]?.message ?? '', /LabelDirective/u);
    assert.match(findings[0]?.message ?? '', /Edit/u);
    assert.match(findings[0]?.message ?? '', /replace_all/u);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});
