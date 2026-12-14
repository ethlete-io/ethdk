import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { type DirectionFacts, type PassFacts, runReadyChecks } from './ready-checks.mts';
import { sdkRebuildFindingsOf } from './sdk-rebuilds.mts';
import type { SketchJson } from './sketch-actions.mts';

const REAL_DIRECTION = readFileSync(
  new URL('./__fixtures__/tomflix-1214/pages-start-b.direction.component.ts.txt', import.meta.url),
  'utf8',
);

const directionOf = (key: string, source: string): DirectionFacts => ({
  key,
  where: `sketch/${key}/direction.component.ts`,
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

const sdkProduct = (t: TestContext) => {
  const project = mkdtempSync(join(tmpdir(), 'studio-sdk-rebuild-'));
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
    new URL('../agent/fixtures/components-next-79-carousel.d.ts.txt', import.meta.url),
    join(sdkDir, 'types', 'ethlete-components.d.ts'),
  );

  return (json: SketchJson, directions: DirectionFacts[]) => {
    const pass: PassFacts = {
      mergedParts: [],
      productHasSpacing: true,
      productHasTheme: true,
      piece: null,
      subSketch: null,
      base: 'sdk',
      sketch: {
        designRoot,
        product: 'app-a',
        sketchDir: join(designRoot, 'app-a', 'sketches', 'x'),
        json,
        themeOwner: { designRoot, product: 'app-a' },
        files: new Map(),
      },
    };

    return runReadyChecks(directions, pass, [{ id: 'sdk-rebuild', runPass: sdkRebuildFindingsOf }]);
  };
};

const START_BLOCKS = [
  'components/site-header',
  'components/hero-carousel',
  'components/title-row',
  'components/poster-card',
];

test('ready refuses the tomflix-1214 start page whose hero-carousel block rebuilds the SDK carousel', (t) => {
  const findings = sdkProduct(t)({ target: 'pages/start', blocks: START_BLOCKS } as SketchJson, [
    directionOf('b', REAL_DIRECTION),
  ]);

  assert.deepEqual(findings, [
    {
      severity: 'block',
      message:
        'Richtung b: der Baustein components/hero-carousel baut components/carousel aus dem SDK nach („carousel“ im Namen) - ' +
        "zeichne es oder ein eigenes Teil hero-carousel, das es als Basis nimmt: import { CarouselComponent, CarouselDirective } from '@ethlete/components' (et-carousel, [etCarousel]).",
    },
    {
      severity: 'hint',
      message:
        'Der Baustein components/poster-card ist vielleicht components/card aus dem SDK („card“ im Namen) - ' +
        'prüf mit lookup card, ob es passt, und nimm es dann als Basis.',
    },
  ]);
});

test('a direction that draws the SDK carousel passes, also inside an own hero-carousel part', (t) => {
  const ready = sdkProduct(t);
  const withCarousel = REAL_DIRECTION.replace('<div class="slides">', '<et-carousel class="slides">').replace(
    /<\/div>(\s*<div class="info">)/u,
    '</et-carousel>$1',
  );

  assert.deepEqual(
    ready({ target: 'pages/start', blocks: ['components/hero-carousel'] } as SketchJson, [
      directionOf('b', withCarousel),
    ]),
    [],
  );
  assert.deepEqual(
    ready({ target: 'components/hero-carousel' } as SketchJson, [
      directionOf('a', '<section etCarousel>…</section>'),
      directionOf('b', '<div class="slides">…</div>'),
    ]).map(({ severity, message }) => [severity, message.slice(0, 60)]),
    [['block', 'Richtung b: der Baustein components/hero-carousel baut compo']],
  );
});
