import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cellThemesOf, configSurfaceDefinitionsOf, configSurfacesOf, sdkRulesOf } from '../src/app/theme-exports.mts';
import { drawingUtilities } from './drawing-utilities.mts';
import {
  drawingUtilityLines,
  productScaleVarsOf,
  productThemeImportsOf,
  productThemeTokenLines,
  themeCssModuleOf,
  themeExportsOf,
} from './product-theme.mts';
import { readDesign } from './sketch-store.mts';

const fixtureOf = (name: string) =>
  fileURLToPath(new URL(`./__fixtures__/${name}/direction.component.ts.txt`, import.meta.url));

test('a merged part with separate SDK-typed colorThemes and surfaceThemes exports gives theme tokens and cell themes', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-theme-'));
  try {
    const part = join(designRoot, 'tomflix', 'foundations', 'colors');
    mkdirSync(part, { recursive: true });
    cpSync(fixtureOf('colors-typed-exports'), join(part, 'direction.component.ts'));
    writeFileSync(
      join(designRoot, 'tomflix', 'merged.json'),
      JSON.stringify({ 'foundations/colors': { variant: 'a' } }),
    );
    const workspace = fileURLToPath(new URL('../../..', import.meta.url));
    const themeCssModule = themeCssModuleOf(workspace, workspace);

    const lines = await productThemeTokenLines({ designRoot, product: 'tomflix', themeCssModule });

    assert.ok(
      lines.some((line) => line.startsWith('Background: --et-surface-background')),
      lines.join('\n'),
    );
    assert.ok(
      lines.some((line) => line.startsWith('Accent: ')),
      lines.join('\n'),
    );

    const logo = join(designRoot, 'bridge-logo-d.ts');
    cpSync(fixtureOf('bridge-logo-d'), logo);
    const themes = cellThemesOf(
      await themeExportsOf(logo),
      [await themeExportsOf(join(part, 'direction.component.ts'))],
      { surface: { name: 'fallback' }, color: { name: 'fallback-color' } },
    ) as {
      colorThemes: { name: string }[];
      surfaceThemes: { name: string }[];
    } | null;

    assert.ok(themes, 'the cell gets no themes');
    assert.ok(
      themes.colorThemes.some((theme) => theme.name === 'suit-red'),
      JSON.stringify(themes),
    );
    assert.deepEqual(
      themes.surfaceThemes.map((theme) => theme.name).filter((name) => ['base', 'inverse'].includes(name)),
      ['base', 'inverse'],
    );
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('a cell gets a new theme import after a merge rewrites the theme part while Studio runs', () => {
  const projectRoot = mkdtempSync(join(tmpdir(), 'product-theme-'));
  try {
    const part = join(projectRoot, '.ethlete', 'design', 'tomflix', 'foundations', 'colors');
    const entry = join(part, 'direction.component.ts');
    mkdirSync(part, { recursive: true });
    writeFileSync(entry, "export const themes = { surfaceThemes: [{ background: '222 218 206' }] };");
    utimesSync(entry, new Date('2026-12-08T13:00:00Z'), new Date('2026-12-08T13:00:00Z'));
    writeFileSync(
      join(projectRoot, '.ethlete', 'design', 'tomflix', 'merged.json'),
      JSON.stringify({ 'foundations/colors': { variant: 'a' } }),
    );
    const before = readDesign(projectRoot).parts[0]?.themes ?? [];

    writeFileSync(entry, "export const themes = { surfaceThemes: [{ background: '244 245 241' }] };");
    const after = readDesign(projectRoot).parts[0]?.themes ?? [];

    assert.deepEqual(
      [...before, ...after].map((themeImport) => themeImport.split('?')[0]),
      [entry, entry],
    );
    assert.notDeepEqual(after, before, 'the merged theme keeps the import of before the merge');
  } finally {
    rmSync(projectRoot, { recursive: true, force: true });
  }
});

const sdkFixtureOf = (t: { after: (fn: () => void) => void }) => {
  const projectRoot = mkdtempSync(join(tmpdir(), 'product-theme-project-'));
  const sdkRoot = mkdtempSync(join(tmpdir(), 'product-theme-sdk-'));
  t.after(() => {
    rmSync(projectRoot, { recursive: true, force: true });
    rmSync(sdkRoot, { recursive: true, force: true });
  });
  const sdkDesign = join(sdkRoot, '.ethlete', 'design', 'sdk');
  const direction = join(sdkDesign, 'sketches', 'components-button', 'a');
  mkdirSync(direction, { recursive: true });
  writeFileSync(join(direction, 'direction.component.ts'), 'export default class A {}\n');
  mkdirSync(join(sdkDesign, 'components', 'button'), { recursive: true });
  writeFileSync(join(sdkDesign, 'components', 'button', 'button.ts'), 'export const v1 = true;\n');
  writeFileSync(join(sdkDesign, 'merged.json'), JSON.stringify({ 'components/button': { variant: 'a' } }));
  mkdirSync(join(projectRoot, '.ethlete', 'design', 'tomflix'), { recursive: true });

  return { projectRoot, sdkRoot, sdkSketch: join(sdkDesign, 'sketches', 'components-button', 'sketch.json') };
};

test('the SDK checkout is a second root: its v2 sketches are product sdk, its v1 parts stay unread', (t) => {
  const { projectRoot, sdkRoot, sdkSketch } = sdkFixtureOf(t);
  writeFileSync(sdkSketch, JSON.stringify({ target: 'components/button', status: 'in progress' }));

  const design = readDesign(projectRoot, undefined, sdkRoot);

  assert.deepEqual(
    design.sketches.map(({ product, id, directions }) => [product, id, directions.map(({ entry }) => entry)]),
    [
      [
        'sdk',
        'components-button',
        [join(sdkRoot, '.ethlete', 'design', 'sdk', 'sketches', 'components-button', 'a', 'direction.component.ts')],
      ],
    ],
  );
  assert.deepEqual(
    design.parts.map(({ product, part, inherited }) => [product, part, inherited]),
    [],
  );
  assert.deepEqual(readDesign(projectRoot).sketches, []);
});

test('a product named only in config.json is listed without a sketch or part', (t) => {
  const { projectRoot, sdkRoot } = sdkFixtureOf(t);
  writeFileSync(
    join(projectRoot, '.ethlete', 'design', 'config.json'),
    JSON.stringify({ products: { blog: { base: '@ethlete/components' } } }),
  );

  assert.deepEqual(readDesign(projectRoot, undefined, sdkRoot).products, ['tomflix', 'blog']);
});

test('productScaleVarsOf returns the spacing and radius values the merged foundations parts declare', (t) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-scale-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const writePart = (part: string, css: string) => {
    mkdirSync(join(designRoot, 'tomflix', part), { recursive: true });
    writeFileSync(join(designRoot, 'tomflix', part, 'direction.component.ts'), `@Component({ styles: \`${css}\` })`);
  };
  writePart('foundations/spacing', ':host { --et-spacing: 0.6rem; --s: 0.6rem; }');
  writePart('foundations/radius', ':host { --et-radius-sm: 1rem; --et-radius-full: 999px; --et-radius-sm-x: 2px; }');
  writePart(
    'foundations/typography',
    ":host { --et-font-family: 'Inter', sans-serif; --et-font-family-display: serif; }",
  );
  writePart('components/cta', ':host { --et-spacing: 2rem; }');
  writeFileSync(
    join(designRoot, 'tomflix', 'merged.json'),
    JSON.stringify({
      'foundations/spacing': {},
      'foundations/radius': {},
      'foundations/typography': {},
      'components/cta': {},
    }),
  );

  assert.deepEqual(productScaleVarsOf(designRoot, 'tomflix'), {
    '--et-spacing': '0.6rem',
    '--et-radius-sm': '1rem',
    '--et-radius-full': '999px',
    '--et-font-family': "'Inter', sans-serif",
  });
});

// Tom 10.12.: a product without merged themes draws its cells on the light neutral surface, not Studio's dark one.
test('a cell of a product without themes gets the fallback surface and colour', () => {
  const surface = { name: 'neutral-light' };
  const color = { name: 'neutral-ink' };

  assert.deepEqual(cellThemesOf({}, [{}], { surface, color }), { colorThemes: [color], surfaceThemes: [surface] });
  assert.deepEqual(cellThemesOf({ colorThemes: [{ name: 'accent' }] }, [], { surface, color }), {
    colorThemes: [{ name: 'accent' }],
    surfaceThemes: [surface],
  });
  assert.deepEqual(cellThemesOf({ surfaceThemes: [{ name: 'own' }] }, [], { surface, color }), {
    colorThemes: [],
    surfaceThemes: [{ name: 'own' }],
  });
});

test('a product with two merged colour parts gives a cell one theme per name and per semantic type', async () => {
  const design = fileURLToPath(new URL('../e2e/fixture-project/.ethlete/design', import.meta.url));
  const palette = await themeExportsOf(join(design, 'tomflix/sketches/foundations-farben/a/direction.component.ts'));
  const colors = await themeExportsOf(fixtureOf('colors-typed-exports'));

  const { colorThemes, surfaceThemes } = cellThemesOf({}, [palette, colors], {
    surface: { name: 'fallback' },
    color: { name: 'fallback-color' },
  }) as { colorThemes: { name: string; type?: string }[]; surfaceThemes: { name: string }[] };

  const names = colorThemes.map(({ name }) => name);
  const types = colorThemes.flatMap(({ type }) => (type ? [type] : []));
  assert.deepEqual(names, [...new Set(names)], JSON.stringify(names));
  assert.deepEqual(types, [...new Set(types)], JSON.stringify(colorThemes.map(({ name, type }) => [name, type])));
  assert.ok(
    ['brand', 'suit-red', 'success'].every((name) => names.includes(name)),
    names.join(),
  );
  assert.equal(
    colorThemes.find(({ type }) => type === 'success'),
    (colors.colorThemes as { type?: string }[]).find(({ type }) => type === 'success'),
  );
  const surfaces = surfaceThemes.map(({ name }) => name);
  assert.deepEqual(surfaces, [...new Set(surfaces)], surfaces.join());
});

test('every utility class the create output names exists in the drawing stylesheet', async () => {
  const lines = drawingUtilityLines([
    'Background: --et-surface-background, --et-surface-next-background',
    'Text: --et-surface-text',
    'Border: --et-surface-border',
    'Interaction (mix only, e.g. color-mix 12-20%): --et-surface-tint',
    'Accent: --et-tone-fill, --et-tone-on-fill, --et-tone-text',
  ]);
  const named = lines
    .join('\n')
    .match(/\b(?:hover:)?(?:bg|text|border|rounded|font|p|px|m|gap|w)-[a-z0-9-]+\b/gu)
    ?.filter((name) => !/-<|-n$/u.test(name));
  const design = mkdtempSync(join(tmpdir(), 'utility-lines-'));

  try {
    assert.ok(named?.length, lines.join('\n'));
    mkdirSync(join(design, 'p'), { recursive: true });
    writeFileSync(join(design, 'p', 'a.ts'), `export const t = '${[...new Set(named)].join(' ')}';`);
    const css = await drawingUtilities(design).css();

    for (const name of new Set(named)) {
      assert.ok(css.includes(`.${name.replace(':', '\\:')}`), `${name} is named but not generated`);
    }
  } finally {
    rmSync(design, { recursive: true, force: true });
  }
});

test('the create output names no colour utility for a token the product does not define', () => {
  const text = drawingUtilityLines([
    'Background: --et-surface-background',
    'Interaction (mix only, e.g. color-mix 12-20%): none defined',
  ]).join('\n');

  assert.match(text, /bg-surface-background/u);
  assert.doesNotMatch(text, /surface-tint|tone-fill/u);
});

test('the configured surfaces travel with the type and elevation an open sketch defines for them', () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-theme-'));
  try {
    const design = fileURLToPath(new URL('../e2e/fixture-project/.ethlete/design', import.meta.url));
    cpSync(join(design, 'tomflix'), join(designRoot, 'tomflix'), { recursive: true });
    writeFileSync(
      join(designRoot, 'config.json'),
      JSON.stringify({ products: { tomflix: { themes: { surface: ['surface-1', 'surface-2', 'dark'] } } } }),
    );

    const entries = productThemeImportsOf(designRoot, 'tomflix');

    assert.deepEqual(configSurfacesOf(entries), ['surface-1', 'surface-2', 'dark']);
    assert.deepEqual(configSurfaceDefinitionsOf(entries), [
      { name: 'surface-1', type: 'dark', elevation: 0 },
      { name: 'surface-2', type: 'dark', elevation: 1 },
    ]);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('the rules a foundations part puts on an SDK class travel to every cell in the product layer, as listed', () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-theme-'));
  try {
    const part = join(designRoot, 'radwerk', 'foundations', 'typography');
    mkdirSync(part, { recursive: true });
    writeFileSync(
      join(part, 'direction.component.ts'),
      "@Component({ selector: 'x', template: '', styles: ['@layer components { .et-button { text-transform: uppercase; letter-spacing: 0.2em; } .hero { gap: 1px } }'] }) export class X {}",
    );
    writeFileSync(
      join(designRoot, 'radwerk', 'merged.json'),
      JSON.stringify({ 'foundations/typography': { variant: 'a' } }),
    );

    const entry = productThemeImportsOf(designRoot, 'radwerk').find((file) => file.startsWith('studio:sdk-rules?'));
    const css = new URLSearchParams(entry?.slice('studio:sdk-rules?'.length)).get('css') ?? '';

    assert.match(
      css,
      /^@layer components \{\n\.et-button \{ text-transform: uppercase; letter-spacing: 0\.2em; \}\n\}$/u,
    );
    assert.deepEqual(sdkRulesOf(productThemeImportsOf(designRoot, 'radwerk')), css);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});
