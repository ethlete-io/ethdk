import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { checkDesign } from './check';

const checkout = () => mkdtempSync(join(tmpdir(), 'cli-design-check-v2-'));

describe('checkDesign on a Studio v2 product', () => {
  it('refuses with one line instead of reporting the v2 parts as broken v1 parts', async () => {
    const target = checkout();
    const product = join(target, '.ethlete', 'design', 'tomflix');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const logs = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    mkdirSync(join(product, 'components', 'film-card'), { recursive: true });
    writeFileSync(join(product, 'merged.json'), '{ "components/film-card": { "variant": "a" } }\n');
    writeFileSync(join(product, 'components', 'film-card', 'direction.component.ts'), 'export default class {}\n');
    writeFileSync(join(target, '.ethlete', 'design', 'config.json'), '{ "products": { "tomflix": {} } }\n');

    await expect(
      checkDesign({
        target,
        argv: ['--product', 'tomflix', '--part', 'components/film-card'],
        invocation: 'et design',
      }),
    ).resolves.toBe(2);
    expect(errors.mock.calls.map((call) => call.join(' '))).toEqual([
      'tomflix is a Studio v2 product: checks run in Studio.',
    ]);
    expect(logs).not.toHaveBeenCalled();
    errors.mockRestore();
    logs.mockRestore();
  });

  const productA = () => {
    const target = checkout();

    cpSync(resolve(__dirname, '__fixtures__', 'product-a-colors'), target, { recursive: true });

    return target;
  };

  const run = async (target: string, argv: string[]) => {
    const logs = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const code = await checkDesign({ target, argv, invocation: 'et design' });
    const lines = [...logs.mock.calls, ...errors.mock.calls].map((call) => call.join(' '));

    logs.mockRestore();
    errors.mockRestore();

    return { code, lines };
  };

  it('reports the surface levels of the product-a theme whose backgrounds barely differ, once per theme', async () => {
    const { code, lines } = await run(productA(), ['--product', 'product-a']);
    const file = '.ethlete/design/product-a/foundations/colors/direction.component.ts';

    expect(code).toBe(1);
    expect(lines.filter((line) => line.startsWith('SURFACE-LEVELS'))).toEqual([
      `SURFACE-LEVELS ${file}: light surface levels page (elevation 0) and card (elevation 1): background ΔE 2.86, ` +
        'own border (ΔE 2.05), under 5: a surface on card barely shows on page. Move the backgrounds apart, ' +
        'or override border or text of card.',
      `SURFACE-LEVELS ${file}: light surface levels card (elevation 1) and raised (elevation 2): same background ` +
        '(ΔE 0), own border (ΔE 3.65), under 5: a surface on raised barely shows on card. Move the backgrounds ' +
        'apart, or override border or text of raised.',
    ]);
  });

  it('takes the surface level threshold from the product config: 2 drops card on page (ΔE 2.86), keeps raised on card', async () => {
    const target = productA();
    const config = join(target, '.ethlete', 'design', 'config.json');
    const json = JSON.parse(readFileSync(config, 'utf8')) as { products: Record<string, Record<string, unknown>> };

    json.products['product-a'] = { ...json.products['product-a'], surfaceLevelMinDeltaE: 2 };
    writeFileSync(config, JSON.stringify(json));

    const { lines } = await run(target, ['--product', 'product-a']);

    expect(lines.filter((line) => line.startsWith('SURFACE-LEVELS'))).toEqual([
      'SURFACE-LEVELS .ethlete/design/product-a/foundations/colors/direction.component.ts: light surface levels ' +
        'card (elevation 1) and raised (elevation 2): same background (ΔE 0), own border (ΔE 3.65), under 2: a ' +
        'surface on raised barely shows on card. Move the backgrounds apart, or override border or text of raised.',
    ]);
  });

  it('reports each product-a surface theme off the SDK names with its new name, once per theme', async () => {
    const { code, lines } = await run(productA(), ['--product', 'product-a']);
    const file = '.ethlete/design/product-a/foundations/colors/direction.component.ts';
    const scheme =
      'in the SDK scheme (<type> at 0, <type>-elevated, <type>-elevated-<n>, <type>-sunken below 0); a rename ' +
      'changes the theme and each use of it.';

    expect(code).toBe(1);
    expect(lines.filter((line) => line.startsWith('SURFACE-NAMES'))).toEqual([
      `SURFACE-NAMES ${file}: surface theme page (light, elevation 0) is named light ${scheme}`,
      `SURFACE-NAMES ${file}: surface theme card (light, elevation 1) is named light-elevated ${scheme}`,
      `SURFACE-NAMES ${file}: surface theme raised (light, elevation 2) is named light-elevated-2 ${scheme}`,
    ]);
  });

  it('passes a theme whose levels stand apart but whose names are off the SDK scheme, with each name as a hint', async () => {
    const target = productA();
    const file = join(target, '.ethlete/design/product-a/foundations/colors/direction.component.ts');
    const level = (name: string, elevation: number, background: string) =>
      `{ name: '${name}', type: 'light', elevation: ${elevation}, background: '${background}', border: '${background}' }`;

    writeFileSync(
      file,
      `export const surfaceThemes = [${level('page', 0, '255 255 255')}, ` +
        `${level('card', 1, '228 228 231')}, ${level('raised', 2, '200 200 205')}];\n`,
    );
    const { code, lines } = await run(target, ['--product', 'product-a']);

    expect(code).toBe(0);
    expect(lines.filter((line) => line.startsWith('SURFACE-NAMES'))).toHaveLength(3);
    expect(lines.at(-1)).toBe('0 finding(s) and 3 hints; the other checks of a Studio v2 product run in Studio.');
  });

  it('reports nothing from the surface level rule for a part check', async () => {
    const { lines } = await run(productA(), ['--product', 'product-a', '--part', 'foundations/colors']);

    expect(lines.some((line) => line.includes('SURFACE-LEVELS'))).toBe(false);
  });

  const themeAt = '.ethlete/design/product-a/foundations/colors/direction.component.ts';
  const themeFile = (target: string) =>
    join(target, '.ethlete/design/product-a/foundations/colors/direction.component.ts');

  it('reports no SDK theme rule for a product without a base, and all three with the SDK base', async () => {
    const target = productA();
    const config = join(target, '.ethlete', 'design', 'config.json');
    const file = themeFile(target);

    writeFileSync(file, readFileSync(file, 'utf8').replaceAll("colorMuted: '84 88 96'", "colorMuted: '160 160 160'"));

    const withBase = await run(target, ['--product', 'product-a']);
    const kinds = (lines: string[]) => [...new Set(lines.map((line) => line.split(' ')[0]))].sort();

    expect(kinds(withBase.lines)).toEqual(expect.arrayContaining(['CONTRAST', 'SURFACE-LEVELS', 'SURFACE-NAMES']));

    writeFileSync(config, '{ "products": { "product-a": {} } }\n');

    const withoutBase = await run(target, ['--product', 'product-a']);

    expect(withoutBase.code).toBe(0);
    expect(kinds(withoutBase.lines)).not.toEqual(expect.arrayContaining(['SURFACE-LEVELS']));
    expect(withoutBase.lines.filter((line) => /^(CONTRAST|SURFACE-)/u.test(line))).toEqual([]);
  });

  it('reports no contrast finding for product-a, whose text and tones all reach their threshold', async () => {
    const { lines } = await run(productA(), ['--product', 'product-a']);

    expect(lines.filter((line) => line.startsWith('CONTRAST'))).toEqual([]);
  });

  it('reports one contrast finding for too light muted text and one for a weak on-fill, once per theme', async () => {
    const target = productA();
    const file = themeFile(target);

    writeFileSync(
      file,
      readFileSync(file, 'utf8')
        .replaceAll("colorMuted: '84 88 96'", "colorMuted: '160 160 160'")
        .replace("swatch('154 205 205', '17 40 90'", "swatch('154 205 205', '236 244 244'"),
    );
    const { code, lines } = await run(target, ['--product', 'product-a']);
    const at = '.ethlete/design/product-a/foundations/colors/direction.component.ts';

    expect(code).toBe(1);
    // Tom 11.12.: a tint has no fixed colours to change; a fix only names another tint theme or a colorThemeVariants swap.
    expect(
      lines.filter(
        (line) => line.startsWith('CONTRAST') && /\b(onColor|inkColor|color) of\b|Change on|Adjust ink/u.test(line),
      ),
    ).toEqual([]);
    expect(lines.filter((line) => line.startsWith('CONTRAST'))).toEqual([
      `CONTRAST ${at}: surface muted text (colorMuted) under 4.5:1 on its background: page 2.4:1, card 2.6:1, ` +
        'raised 2.6:1. Darken or lighten colorMuted on these levels.',
      `CONTRAST ${at}: colour theme accent: on-fill under 4.5:1 on the fill: rest 1.5:1, hover 2.0:1, ` +
        'focus 2.0:1, active 2.5:1. Fill with another tint theme of the product whose on-fill reads.',
    ]);
  });

  const withNoteOnHome = (target: string, wrapper: string) => {
    const product = join(target, '.ethlete/design/product-a');
    const file = themeFile(target);
    const parts = {
      'components/note': [
        "import { Component } from '@angular/core';",
        "@Component({ selector: 'et-shop-note', template: '<p>Geöffnet</p>' })",
        'export class Note {}',
        "@Component({ selector: 'et-shop-note-board', template: '<et-shop-note />', imports: [Note] })",
        'export default class DirectionComponent {}',
      ],
      'pages/home': [
        "import { Component } from '@angular/core';",
        "import { Note } from '@design/components/note';",
        `@Component({ selector: 'et-shop-home-board', template: \`${wrapper}\`, imports: [Note] })`,
        'export default class DirectionComponent {}',
      ],
    };

    for (const [part, lines] of Object.entries(parts)) {
      mkdirSync(join(product, part), { recursive: true });
      writeFileSync(join(product, part, 'direction.component.ts'), lines.join('\n'));
    }
    const merged = JSON.parse(readFileSync(join(product, 'merged.json'), 'utf8')) as Record<string, unknown>;
    writeFileSync(
      join(product, 'merged.json'),
      JSON.stringify({ ...merged, 'components/note': { variant: 'a' }, 'pages/home': { variant: 'a' } }),
    );
    writeFileSync(file, readFileSync(file, 'utf8').replace("'17 40 90', '22 108 110'", "'17 40 90', '170 215 215'"));

    return target;
  };

  it('reports one tone-text finding for a non-default tint a user places on a surface it does not read on', async () => {
    const target = withNoteOnHome(
      productA(),
      '<section etProvideSurface="card" etProvideColor="accent"><et-shop-note /></section>',
    );
    const { lines } = await run(target, ['--product', 'product-a']);

    expect(lines.filter((line) => line.startsWith('CONTRAST') && line.includes('tone text'))).toEqual([
      `CONTRAST ${themeAt}: colour theme accent (placed): tone text under 4.5:1 on surface levels it shows on: ` +
        "card rest 1.5:1, hover 2.1:1, focus 2.1:1, active 1.5:1 (fix: colorThemeVariants { accent: 'brand' } " +
        'on card, or use brand or success or warning or error there).',
    ]);
  });

  it('reports no tone-text finding for the same tint while no user places it', async () => {
    const target = withNoteOnHome(productA(), '<section etProvideSurface="card"><et-shop-note /></section>');
    const { lines } = await run(target, ['--product', 'product-a']);

    expect(lines.filter((line) => line.startsWith('CONTRAST') && line.includes('tone text'))).toEqual([]);
  });

  it('reports nothing from the contrast rule for a part check', async () => {
    const target = productA();
    const file = themeFile(target);

    writeFileSync(file, readFileSync(file, 'utf8').replaceAll("colorMuted: '84 88 96'", "colorMuted: '160 160 160'"));
    const { lines } = await run(target, ['--product', 'product-a', '--part', 'foundations/colors']);

    expect(lines.some((line) => line.includes('CONTRAST'))).toBe(false);
  });

  it('reports a dead page link as a hint that does not fail the check', async () => {
    const target = productA();
    cpSync(resolve(__dirname, '__fixtures__', 'product-a-pages'), target, { recursive: true });
    const start = join(target, '.ethlete/design/product-a/pages/start/direction.component.ts');
    writeFileSync(start, readFileSync(start, 'utf8').replace('<main>', '<main><a href="/workshop">Workshop</a>'));

    const { lines } = await run(target, ['--product', 'product-a']);
    const failing = lines.filter((line) => /^(SURFACE-LEVELS|CONTRAST)/u.test(line));
    const hinted = lines.filter((line) => /^(SURFACE-NAMES|DEAD-LINK)/u.test(line));

    expect(lines.filter((line) => line.startsWith('DEAD-LINK'))).toEqual([
      'DEAD-LINK .ethlete/design/product-a/pages/start/direction.component.ts: link /workshop opens no ' +
        'page; set on pages/start. Draw the page it leads to (pages/<name> for /<name>), or point the link at ' +
        'an existing page.',
    ]);
    expect(lines.at(-1)).toBe(
      `${failing.length} finding(s) and ${hinted.length} hints; the other checks of a Studio v2 product run in Studio.`,
    );
  });

  it('reports nothing for a theme whose levels stand clearly apart', async () => {
    const target = productA();
    const file = join(target, '.ethlete/design/product-a/foundations/colors/direction.component.ts');
    const level = (name: string, elevation: number, background: string) =>
      `{ name: '${name}', type: 'light', elevation: ${elevation}, background: '${background}', border: '${background}' }`;

    writeFileSync(
      file,
      `export const surfaceThemes = [${level('light', 0, '255 255 255')}, ` +
        `${level('light-elevated', 1, '228 228 231')}, ${level('light-elevated-2', 2, '200 200 205')}];\n`,
    );
    const { code, lines } = await run(target, ['--product', 'product-a']);

    expect(code).toBe(0);
    expect(lines.some((line) => line.includes('SURFACE-LEVELS') || line.includes('SURFACE-NAMES'))).toBe(false);
  });
});
