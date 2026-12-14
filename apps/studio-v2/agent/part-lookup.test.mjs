import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { AGENT_LAUNCHER } from '../server/agent-line.mts';
import { mergedPartUsersOf } from '../server/merged-parts.mts';
import { DIRECTION_ENTRY } from '../server/sketch-store.mts';
import { partSource, sdkProject } from '../server/sdk-use.fixture.mts';
import { briefSdkLinesOf, lookupOutputOf, lookupPart, sdkComponentsOf } from './part-lookup.mjs';

test('lookup of a merged board without a piece suggests editing through the project launcher', (t) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-part-lookup-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const product = 'tomflix';
  const part = 'foundations/radius';
  const productRoot = join(designRoot, product);
  const partRoot = join(productRoot, part);
  mkdirSync(partRoot, { recursive: true });
  writeFileSync(join(partRoot, DIRECTION_ENTRY), 'export default class Radius {}');
  writeFileSync(join(productRoot, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));

  const [line] = lookupOutputOf([[part, lookupPart(designRoot, product, part)]], new Map());

  assert.equal(
    line,
    `${part}: merged ${part} (from direction a) has no piece to import: ` +
      `run node ${AGENT_LAUNCHER} edit --product ${product} --part ${part} ` +
      'and apply the note "give it inputs for use on <page or parent>"; never a sub-sketch.',
  );
});

test('lookup lists the merged users immediately after each merged part', (t) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-part-lookup-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const product = 'tomflix';
  const productRoot = join(designRoot, product);
  const entries = {
    'elements/rating': "@Component({ selector: 'rating-badge' })\nexport class Rating {}",
    'components/film-card': "import { Rating } from '@design/elements/rating';\nexport class FilmCard {}",
    'components/hero':
      "import { Rating } from '@design/elements/rating';\n@Component({ selector: 'film-hero' })\nexport class Hero {}",
  };
  for (const [part, source] of Object.entries(entries)) {
    const dir = join(productRoot, part);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, DIRECTION_ENTRY), source);
  }
  writeFileSync(
    join(productRoot, 'merged.json'),
    JSON.stringify(Object.fromEntries(Object.keys(entries).map((part) => [part, { variant: 'a' }]))),
  );

  const looked = ['rating', 'hero'].map((name) => [name, lookupPart(designRoot, product, name)]);

  assert.deepEqual(lookupOutputOf(looked, mergedPartUsersOf(designRoot, product)), [
    "rating: merged elements/rating (from direction a): import { Rating } from '@design/elements/rating'; imports: [Rating]; <rating-badge />; do not sub-sketch it",
    'Used by: components/film-card, components/hero',
    "hero: merged components/hero (from direction a): import { Hero } from '@design/components/hero'; imports: [Hero]; <film-hero />; do not sub-sketch it",
    'Used by: none',
    'Next: import or use each of them; no sub-sketch needed.',
  ]);
});

const iconButtonProject = (/** @type {import('node:test').TestContext} */ t) => {
  const project = mkdtempSync(join(tmpdir(), 'studio-part-lookup-icons-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = join(project, '.ethlete', 'design');
  mkdirSync(designRoot, { recursive: true });
  writeFileSync(join(project, 'package.json'), '{ "name": "app" }');
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { tomflix: { base: '@ethlete/components' } } }),
  );
  const sdkDir = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'types'), { recursive: true });
  writeFileSync(join(sdkDir, 'package.json'), '{ "name": "@ethlete/components", "version": "1.0.0-next.79" }');
  copyFileSync(
    fileURLToPath(new URL('./fixtures/components-next-79-icon-button.d.ts.txt', import.meta.url)),
    join(sdkDir, 'types', 'ethlete-components.d.ts'),
  );
  return designRoot;
};

test('lookup of a job word with no SDK name match says how the icon button takes its icon (f9live search)', (t) => {
  const designRoot = iconButtonProject(t);

  const output = lookupOutputOf([['search', lookupPart(designRoot, 'tomflix', 'search')]], new Map()).join('\n');

  assert.match(output, /\[et-icon-button\]: content: only \[etIcon\]; any other child is dropped/u);
  assert.match(output, /<i etIcon="et-align-center"><\/i> with provideIcons\(ALIGN_CENTER_ICON\)/u);
  assert.match(output, /et-align-center, .*et-upload/u);
  assert.match(
    output,
    /provideIcons\(\{ name: '<name>', data: '<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="100%" height="100%"/u,
  );
});

test('a catalog hit of lookup prints the import line of the component and of the icon pieces (f9r2 O2)', (t) => {
  const designRoot = iconButtonProject(t);

  const output = lookupOutputOf([['search', lookupPart(designRoot, 'tomflix', 'search')]], new Map()).join('\n');

  assert.match(output, /^ {2}\[et-icon-button\]: .*; import \{ IconButtonComponent \} from '@ethlete\/components'$/mu);
  assert.match(output, /import \{ IconDirective, provideIcons, ALIGN_CENTER_ICON \} from '@ethlete\/components'/u);
});

test('lookup for the job of a discarded part offers no sub-sketch (f9r2 O2)', (t) => {
  const designRoot = iconButtonProject(t);
  const parent = join(designRoot, 'tomflix', 'sketches', 'components-catalog-bar');
  mkdirSync(parent, { recursive: true });
  writeFileSync(
    join(parent, 'sketch.json'),
    JSON.stringify({
      target: 'components/catalog-bar',
      discarded: [{ name: 'elements/search-capsule', reason: 'Ich will gar keine Kapsel, nur eine Lupe.' }],
    }),
  );

  const output = lookupOutputOf([['search', lookupPart(designRoot, 'tomflix', 'search')]], new Map(), {
    insteadOf: 'elements/search-capsule',
  }).join('\n');

  assert.doesNotMatch(output, /create --parent/u);
  assert.match(
    output,
    /^Next: the user discarded elements\/search-capsule: use an SDK component that fits for search, or go on without it; never a new part or a sub-sketch\.$/mu,
  );
  assert.match(output, /lookup --catalog --instead-of elements\/search-capsule search$/mu);
});

test('lookup of an SDK component lists each input with its allowed values', (t) => {
  const project = mkdtempSync(join(tmpdir(), 'studio-part-lookup-inputs-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = join(project, '.ethlete', 'design');
  mkdirSync(designRoot, { recursive: true });
  writeFileSync(join(project, 'package.json'), '{ "name": "app" }');
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { tomflix: { base: '@ethlete/components' } } }),
  );
  const sdkDir = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'types'), { recursive: true });
  writeFileSync(join(sdkDir, 'package.json'), '{ "name": "@ethlete/components", "version": "1.0.0-next.80" }');
  copyFileSync(
    fileURLToPath(new URL('./fixtures/components-next-button.d.ts.txt', import.meta.url)),
    join(sdkDir, 'types', 'ethlete-components.d.ts'),
  );

  const output = lookupOutputOf([['button', lookupPart(designRoot, 'tomflix', 'button')]], new Map()).join('\n');

  assert.match(output, /variant: 'filled' \| 'outline' \| 'tonal' \| 'transparent'/u);
  assert.match(output, /size: 'xs' \| 'sm' \| 'md' \| 'lg' \| 'xl'/u);
});

test('the SDK catalog of a missing part lists the allowed values of each component input', (t) => {
  const project = mkdtempSync(join(tmpdir(), 'studio-part-lookup-catalog-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = join(project, '.ethlete', 'design');
  mkdirSync(designRoot, { recursive: true });
  writeFileSync(join(project, 'package.json'), '{ "name": "app" }');
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { tomflix: { base: '@ethlete/components' } } }),
  );
  const sdkDir = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'types'), { recursive: true });
  writeFileSync(join(sdkDir, 'package.json'), '{ "name": "@ethlete/components", "version": "1.0.0-next.80" }');
  copyFileSync(
    fileURLToPath(new URL('./fixtures/components-next-button.d.ts.txt', import.meta.url)),
    join(sdkDir, 'types', 'ethlete-components.d.ts'),
  );

  const output = lookupOutputOf([['header', lookupPart(designRoot, 'tomflix', 'header')]], new Map(), {
    fullCatalog: true,
  }).join('\n');

  assert.match(output, /\[et-button\]: .*variant: 'filled' \| 'outline' \| 'tonal' \| 'transparent'/u);
  assert.match(output, /\[et-button\]: .*size: 'xs' \| 'sm' \| 'md' \| 'lg' \| 'xl'/u);
});

test('lookup of a missing part lists only the SDK components that share a word with its name', (t) => {
  const project = mkdtempSync(join(tmpdir(), 'studio-part-lookup-matches-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = join(project, '.ethlete', 'design');
  mkdirSync(designRoot, { recursive: true });
  writeFileSync(join(project, 'package.json'), '{ "name": "app" }');
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { tomflix: { base: '@ethlete/components' } } }),
  );
  const sdkDir = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'types'), { recursive: true });
  writeFileSync(join(sdkDir, 'package.json'), '{ "name": "@ethlete/components", "version": "1.0.0-next.80" }');
  const component = (/** @type {string} */ name, /** @type {string} */ selector) =>
    `/** ${name} purpose. */\nexport declare class ${name} {\n` +
    `  static ɵcmp: i0.ɵɵComponentDeclaration<${name}, "${selector}", never, {}, {}, never, never, true, never>;\n}\n`;
  const fillers = Array.from({ length: 60 }, (_, index) => component(`Filler${index}Component`, `et-filler-${index}`));
  writeFileSync(
    join(sdkDir, 'types', 'ethlete-components.d.ts'),
    [component('CardComponent', 'et-card'), component('AccordionComponent', 'et-accordion'), ...fillers].join('\n'),
  );
  const lookedUp = (/** @type {{ fullCatalog?: boolean }} */ options) =>
    lookupOutputOf([['poster-card', lookupPart(designRoot, 'tomflix', 'poster-card')]], new Map(), options).join('\n');

  const output = lookedUp({});

  assert.match(
    output,
    /^ {2}et-card: CardComponent purpose\.; import \{ CardComponent \} from '@ethlete\/components'$/mu,
  );
  assert.doesNotMatch(output, /et-accordion|et-filler-/u);
  assert.match(output, /lookup --catalog poster-card$/mu);
  assert.ok(output.length < 4096, `lookup output is ${output.length} bytes`);
  assert.match(
    lookedUp({ fullCatalog: true }),
    /^ {2}et-accordion: AccordionComponent purpose\.; import \{ AccordionComponent \}/mu,
  );
});

test('lookup of a page names the widths of its product', (t) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-part-lookup-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const lookedUp = () =>
    lookupOutputOf([['pages/overview', lookupPart(designRoot, 'app-a', 'pages/overview')]], new Map());

  assert.deepEqual(lookedUp().slice(0, 2), [
    'pages/overview: missing: create --parent a sub-sketch for it',
    'pages/overview widths: phone 390 x 844, desktop 1440 x 900; draw every direction in each of them',
  ]);

  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { 'app-a': { presets: { desktop: { width: 1440, height: 900 } } } } }),
  );
  assert.equal(lookedUp()[1], 'pages/overview widths: desktop 1440 x 900; draw every direction in each of them');

  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { 'app-a': { presets: { desktop: {} } } } }),
  );
  assert.match(lookedUp()[1] ?? '', /^pages\/overview widths: .*presets\.desktop .*needs a positive integer width/u);
  assert.equal(lookupOutputOf([['rating', lookupPart(designRoot, 'app-a', 'rating')]], new Map()).length, 2);
});

// Tom (11.12., B1557): a theme foundation's example markup is no SDK use, nor is an import its template never matches.
test('sdkComponentsOf counts a template match of an imported SDK class, never a theme example or a bare import', () => {
  const { designRoot, remove } = sdkProject({
    'foundations/colors': partSource(
      ['ButtonComponent'],
      '<button et-button>Probe</button>',
      'export const themes = [];',
    ),
    'components/cart': partSource(['ButtonComponent', 'SelectComponent'], '<button et-button>Kaufen</button>'),
  });
  try {
    assert.deepEqual(sdkComponentsOf(designRoot, 'shop', 'foundations/colors'), []);
    assert.deepEqual(
      sdkComponentsOf(designRoot, 'shop', 'components/cart').map(({ name, className }) => [name, className]),
      [['button', 'ButtonComponent']],
    );
  } finally {
    remove();
  }
});

describe('lookup of a merged part without a piece', () => {
  const mergedPart = (t, part) => {
    const designRoot = mkdtempSync(join(tmpdir(), 'studio-part-lookup-'));
    t.after(() => rmSync(designRoot, { recursive: true, force: true }));
    const product = 'app-a';
    const productRoot = join(designRoot, product);
    const partRoot = join(productRoot, part);
    mkdirSync(partRoot, { recursive: true });
    writeFileSync(join(productRoot, 'merged.json'), JSON.stringify({ [part]: { variant: 'a', round: 'r1' } }));
    return {
      direction: join(partRoot, DIRECTION_ENTRY),
      lookup: () => lookupOutputOf([[part, lookupPart(designRoot, product, part)]], new Map()).join('\n'),
    };
  };

  test('lookup lists the exports of a merged icons foundation', (t) => {
    const { direction, lookup } = mergedPart(t, 'foundations/icons');
    copyFileSync(new URL('./fixtures/icons.direction.component.ts.txt', import.meta.url), direction);

    const output = lookup();
    assert.ok(output.includes("import { provideAppIcons, APP_ICONS } from '@design/foundations/icons'"), output);
    assert.ok(
      output.includes(
        "import { PHONE_ICON, MAIL_ICON, MENU_ICON, SEARCH_ICON, PLAY_ICON } from '@design/foundations/icons'",
      ),
      output,
    );
    assert.doesNotMatch(output, /DirectionComponent|imports:|no piece to import|give it inputs|Next: edit/u);
  });

  test('lookup of a merged page without a piece gives no advice to create one', (t) => {
    const { direction, lookup } = mergedPart(t, 'pages/services');
    writeFileSync(direction, 'export default class DirectionComponent {}');

    const output = lookup();
    assert.match(output, /^pages\/services: merged pages\/services \(from direction a, r1\)/u);
    assert.match(output, /^pages\/services widths:/mu);
    assert.doesNotMatch(output, /no piece to import|give it inputs|Next: edit/u);
  });
});

test('lookup of a part an open sketch draws gives its import line (tomflix-b1283b continue-watching)', (t) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-part-lookup-open-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const sketchDir = join(designRoot, 'tomflix', 'sketches', 'components-continue-watching');
  mkdirSync(join(sketchDir, 'a'), { recursive: true });
  copyFileSync(
    join(
      import.meta.dirname,
      '..',
      'server',
      '__fixtures__',
      'tomflix-b1283b',
      'pages-continue-watching-a.direction.component.ts.txt',
    ),
    join(sketchDir, 'a', 'direction.component.ts'),
  );
  writeFileSync(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({
      target: 'components/continue-watching',
      status: 'in progress',
      variantInfo: { a: { round: 'r1' } },
    }),
  );

  const lines = lookupOutputOf(
    [['continue-watching', lookupPart(designRoot, 'tomflix', 'continue-watching')]],
    new Map(),
  );

  assert.match(
    lines[0] ?? '',
    /^continue-watching: open components\/continue-watching in sketch components-continue-watching, not merged yet: import \{ ContinueWatching \} from '@design\/components\/continue-watching'/u,
  );
  assert.doesNotMatch(lines.join('\n'), /create --parent a sub-sketch/u);
});

describe('lookup finds an SDK part under another name (tomflix-1214 hero-carousel)', () => {
  const carouselProject = (t) => {
    const project = mkdtempSync(join(tmpdir(), 'studio-part-lookup-carousel-'));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    const designRoot = join(project, '.ethlete', 'design');
    mkdirSync(designRoot, { recursive: true });
    writeFileSync(join(project, 'package.json'), '{ "name": "app" }');
    writeFileSync(
      join(designRoot, 'config.json'),
      JSON.stringify({ products: { 'app-a': { base: '@ethlete/components' } } }),
    );
    const sdkDir = join(project, 'node_modules', '@ethlete', 'components');
    mkdirSync(join(sdkDir, 'types'), { recursive: true });
    writeFileSync(join(sdkDir, 'package.json'), '{ "name": "@ethlete/components", "version": "1.0.0-next.79" }');
    copyFileSync(
      fileURLToPath(new URL('./fixtures/components-next-79-carousel.d.ts.txt', import.meta.url)),
      join(sdkDir, 'types', 'ethlete-components.d.ts'),
    );
    return (name) => lookupOutputOf([[name, lookupPart(designRoot, 'app-a', name)]], new Map());
  };

  test('lookup hero-carousel names components/carousel and its import', (t) => {
    const lines = carouselProject(t)('hero-carousel');

    assert.match(
      lines[0] ?? '',
      /^hero-carousel: sdk components\/carousel \("carousel" in the name\), in @ethlete\/components: import \{ CarouselComponent \} from '@ethlete\/components'; selector et-carousel;/u,
    );
    assert.match(lines[0] ?? '', /an own hero-carousel takes it as its base/u);
    assert.doesNotMatch(lines.join('\n'), /missing|create --parent a sub-sketch/u);
  });

  test('a component without content slots names the template its example takes (hoerbar-5 B1656 carousel)', (t) => {
    const [line = ''] = carouselProject(t)('hero-carousel');

    assert.match(line, /; content: only <ng-template \[etCarouselSlide\]>; any other child is dropped/u);
  });

  test('a synonym of the table names the SDK part', (t) => {
    assert.match(carouselProject(t)('film-slideshow')[0] ?? '', /^film-slideshow: sdk components\/carousel /u);
  });

  test('a word that names an SDK part only sometimes is a hint, never an SDK hit', (t) => {
    const lines = carouselProject(t)('title-slider');

    assert.match(lines[0] ?? '', /^title-slider: missing/u);
    assert.equal(
      lines[1],
      'title-slider: maybe components/slider or components/carousel or components/scrollable ("slider" in the name): ' +
        'run lookup slider; if one fits, use it or build title-slider on it',
    );
  });
});

test('create --brief names the SDK part for each building block of the brief (tomflix-1214 start page)', (t) => {
  const project = mkdtempSync(join(tmpdir(), 'studio-part-lookup-brief-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = join(project, '.ethlete', 'design');
  mkdirSync(designRoot, { recursive: true });
  writeFileSync(join(project, 'package.json'), '{ "name": "app" }');
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { 'app-a': { base: '@ethlete/components' } } }),
  );
  const sdkDir = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'types'), { recursive: true });
  writeFileSync(join(sdkDir, 'package.json'), '{ "name": "@ethlete/components", "version": "1.0.0-next.79" }');
  copyFileSync(
    fileURLToPath(new URL('./fixtures/components-next-79-carousel.d.ts.txt', import.meta.url)),
    join(sdkDir, 'types', 'ethlete-components.d.ts'),
  );
  const brief =
    'Startseite meiner Bluray-Bibliothek (Filme und Serien): Hero mit Carousel und Ambilight-Effekt, ' +
    'dazu Netflix-artige Slider wie Neu bei Filmen, Neu bei Serien usw.';

  assert.deepEqual(briefSdkLinesOf(designRoot, 'app-a', brief).slice(1), [
    "  carousel: components/carousel (import { CarouselComponent, CarouselDirective } from '@ethlete/components')",
    '  slider: maybe components/slider or components/carousel or components/scrollable; run lookup slider and check whether it fits',
  ]);
});
