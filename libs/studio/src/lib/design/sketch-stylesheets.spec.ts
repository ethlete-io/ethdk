import { cpSync, mkdirSync, mkdtempSync, realpathSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DESIGN_DIR, readConfig } from './design-config';
import { createTestDesignServer } from './design-server.fixtures';
import { initGitRepo } from './system/git-repo.fixtures';
import { resolveProduct } from './system/resolve-product';
import { openEditSketch } from './system/sketch/edit-sketch';
import { recordMerged } from './system/sketch/merged-parts';
import { createSketch, Sketch, variantDirOf } from './system/sketch/sketch';
import { createSystemModules, productModuleIdOf } from './system/system-modules';

const cwd = process.cwd();
const closing: (() => Promise<void>)[] = [];
let phases: { name: string; startedAt: number }[] = [];

const startPhase = (name: string) => phases.push({ name, startedAt: performance.now() });

const phaseTimes = () => {
  const finishedAt = performance.now();

  return phases
    .map(
      ({ name, startedAt }, index) =>
        `${name} ${Math.round((phases[index + 1]?.startedAt ?? finishedAt) - startedAt)} ms`,
    )
    .join(', ');
};

beforeEach(() => {
  phases = [];
  startPhase('body');
});

afterEach(async ({ task }) => {
  startPhase('teardown');

  try {
    await Promise.all(closing.splice(0).map((close) => close()));
    process.chdir(cwd);
  } finally {
    for (const error of task.result?.errors ?? []) error.message = `${error.message}\nphases: ${phaseTimes()}`;
  }
});

const MERGED = '#e4572e';
const SKETCHED = '#13579b';

const GENERATOR = `import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
const option = (name) => process.argv[process.argv.indexOf(name) + 1];
const accent = /--acme-accent: (#\\w+)/.exec(readFileSync(option('--part'), 'utf8'))[1];
const file = join(option('--out'), '${DESIGN_DIR}/acme/generated.css');
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, '.acme-generated { border-color: ' + accent + '; }');
`;

const serveAcme = async (options: { generated?: boolean } = {}) => {
  startPhase('setup: fixture copy + seeding');
  const target = realpathSync(mkdtempSync(join(tmpdir(), 'cli-design-sketch-styles-')));

  cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });

  const styles = join(target, DESIGN_DIR, 'acme/styles.css');
  const config = readConfig(target) ?? {};
  const acme = config.products?.['acme'] ?? {};

  writeFileSync(
    styles,
    "@import './foundations/palette/palette.css' layer(tokens);\n@import './generated.css';\n.acme-page { margin: 0; }\n",
  );
  writeFileSync(join(target, DESIGN_DIR, 'acme/generated.css'), `.acme-generated { border-color: ${MERGED}; }\n`);
  writeFileSync(join(target, 'generate.mjs'), GENERATOR);
  config.products = {
    ...config.products,
    acme: {
      ...acme,
      styles: [`${DESIGN_DIR}/acme/styles.css`],
      ...(options.generated
        ? {
            generated: [
              {
                part: 'foundations/palette',
                command: ['node', 'generate.mjs'],
                stylesheets: [`${DESIGN_DIR}/acme/generated.css`],
              },
            ],
          }
        : {}),
    },
  };
  writeFileSync(join(target, DESIGN_DIR, 'config.json'), JSON.stringify(config));

  const product = createSystemModules({ target, config }).productOf('acme');

  if (!product) throw new Error('no acme');

  const sketch = createSketch({
    product,
    sketch: { layer: 'foundations', name: 'palette' },
    variants: ['a', 'b'],
  }) as Sketch;
  const css = resolve(variantDirOf(sketch, 'a'), 'foundations', 'palette', 'palette.css');

  writeFileSync(css, readFileSync(css, 'utf8').replace(MERGED, SKETCHED));

  startPhase('setup: createDesignServer');
  const vite = await createTestDesignServer({ target, config, listen: false });

  closing.push(() => vite.close());
  startPhase('body');

  const compiled = async (variant: string | null) =>
    (
      await vite.transformRequest(
        productModuleIdOf({
          file: styles,
          product: 'acme',
          sketch: variant ? { target: 'foundations/palette', variant } : null,
        }),
      )
    )?.code ?? '';

  return { vite, compiled, target, variantCss: css };
};

const cssOf = (code: string) => code.split('__vite__css')[1]?.replace(/\\n|\s/gu, '');

describe('a product stylesheet drawn for a sketch variant', () => {
  it("inlines the variant's file where it imports the merged part stylesheet", async () => {
    const { compiled } = await serveAcme();
    const [merged, a, b] = await Promise.all([compiled(null), compiled('a'), compiled('b')]);

    expect(merged).toContain(MERGED);
    expect(merged).not.toContain(SKETCHED);
    expect(a).toContain(SKETCHED);
    expect(cssOf(a)).toBe(cssOf(merged)?.replace(MERGED, SKETCHED));
    expect(b).toContain(MERGED);
  });

  it("draws a stylesheet the product generates from the part from the variant's own part", async () => {
    const plain = await serveAcme();
    const generated = await serveAcme({ generated: true });
    const [plainMerged, merged, a, b] = await Promise.all([
      plain.compiled(null),
      generated.compiled(null),
      generated.compiled('a'),
      generated.compiled('b'),
    ]);

    expect(cssOf(merged)).toContain(`.acme-generated{border-color:${MERGED};}`);
    expect(cssOf(a)).toContain(`.acme-generated{border-color:${SKETCHED};}`);
    expect(cssOf(a)).not.toContain(MERGED);
    expect(cssOf(b)).toContain(`.acme-generated{border-color:${MERGED};}`);
    expect(merged).toBe(plainMerged.replaceAll(plain.target, generated.target));
  });

  it("resolves the variant's own @assets URL in the stylesheet it inlines", async () => {
    const { compiled, variantCss } = await serveAcme();
    const font = resolve(variantCss, '../../../assets/fonts/face.woff2');

    mkdirSync(dirname(font), { recursive: true });
    writeFileSync(font, '');
    writeFileSync(
      variantCss,
      `${readFileSync(variantCss, 'utf8')}\n@font-face { font-family: Face; src: url('@assets/fonts/face.woff2'); }\n`,
    );

    const a = await compiled('a');

    expect(a).toContain(`/@fs${font}`);
    expect(a).not.toContain('@assets/');
  });

  it('resolves an @assets URL in a stylesheet of another product as that product resolves it', async () => {
    const target = realpathSync(mkdtempSync(join(tmpdir(), 'cli-design-foreign-assets-')));

    cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });

    const font = join(target, DESIGN_DIR, 'acme/assets/fonts/face.woff2');
    const palette = join(target, DESIGN_DIR, 'acme/foundations/palette/palette.css');
    const styles = join(target, 'app/styles.css');
    const config = readConfig(target) ?? {};

    mkdirSync(dirname(font), { recursive: true });
    writeFileSync(font, '');
    writeFileSync(
      palette,
      `${readFileSync(palette, 'utf8')}\n@font-face { font-family: Face; src: url('@assets/fonts/face.woff2'); }\n`,
    );
    mkdirSync(dirname(styles), { recursive: true });
    writeFileSync(styles, `@import '../${DESIGN_DIR}/acme/foundations/palette/palette.css';\n`);
    mkdirSync(join(target, DESIGN_DIR, 'lab'), { recursive: true });
    config.products = { ...config.products, lab: { styles: ['app/styles.css'] } };
    writeFileSync(join(target, DESIGN_DIR, 'config.json'), JSON.stringify(config));

    const vite = await createTestDesignServer({ target, config, listen: false });

    closing.push(() => vite.close());

    const id = productModuleIdOf({ file: styles, product: 'lab' });
    const [plain, inline] = await Promise.all(
      [id, id.replace('?', '?inline&')].map(async (url) => (await vite.transformRequest(url))?.code ?? ''),
    );

    for (const code of [plain, inline]) {
      expect(code).toContain(`/@fs${font}`);
      expect(code).not.toContain('@assets/');
    }
  });

  it('is what a frame of a variant that draws a part stylesheet of its own loads', async () => {
    const { vite } = await serveAcme();

    const loaded = await vite.pluginContainer.load('\0virtual:design-explore/env');

    const env = typeof loaded === 'string' ? loaded : String(loaded?.code ?? '');

    expect(env).toMatch(
      /\n {6}"a": \(\) => Promise\.resolve\(\)\.then\(\(\) => import\("[^"]*acme\/styles\.css\?design-product=acme&design-sketch=foundations%2Fpalette&design-variant=a"\)\),\n/u,
    );
  });
});

describe('the old side of an edit sketch', () => {
  it('draws a part stylesheet that changed since, with its import from another product, as the old commit held it', async () => {
    const target = realpathSync(mkdtempSync(join(tmpdir(), 'cli-design-edit-old-faces-')));

    cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });

    const styles = join(target, DESIGN_DIR, 'acme/styles.css');
    const palette = join(target, DESIGN_DIR, 'acme/foundations/palette/palette.css');
    const faces = join(target, DESIGN_DIR, 'sdk/foundations/colors/faces.css');
    const config = readConfig(target) ?? {};

    mkdirSync(dirname(faces), { recursive: true });
    writeFileSync(faces, '.sdk-face { font-family: Old; }\n');
    writeFileSync(palette, `@import '../../../sdk/foundations/colors/faces.css';\n${readFileSync(palette, 'utf8')}`);
    writeFileSync(styles, "@import './foundations/palette/palette.css' layer(tokens);\n");
    config.products = {
      ...config.products,
      acme: { ...config.products?.['acme'], styles: [`${DESIGN_DIR}/acme/styles.css`] },
    };
    writeFileSync(join(target, DESIGN_DIR, 'config.json'), JSON.stringify(config));

    const product = () => resolveProduct({ target, name: 'acme', config: config.products?.['acme'] ?? {} });

    recordMerged({ product: product(), parts: ['elements/hero'] });
    initGitRepo(target, 'base');
    writeFileSync(join(product().dir, 'elements', 'hero', 'hero.css'), '.acme-hero { padding: 0; }\n');

    const sketch = (await openEditSketch({ target, product: product(), part: 'elements/hero' })) as Sketch;

    writeFileSync(
      palette,
      `@import '../../../sdk/foundations/colors/symbol-faces.css';\n${readFileSync(palette, 'utf8')}`,
    );
    writeFileSync(join(dirname(faces), 'symbol-faces.css'), '.sdk-symbol { font-family: Symbol; }\n');
    writeFileSync(faces, '.sdk-face { font-family: New; }\n');

    const vite = await createTestDesignServer({ target, config, listen: false });

    closing.push(() => vite.close());

    const old = await vite.transformRequest(
      productModuleIdOf({ file: styles, product: 'acme', sketch: { target: sketch.target, variant: 'old' } }),
    );

    expect(cssOf(old?.code ?? '')).toContain('.sdk-face{font-family:Old;}');
    expect(old?.code).not.toContain('New');
    expect(old?.code).not.toContain('Symbol');
  }, 120_000);
});

describe('a design server that draws on after a variant changed', () => {
  it('draws the stale variant until it forgets what it drew, then the file as it is now', async () => {
    const { vite, compiled, variantCss: css } = await serveAcme();
    const edited = '#2a9d8f';

    expect(await compiled('a')).toContain(SKETCHED);

    writeFileSync(css, readFileSync(css, 'utf8').replace(SKETCHED, edited));

    expect(await compiled('a')).toContain(SKETCHED);

    vite.forgetDrawn();

    expect(await compiled('a')).toContain(edited);
  });

  it('forgets only what a changed source made stale: the next draw sees an edit, an untouched graph stays compiled', async () => {
    const { vite, compiled, variantCss: css } = await serveAcme();
    const edited = '#2a9d8f';
    const compiledModules = () =>
      Object.values(vite.environments).reduce(
        (count, environment) =>
          count + [...environment.moduleGraph.idToModuleMap.values()].filter((module) => module.transformResult).length,
        0,
      );

    expect(await compiled('a')).toContain(SKETCHED);

    const before = compiledModules();

    expect(before).toBeGreaterThan(0);

    vite.forgetChanged();

    expect(compiledModules()).toBe(before);

    await new Promise((resolve) => setTimeout(resolve, 50));

    writeFileSync(css, readFileSync(css, 'utf8').replace(SKETCHED, edited));

    vite.forgetChanged();

    expect(await compiled('a')).toContain(edited);
  });
});
