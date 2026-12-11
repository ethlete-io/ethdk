import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { placedColorPairsOf } from './placed-color-pairs';
import { PlacedColorPair } from './theme-contrast';

type StudioPairsOf = (designRoot: string, product: string) => PlacedColorPair[];

const STUDIO_SERVER = '../../../../../../apps/studio-v2/server/placed-color-pairs.mts';

let studioPairsOf: StudioPairsOf;

beforeAll(async () => {
  ({ placedColorPairsOf: studioPairsOf } = await vi.importActual<{ placedColorPairsOf: StudioPairsOf }>(STUDIO_SERVER));
});

const NOTE = [
  "import { Component } from '@angular/core';",
  "@Component({ selector: 'et-shop-note', template: '<p class=\"note\">Geöffnet</p>' })",
  'export class Note {}',
  "@Component({ selector: 'et-shop-note-board', template: '<et-shop-note />', imports: [Note] })",
  'export default class DirectionComponent {}',
].join('\n');

const wrapperOf = (selector: string, template: string, imports: Record<string, string>) =>
  [
    "import { Component } from '@angular/core';",
    ...Object.entries(imports).map(([name, part]) => `import { ${name} } from '@design/${part}';`),
    `@Component({ selector: '${selector}', template: \`${template}\`, imports: [${Object.keys(imports).join(', ')}] })`,
    `export ${selector.endsWith('-board') ? 'default class DirectionComponent' : 'class Section'} {}`,
  ].join('\n');

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const productOf = (parts: Record<string, string>) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'placed-color-pairs-'));
  roots.push(designRoot);
  for (const [part, source] of Object.entries(parts)) {
    mkdirSync(join(designRoot, 'shop', part), { recursive: true });
    writeFileSync(join(designRoot, 'shop', part, 'direction.component.ts'), source);
  }
  writeFileSync(
    join(designRoot, 'shop', 'merged.json'),
    JSON.stringify(Object.fromEntries(Object.keys(parts).map((part) => [part, { variant: 'a' }]))),
  );

  return designRoot;
};

const homeWith = (template: string) =>
  productOf({
    'components/note': NOTE,
    'pages/home': wrapperOf('et-shop-home-board', template, { Note: 'components/note' }),
  });

describe('placedColorPairsOf', () => {
  it.each([
    ['the default colour', '<section etProvideSurface="dark"><et-shop-note /></section>', []],
    ['a colour bound from an unreadable value', '<section [etProvideColor]="tone"><et-shop-note /></section>', []],
    [
      'a colour on a surface',
      '<section etProvideSurface="dark" etProvideColor="brand-dark"><et-shop-note /></section>',
      [{ color: 'brand-dark', surface: 'dark', raise: 0 }],
    ],
    [
      'a colour on the base raised by an auto surface',
      '<section etProvideColor="sky"><div etAutoSurface><et-shop-note /></div></section>',
      [{ color: 'sky', surface: null, raise: 1 }],
    ],
  ])('places %s as the Studio server reads it', async (_, template, pairs) => {
    const designRoot = homeWith(template);

    await expect(placedColorPairsOf(join(designRoot, 'shop'))).resolves.toEqual(pairs);
    expect(studioPairsOf(designRoot, 'shop')).toEqual(pairs);
  });

  it('pairs each colour only with the surface it sits on at that place, never across places', async () => {
    const designRoot = homeWith(
      '<section etProvideSurface="dark" etProvideColor="brand-dark"><et-shop-note /></section>' +
        '<section etProvideColor="sky"><div etAutoSurface><et-shop-note /></div></section>',
    );

    await expect(placedColorPairsOf(join(designRoot, 'shop'))).resolves.toEqual([
      { color: 'brand-dark', surface: 'dark', raise: 0 },
      { color: 'sky', surface: null, raise: 1 },
    ]);
  });

  it('inherits the surface a part sits in from its user', async () => {
    const designRoot = productOf({
      'components/note': NOTE,
      'components/section': wrapperOf('et-shop-section', '<div etProvideColor="sky"><et-shop-note /></div>', {
        Note: 'components/note',
      }),
      'pages/home': wrapperOf('et-shop-home-board', '<main etProvideSurface="dark"><et-shop-section /></main>', {
        Section: 'components/section',
      }),
    });

    await expect(placedColorPairsOf(join(designRoot, 'shop'))).resolves.toEqual([
      { color: 'sky', surface: 'dark', raise: 0 },
    ]);
  });
});
