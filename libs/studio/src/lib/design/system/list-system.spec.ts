import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { DESIGN_DIR, readConfig } from '../design-config';
import { createTestDesignServer } from '../design-server.fixtures';
import { warningProblemsOf } from './check-system';
import { gridReportOf } from './grid-report';
import { groupsOf, listSystem } from './list-system';
import { resolveProduct } from './resolve-product';
import { createProduct } from '../product-command';
import { recordMerged } from './sketch/merged-parts';
import { createSketch, variantDirOf } from './sketch/sketch';
import { createSystemModules, productModuleIdOf } from './system-modules';

const cwd = process.cwd();
const closing: (() => Promise<void>)[] = [];

afterEach(async () => {
  await Promise.all(closing.splice(0).map((close) => close()));
  process.chdir(cwd);
});

const acme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-list-'));

  cpSync(join(__dirname, '__fixtures__'), target, { recursive: true });

  return target;
};

const write = (target: string, path: string, content: string) => {
  mkdirSync(dirname(join(target, DESIGN_DIR, path)), { recursive: true });
  writeFileSync(join(target, DESIGN_DIR, path), content);
};

const list = async (target: string, products: string[]) => {
  const config = readConfig(target) ?? {};
  const vite = await createTestDesignServer({ target, config, listen: false });

  closing.push(() => vite.close());

  return listSystem({
    target,
    system: createSystemModules({ target, config }),
    products,
    load: ({ file, product }) => vite.ssrLoadModule(productModuleIdOf({ file, product })),
  });
};

describe('listSystem', () => {
  it("lists each part's origin, note and states, and the product's presets and schemes", async () => {
    const [product] = await list(acme(), ['acme']);

    expect(product).toMatchObject({
      name: 'acme',
      base: '.ethlete/design/acme-base',
      presets: { phone: { width: 390, height: 844 }, desktop: { width: 1280 } },
      schemes: ['light', 'dark'],
      themes: { surface: [], color: [] },
      problems: [],
    });
    expect(product?.parts.map(({ layer, name, origin, states }) => [`${layer}/${name}`, origin, states])).toEqual([
      ['foundations/palette', 'product', ['default']],
      ['foundations/tokens', 'base', ['accent']],
      ['components/button', 'overridden', ['default', 'long']],
      ['components/card', 'base', ['default', 'long']],
      ['elements/hero', 'product', ['default']],
      ['pages/home', 'product', ['default', 'empty']],
    ]);
    expect(product?.parts.map(({ file }) => file)).toEqual([
      '.ethlete/design/acme/foundations/palette/palette.ts',
      '.ethlete/design/acme-base/foundations/tokens/tokens.ts',
      '.ethlete/design/acme/components/button/button.ts',
      '.ethlete/design/acme-base/components/card/card.ts',
      '.ethlete/design/acme/elements/hero/hero.ts',
      '.ethlete/design/acme/pages/home/home.ts',
    ]);
    expect(product?.parts.find((part) => part.name === 'button')?.note).toBe(
      'Pill shape, because Acme rounds every action.',
    );
    expect(product?.parts.every((part) => part.problems.length === 0)).toBe(true);
  });

  it('marks the colors part product new started as seeded until a sketch merge picks it', async () => {
    const target = mkdtempSync(join(tmpdir(), 'cli-design-list-'));

    expect(
      createProduct({ target, name: 'tomflix', colors: 'dark', accent: '#2dd4cc', source: '~/alter-katalog' }),
    ).toBeNull();

    const colorsOf = async () =>
      (await list(target, ['tomflix']))[0]?.parts.find((part) => `${part.layer}/${part.name}` === 'foundations/colors');

    expect((await colorsOf())?.seeded).toEqual({ colors: 'dark', accent: '#2dd4cc' });

    const config = readConfig(target)?.products?.['tomflix'] ?? {};

    recordMerged({
      product: resolveProduct({ target, name: 'tomflix', config }),
      parts: ['foundations/colors'],
      decision: { variant: 'a', decidedBy: 'user', at: '2026-11-29T15:00:00.000Z' },
    });

    expect((await colorsOf())?.seeded).toBeUndefined();
  }, 60_000);

  it('lists the pages that use a part through the import graph, also in a product that draws it as its base part', async () => {
    const [base, product] = await list(acme(), ['acme-base', 'acme']);
    const usedIn = (listed: typeof product, key: string) =>
      listed?.parts.find((part) => `${part.layer}/${part.name}` === key)?.usedIn;
    const home = [{ product: 'acme', part: 'pages/home' }];

    expect(usedIn(product, 'elements/hero')).toEqual(home);
    expect(usedIn(product, 'components/button')).toEqual(home);
    expect(usedIn(product, 'foundations/palette')).toEqual([]);
    expect(usedIn(product, 'pages/home')).toEqual([]);
    expect(usedIn(base, 'components/card')).toEqual(home);
    expect(usedIn(base, 'components/button')).toEqual([]);
  });

  it("lists the parts of the product that import a part directly as the part's users", async () => {
    const [product] = await list(acme(), ['acme']);
    const usedBy = (key: string) =>
      product?.parts
        .find((part) => `${part.layer}/${part.name}` === key)
        ?.usedBy.slice()
        .sort();

    expect(usedBy('components/button')).toEqual(['components/card', 'elements/hero']);
    expect(usedBy('components/card')).toEqual(['pages/home']);
    expect(usedBy('elements/hero')).toEqual(['pages/home']);
    expect(usedBy('pages/home')).toEqual([]);
  });

  it("lists the family a part's design names, and none for a part without one", async () => {
    const target = acme();

    write(
      target,
      'acme/components/pin/pin.ts',
      `import { definePart, drawing } from '@design-system';
export default definePart({ note: '', family: 'components/button', describe: { rest: 'at rest' }, states: { rest: {} }, render: () => drawing({ body: '<i></i>', styles: '' }) });
`,
    );

    const [product] = await list(target, ['acme']);
    const familyOf = (key: string) => product?.parts.find((part) => `${part.layer}/${part.name}` === key)?.family;

    expect(familyOf('components/pin')).toBe('components/button');
    expect(familyOf('components/button')).toBeUndefined();
  });

  it('flags the base parts no part of the product imports as unused in the product', async () => {
    const target = acme();
    const home = join(target, DESIGN_DIR, 'acme/pages/home/home.ts');
    const flagged = (listed: Awaited<ReturnType<typeof list>>[number] | undefined) =>
      listed?.parts.filter((part) => part.unusedInProduct).map((part) => `${part.layer}/${part.name}`);

    expect(flagged((await list(target, ['acme']))[0])).toEqual([]);

    writeFileSync(home, readFileSync(home, 'utf8').replace(/^import card .*$/mu, 'const card = hero;'));
    const [base, product] = await list(target, ['acme-base', 'acme']);

    expect(flagged(product)).toEqual(['components/card']);
    expect(flagged(base)).toEqual([]);
  });

  it('lists the tokens part as used by every page of each product that draws under it, though no page imports it', async () => {
    const [base, product] = await list(acme(), ['acme-base', 'acme']);
    const tokens = (listed: typeof product) =>
      listed?.parts.find((part) => `${part.layer}/${part.name}` === 'foundations/tokens')?.usedIn;

    expect(tokens(product)).toEqual([{ product: 'acme', part: 'pages/home' }]);
    expect(tokens(base)).toEqual([{ product: 'acme', part: 'pages/home' }]);
  });

  it('lists every part a product names as tokens as used by its pages, and skips a named part that does not exist', async () => {
    const target = acme();
    const configFile = join(target, DESIGN_DIR, 'config.json');
    const config = JSON.parse(readFileSync(configFile, 'utf8'));

    config.products.acme.tokens = ['foundations/tokens', 'foundations/missing', 'foundations/palette'];
    writeFileSync(configFile, JSON.stringify(config));

    const [product] = await list(target, ['acme']);
    const usedIn = (part: string) => product?.parts.find((listed) => `${listed.layer}/${listed.name}` === part)?.usedIn;

    expect(usedIn('foundations/tokens')).toEqual([{ product: 'acme', part: 'pages/home' }]);
    expect(usedIn('foundations/palette')).toEqual([{ product: 'acme', part: 'pages/home' }]);
  });

  it("lists each product's own theme names, not its base's", async () => {
    const target = acme();
    const file = join(target, DESIGN_DIR, 'config.json');
    const config = readConfig(target) ?? {};

    writeFileSync(
      file,
      JSON.stringify({
        products: {
          'acme-base': { ...config.products?.['acme-base'], themes: { surface: ['base-light'], color: ['base'] } },
          acme: { ...config.products?.['acme'], themes: { surface: ['light', 'dark'] } },
        },
      }),
    );

    const products = await list(target, ['acme', 'acme-base']);

    expect(products.map(({ name, themes }) => [name, themes])).toEqual([
      ['acme', { surface: ['light', 'dark'], color: [] }],
      ['acme-base', { surface: ['base-light'], color: ['base'] }],
    ]);
  });

  it('lists a declared logo as a data URL, and null when none is declared or the file is missing', async () => {
    const target = acme();
    const config = readConfig(target) ?? {};

    writeFileSync(join(target, 'mark.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    writeFileSync(
      join(target, DESIGN_DIR, 'config.json'),
      JSON.stringify({
        ...config,
        products: {
          ...config.products,
          acme: { ...config.products?.['acme'], logo: 'mark.svg' },
          'acme-base': { ...config.products?.['acme-base'], logo: 'missing.png' },
        },
      }),
    );

    const products = await list(target, ['acme', 'acme-base']);

    expect(products.map(({ name, logo }) => [name, logo])).toEqual([
      [
        'acme',
        `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')}`,
      ],
      ['acme-base', null],
    ]);
  });

  it('puts a rule problem and a load error on the part they belong to', async () => {
    const target = acme();

    write(target, 'acme/elements/hero/hero.css', '.acme-hero { color: #ff0000; }\n');
    write(target, 'acme/elements/broken/broken.ts', "throw new Error('broken on load');\n");

    const [product] = await list(target, ['acme']);
    const problemsOf = (name: string) => product?.parts.find((part) => part.name === name)?.problems ?? [];

    expect(problemsOf('hero')).toEqual([
      expect.objectContaining({ rule: 'HARD-CODED-COLOUR', file: '.ethlete/design/acme/elements/hero/hero.css' }),
    ]);
    expect(problemsOf('broken')).toEqual([
      expect.objectContaining({ rule: 'ORPHAN-PART' }),
      expect.objectContaining({ rule: 'LOAD', message: expect.stringContaining('broken on load') }),
    ]);
    expect(problemsOf('home')).toEqual([]);
  });

  it('loads the part modules while the rule problems are still running', async () => {
    const target = acme();
    const config = readConfig(target) ?? {};
    const system = createSystemModules({ target, config });
    const loaded: string[] = [];
    let release: () => void = () => undefined;
    const ruled = new Promise<void>((resolve) => (release = resolve));
    const listing = listSystem({
      target,
      system,
      products: ['acme'],
      load: ({ file }) => {
        loaded.push(file);

        return Promise.resolve({ default: { states: {}, render: () => '' } });
      },
      problemsOf: () => ruled.then(() => []),
    });

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(loaded.length).toBe(system.productOf('acme')?.parts.length);
    release();
    await listing;
  });

  it('logs one line per phase: the page reach, the reads, rules and part modules of each product, and the whole listing', async () => {
    const target = acme();
    const system = createSystemModules({ target, config: readConfig(target) ?? {} });
    const lines: string[] = [];

    await listSystem({
      target,
      system,
      products: ['acme'],
      load: () => Promise.resolve({ default: { states: {}, render: () => '' } }),
      problemsOf: () => [],
      log: (line) => lines.push(line),
    });

    const parts = system.productOf('acme')?.parts.length;

    expect(lines.map((line) => line.replace(/\d+ ms$/, 'N ms'))).toEqual([
      'system page reach N ms',
      'system reads acme N ms',
      'system rules acme N ms',
      `system part modules acme ${parts} N ms`,
      `system part modules ${parts} N ms`,
      'system total N ms',
    ]);
  });

  it('lists the states a problem of the part is placed at', async () => {
    const target = acme();
    const config = readConfig(target) ?? {};
    const vite = await createTestDesignServer({ target, config, listen: false });

    closing.push(() => vite.close());

    const [product] = await listSystem({
      target,
      system: createSystemModules({ target, config }),
      products: ['acme'],
      load: ({ file, product }) => vite.ssrLoadModule(productModuleIdOf({ file, product })),
      problemsOf: (_name, resolved) =>
        resolved.parts
          .filter((part) => part.name === 'home')
          .map((part) => ({ rule: 'R', file: part.file, message: 'm', states: ['empty'] })),
    });
    const partOf = (name: string) => product?.parts.find((part) => part.name === name);

    expect(partOf('home')?.problemStates).toEqual(['empty']);
    expect(partOf('hero')).not.toHaveProperty('problemStates');
  });

  it('keeps a warning-rule problem out of the problems of every part and product', async () => {
    const target = acme();

    write(target, 'acme/elements/hero/shared/helpers.ts', 'export const unusedHelper = 1;\n');

    const config = readConfig(target) ?? {};
    const warned = warningProblemsOf(resolveProduct({ target, name: 'acme', config: config.products?.['acme'] ?? {} }));
    const [product] = await list(target, ['acme']);

    expect(warned.map((problem) => problem.rule)).toEqual(expect.arrayContaining(['UNUSED-EXPORT', 'TOKEN-SELECTOR']));
    expect([...(product?.problems ?? []), ...(product?.parts.flatMap((part) => part.problems) ?? [])]).toEqual([]);
  });

  it('lists the component file a part implements, by its own path or by its route link', async () => {
    const target = acme();

    write(
      target,
      'acme/components/chip/chip.ts',
      "import { definePart, drawing } from '@design-system';\nexport default definePart({ implements: 'libs/chip/chip.component.ts', describe: { default: 'at rest' }, states: { default: {} }, render: () => drawing({ body: '' }) });\n",
    );
    write(
      target,
      'acme/elements/panel/panel.ts',
      "import { definePart, drawing } from '@design-system';\nexport default definePart({ implements: { route: '/', component: './libs/panel.component.ts' }, describe: { default: 'at rest' }, states: { default: {} }, render: () => drawing({ body: '' }) });\n",
    );

    const [product] = await list(target, ['acme']);
    const implementsOf = (name: string) => product?.parts.find((part) => part.name === name)?.implements;

    expect(implementsOf('chip')).toBe('libs/chip/chip.component.ts');
    expect(implementsOf('panel')).toBe('libs/panel.component.ts');
    expect(implementsOf('hero')).toBeUndefined();
  });

  it("lists a part's widths when they are a list of positive numbers, and a WIDTHS problem when they are not", async () => {
    const target = acme();
    const withWidths = (path: string, widths: string) => {
      const file = join(target, DESIGN_DIR, path);

      writeFileSync(file, readFileSync(file, 'utf8').replace('  states:', `  widths: ${widths},\n  states:`));
    };

    withWidths('acme/elements/hero/hero.ts', '[320, 640]');
    withWidths('acme/foundations/palette/palette.ts', '[]');

    const [product] = await list(target, ['acme']);
    const partOf = (name: string) => product?.parts.find((part) => part.name === name);

    expect(partOf('hero')?.widths).toEqual([320, 640]);
    expect(partOf('hero')?.problems).toEqual([]);
    expect(partOf('palette')).not.toHaveProperty('widths');
    expect(partOf('palette')?.problems).toEqual([expect.objectContaining({ rule: 'WIDTHS' })]);
    expect(partOf('button')).not.toHaveProperty('widths');
  });

  it("lists a part's motions without their play", async () => {
    const target = acme();
    const file = join(target, DESIGN_DIR, 'acme/elements/hero/hero.ts');

    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace(
        '  states:',
        "  motions: { fold: { from: 'default', to: 'default', at: [100], play: () => undefined } },\n  states:",
      ),
    );

    const [product] = await list(target, ['acme']);

    expect(product?.parts.find((part) => part.name === 'hero')?.motions).toEqual({
      fold: { from: 'default', to: 'default', at: [100] },
    });
    expect(product?.parts.find((part) => part.name === 'palette')).not.toHaveProperty('motions');
  });

  it('lists the sentence each state declares, and none for a blank or unknown one', async () => {
    const target = acme();
    const file = join(target, DESIGN_DIR, 'acme/elements/hero/hero.ts');

    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace(
        "describe: { default: 'The hero of the first film; check its title.' },",
        "describe: { default: ' The first film; check its title. ', gone: 'No such state.' } as never,",
      ),
    );

    const [product] = await list(target, ['acme']);

    expect(product?.parts.find((part) => part.name === 'hero')?.descriptions).toEqual({
      default: 'The first film; check its title.',
    });
    expect(product?.parts.find((part) => part.name === 'palette')?.descriptions).toEqual({
      default: 'The accent swatch; check its colour.',
    });
  });

  it("lists a part's known interactions once each, and an INTERACTIONS problem for an unknown one", async () => {
    const target = acme();
    const hero = join(target, DESIGN_DIR, 'acme/elements/hero/hero.ts');

    writeFileSync(
      hero,
      readFileSync(hero, 'utf8').replace(
        '  states:',
        "  controls: { go: { kind: 'button', input: ['pointer'] } },\n  interactions: ['hover', 'pressed', 'hover'],\n  states:",
      ),
    );

    const [product] = await list(target, ['acme']);
    const partOf = (name: string) => product?.parts.find((part) => part.name === name);

    expect(partOf('button')?.interactions).toEqual([]);
    expect(partOf('palette')?.interactions).toEqual([]);
    expect(partOf('hero')?.interactions).toEqual(['hover']);
    expect(partOf('hero')?.problems).toEqual([expect.objectContaining({ rule: 'INTERACTIONS' })]);
  });

  it("lists the cells of a part's grid that name a known state, each state once, and no grid without one", async () => {
    const target = acme();

    write(
      target,
      'acme/components/row/row.ts',
      `import { definePart, drawing } from '@design-system';
export default definePart({
  note: '',
  describe: { leaf: 'a leaf', hover: 'hovered', selected: 'selected', tree: 'a tree' },
  states: { leaf: {}, hover: {}, selected: {}, tree: {} },
  grid: {
    columns: ['rest', 'hover'],
    rows: { leaf: { rest: 'leaf', hover: 'hover' }, selected: { rest: 'selected', hover: 'leaf' }, gone: { rest: 'missing' as 'leaf' } },
  },
  render: () => drawing({ body: '<div>row</div>', styles: '' }),
});
`,
    );
    write(
      target,
      'acme/elements/hero/hero.ts',
      `import '@system/components/row';\n${readFileSync(join(target, DESIGN_DIR, 'acme/elements/hero/hero.ts'), 'utf8')}`,
    );

    const [product] = await list(target, ['acme']);
    const partOf = (name: string) => product?.parts.find((part) => part.name === name);

    expect(partOf('row')?.grid).toEqual({
      columns: ['rest', 'hover'],
      rows: ['leaf', 'selected'],
      cells: [
        { row: 'leaf', column: 'rest', state: 'leaf' },
        { row: 'leaf', column: 'hover', state: 'hover' },
        { row: 'selected', column: 'rest', state: 'selected' },
      ],
    });
    expect(partOf('row')?.problems).toEqual([]);
    expect(partOf('button')).not.toHaveProperty('grid');
  });

  it('loads a base part with the parts of the product that uses it', async () => {
    const target = acme();
    const config = readConfig(target) ?? {};
    const vite = await createTestDesignServer({ target, config, listen: false });

    closing.push(() => vite.close());

    const system = createSystemModules({ target, config });
    const card = system.partOf({ product: 'acme', part: 'components/card' })?.file ?? '';
    const drawCard = async (product: string) => {
      const loaded = (await vite.ssrLoadModule(productModuleIdOf({ file: card, product }))) as {
        default: { render: (props: { title: string }) => Promise<{ styles: string }> };
      };

      return (await loaded.default.render({ title: 'x' })).styles;
    };

    expect(await drawCard('acme')).toContain('border-radius: 999px');
    expect(await drawCard('acme-base')).not.toContain('border-radius');
  });

  it('draws a page with the element a sketch variant holds in place of the merged element', async () => {
    const target = acme();
    const config = readConfig(target) ?? {};
    const created = createSketch({
      product: resolveProduct({ target, name: 'acme', config: config.products?.['acme'] ?? {} }),
      sketch: { layer: 'elements', name: 'hero' },
      variants: ['a'],
    });

    if (typeof created === 'string') throw new Error(created);

    const hero = join(variantDirOf(created, 'a'), 'elements/hero/hero.ts');

    writeFileSync(hero, readFileSync(hero, 'utf8').replace('<h1>', '<h1 class="variant-a">'));

    const vite = await createTestDesignServer({ target, config, listen: false });

    closing.push(() => vite.close());

    const system = createSystemModules({ target, config });
    const drawHome = async (sketch: { target: string; variant: string } | null) => {
      const file = system.partOf({ product: 'acme', part: 'pages/home', sketch })?.file ?? '';
      const loaded = (await vite.ssrLoadModule(productModuleIdOf({ file, product: 'acme', sketch }))) as {
        default: { render: (props: { films: [] }) => Promise<{ body: string }> };
      };

      return (await loaded.default.render({ films: [] })).body;
    };

    expect(await drawHome({ target: 'elements/hero', variant: 'a' })).toContain('<h1 class="variant-a">');
    expect(await drawHome(null)).not.toContain('variant-a');
  });

  it('serves the CSS a part imports with its interactions forceable', async () => {
    const target = acme();

    writeFileSync(
      join(target, DESIGN_DIR, 'acme/components/button/button.css'),
      '.acme-button:hover { opacity: 0.8; }',
    );

    const config = readConfig(target) ?? {};
    const vite = await createTestDesignServer({ target, config, listen: false });

    closing.push(() => vite.close());

    const button = createSystemModules({ target, config }).partOf({ product: 'acme', part: 'components/button' });
    const loaded = (await vite.ssrLoadModule(productModuleIdOf({ file: button?.file ?? '', product: 'acme' }))) as {
      default: { render: (props: { label: string }) => { styles: string } };
    };

    expect(loaded.default.render({ label: 'x' }).styles).toContain(
      '.acme-button:is(:hover, [data-et-force~="hover"], [data-et-force~="active"])',
    );
  });
});

describe('groupsOf', () => {
  it('keeps each known state in the first group that names it and drops a group left empty', () => {
    const states = ['a', 'b', 'c'];

    expect(groupsOf(undefined, states)).toEqual({});
    expect(
      groupsOf(
        [
          { label: 'Eins', states: ['a', 'gone', 'b'] },
          { label: 'Zwei', states: ['b'] },
          { label: 7, states: ['c'] },
          { label: 'Drei', states: ['c'] },
        ],
        states,
      ),
    ).toEqual({
      groups: [
        { label: 'Eins', states: ['a', 'b'] },
        { label: 'Drei', states: ['c'] },
      ],
    });
  });
});

describe('gridReportOf', () => {
  it('sums up a grid, names a state it leaves out, and fails a state named twice or no state at all', () => {
    const states = ['a', 'b', 'c', 'd'];

    expect(gridReportOf(undefined, states)).toBeNull();
    expect(
      gridReportOf({ columns: ['x', 'y'], rows: { r1: { x: 'a', y: 'b' }, r2: { x: 'c', y: 'd' } } }, states),
    ).toEqual({
      line: 'grid 2 rows x 2 columns ok',
      problems: [],
      warnings: [],
    });
    expect(
      gridReportOf({ columns: ['x', 'y'], rows: { r1: { x: 'a', y: 'a' }, r2: { x: 'b', y: 'gone' } } }, states),
    ).toEqual({
      line: 'grid 2 rows x 2 columns, leaves out c, d',
      problems: [
        { state: 'a', detail: 'grid names the state a twice (r1 x, r1 y)' },
        { state: 'gone', detail: 'grid cell r2 y names gone, which is no state' },
      ],
      warnings: [],
    });
  });

  it('names each empty cell of a row that draws a state in another column', () => {
    expect(
      gridReportOf(
        {
          columns: ['rest', 'hover', 'active'],
          rows: { row: { rest: 'a', hover: 'b', active: 'c' }, selected: { rest: 'd', hover: 'e' }, none: {} },
        },
        ['a', 'b', 'c', 'd', 'e'],
      )?.line,
    ).toBe('grid 3 rows x 3 columns, draws no selected active');
  });

  it('does not report the interactions of a rest-only row after the first as undrawn', () => {
    const grid = { columns: ['rest', 'hover'], rows: { base: { rest: 'a', hover: 'b' }, content: { rest: 'c' } } };

    expect(gridReportOf(grid, ['a', 'b', 'c'])?.line).toBe('grid 2 rows x 2 columns ok');
  });

  it('warns of rows that fill some interaction columns but skip others, and leaves rest-only rows alone', () => {
    const states = ['face', 'face-hover', 'face-focus', 'count', 'count-hover', 'badge', 'mark'];
    const grid = (rows: Record<string, Record<string, string>>) => ({
      columns: ['rest', 'hover', 'focus-visible'],
      rows,
    });

    expect(
      gridReportOf(
        grid({
          face: { rest: 'face', hover: 'face-hover', 'focus-visible': 'face-focus' },
          count: { rest: 'count', hover: 'count-hover' },
          badge: { rest: 'badge' },
          mark: { rest: 'mark' },
        }),
        states,
      )?.warnings,
    ).toEqual(['grid row count leaves out focus-visible, which face fills - a state can break there unseen']);
    expect(gridReportOf(grid({ badge: { rest: 'badge' }, mark: { rest: 'mark' } }), states)?.warnings).toEqual([]);
    expect(
      gridReportOf(
        { columns: ['light', 'dark'], rows: { r1: { light: 'face', dark: 'mark' }, r2: { light: 'badge' } } },
        states,
      )?.warnings,
    ).toEqual([]);
  });
});
