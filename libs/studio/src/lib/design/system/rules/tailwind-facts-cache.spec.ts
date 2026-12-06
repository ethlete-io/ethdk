import * as plainOutput from '@ethlete/cli-core/plain-output';
import { execFileSync, spawn } from 'child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR, readConfig } from '../../design-config';
import { designSketch } from '../../sketch-command';
import { resolveProduct } from '../resolve-product';
import { createSketch, variantDirOf } from '../sketch/sketch';
import { classFactsOf, partClassesOf, baseClassFactsOf } from './tailwind-classes';

vi.mock('child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('child_process')>();

  return { ...actual, execFileSync: vi.fn(actual.execFileSync) };
});

vi.mock('../../ready-shots', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../ready-shots')>()),
  variantsThatDoNotLoad: async () => [],
  sketchRenderLines: async () => ({ refusals: [], warnings: [] }),
}));

const write = (root: string, path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};

const projectOf = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-tailwind-facts-'));

  write(
    target,
    'styles.css',
    [
      `@import ${JSON.stringify(require.resolve('tailwindcss/index.css'))};`,
      `@import "./theme.css";`,
      `@import "acme-theme/theme.css";`,
      '',
    ].join('\n'),
  );
  write(target, 'theme.css', '@theme { --color-accent: red; }\n');
  write(target, 'node_modules/acme-theme/package.json', JSON.stringify({ name: 'acme-theme' }));
  write(target, 'node_modules/acme-theme/theme.css', '@theme { --color-brand: blue; }\n');

  return target;
};

const factsIn = (target: string, candidates: string[]) => {
  const styles = join(target, 'styles.css');
  return classFactsOf({
    product: {
      name: 'acme',
      dir: target,
      config: { styles: ['styles.css'] },
      configFile: join(target, 'a/b/config.json'),
    },
    classes: {
      target,
      stylesheets: [styles],
      files: [{ file: join(target, 'part.ts'), source: '', candidates, classes: [] }],
    },
  });
};

describe('classFactsOf', { timeout: 120_000 }, () => {
  it('answers fresh after a theme in an imported package changes', () => {
    const target = projectOf();

    expect(factsIn(target, ['bg-brand']).get('bg-brand')?.emitsNothing).toBe(false);

    write(target, 'node_modules/acme-theme/theme.css', '@theme { --color-other: blue; }\n');

    expect(factsIn(target, ['bg-brand']).get('bg-brand')?.emitsNothing).toBe(true);
  });

  it('answers fresh after a relatively imported theme changes', () => {
    const target = projectOf();

    expect(factsIn(target, ['bg-accent']).get('bg-accent')?.emitsNothing).toBe(false);

    write(target, 'theme.css', '@theme { --color-other: red; }\n');

    expect(factsIn(target, ['bg-accent']).get('bg-accent')?.emitsNothing).toBe(true);
  });

  it("answers fresh after the product's own stylesheet changes the rem base", () => {
    const target = projectOf();

    expect(factsIn(target, ['w-[420px]']).get('w-[420px]')?.canonical).toBe('w-105');

    write(
      target,
      'styles.css',
      [
        `@import ${JSON.stringify(require.resolve('tailwindcss/index.css'))};`,
        `@import "./theme.css";`,
        `@import "acme-theme/theme.css";`,
        'html { font-size: 62.5%; }',
        '',
      ].join('\n'),
    );

    expect(factsIn(target, ['w-[420px]']).get('w-[420px]')?.canonical).toBe('w-2xl');
  });

  it('answers fresh after a module that an ESM-imported plugin imports changes', () => {
    const target = projectOf();

    write(
      target,
      'styles.css',
      `@import ${JSON.stringify(require.resolve('tailwindcss/index.css'))};\n@plugin "./plugin.mjs";\n`,
    );
    write(
      target,
      'plugin.mjs',
      "import { colors } from './colors.mjs';\nexport default { handler() {}, config: { theme: { extend: { colors } } } };\n",
    );
    write(target, 'colors.mjs', "export const colors = { brand: 'blue' };\n");

    expect(factsIn(target, ['bg-brand']).get('bg-brand')?.emitsNothing).toBe(false);

    write(target, 'colors.mjs', "export const colors = { other: 'blue' };\n");

    expect(factsIn(target, ['bg-brand']).get('bg-brand')?.emitsNothing).toBe(true);
  });

  it('answers fresh after an ESM config module changes', () => {
    const target = projectOf();

    write(
      target,
      'styles.css',
      `@import ${JSON.stringify(require.resolve('tailwindcss/index.css'))};\n@config "./tailwind.config.mjs";\n`,
    );
    write(target, 'tailwind.config.mjs', "export default { theme: { extend: { colors: { brand: 'blue' } } } };\n");

    expect(factsIn(target, ['bg-brand']).get('bg-brand')?.emitsNothing).toBe(false);

    write(target, 'tailwind.config.mjs', "export default { theme: { extend: { colors: { other: 'blue' } } } };\n");

    expect(factsIn(target, ['bg-brand']).get('bg-brand')?.emitsNothing).toBe(true);
  });

  it('keeps the answer while no read file changes', () => {
    const target = projectOf();
    const first = factsIn(target, ['bg-brand']);

    write(target, 'node_modules/unrelated/index.css', '.x {}\n');

    expect(factsIn(target, ['bg-brand'])).toEqual(first);
  });

  it('answers from the disk cache, as a fresh process does, while no read file changes, and fresh once one does', () => {
    const target = projectOf();

    factsIn(target, ['bg-brand']);

    const dir = join(target, 'node_modules/.cache/ethlete-design/class-facts');
    const [name] = readdirSync(dir).filter((file) => file.endsWith('.json'));
    const file = join(dir, name ?? '');
    const stored = JSON.parse(readFileSync(file, 'utf8')) as { known: [string, unknown][] };

    writeFileSync(
      file,
      JSON.stringify({ ...stored, known: [['bg-brand', { canonical: 'from-disk', emitsNothing: false }]] }),
    );

    expect(factsIn(target, ['bg-brand']).get('bg-brand')?.canonical).toBe('from-disk');

    write(target, 'theme.css', '@theme { --color-accent: green; }\n');

    expect(factsIn(target, ['bg-brand']).get('bg-brand')?.canonical).toBe('bg-brand');
  });

  describe('with a shared facts dir', () => {
    const before = process.env['ETHLETE_DESIGN_CLASS_FACTS_DIR'];

    afterEach(() => {
      if (before === undefined) delete process.env['ETHLETE_DESIGN_CLASS_FACTS_DIR'];
      else process.env['ETHLETE_DESIGN_CLASS_FACTS_DIR'] = before;
    });

    const sharedEntryOf = () => {
      const dir = mkdtempSync(join(tmpdir(), 'cli-tailwind-facts-shared-'));

      process.env['ETHLETE_DESIGN_CLASS_FACTS_DIR'] = dir;

      return dir;
    };

    const markEntry = (dir: string) => {
      const [name] = readdirSync(dir).filter((file) => file.endsWith('.json'));
      const file = join(dir, name ?? '');
      const stored = JSON.parse(readFileSync(file, 'utf8')) as { known: [string, unknown][] };

      return {
        file,
        text: JSON.stringify({ ...stored, known: [['bg-brand', { canonical: 'from-disk', emitsNothing: false }]] }),
      };
    };

    it('answers a copy of the checkout with the same files from the entry of the first', () => {
      const dir = sharedEntryOf();
      const first = projectOf();

      factsIn(first, ['bg-brand']);

      const { file, text } = markEntry(dir);

      writeFileSync(file, text);

      const copy = mkdtempSync(join(tmpdir(), 'cli-tailwind-facts-copy-'));

      cpSync(first, copy, { recursive: true });

      expect(factsIn(copy, ['bg-brand']).get('bg-brand')?.canonical).toBe('from-disk');

      write(copy, 'theme.css', '@theme { --color-accent: green; }\n');

      expect(factsIn(copy, ['bg-brand']).get('bg-brand')?.canonical).toBe('bg-brand');
    });

    it('shares one cold base Studio fill between concurrent callers and the rule pass', async () => {
      const dir = sharedEntryOf();
      const target = join(__dirname, '../../../../../../..');
      const config = readConfig(target)?.products?.['studio'];

      if (!config) throw new Error('missing Studio product');

      const product = resolveProduct({ target, name: 'studio', config });
      const classes = partClassesOf(product);

      if (!classes) throw new Error('missing Studio classes');

      const child = vi.spyOn(plainOutput, 'spawnPlainAsync');

      vi.stubEnv('ETHLETE_DESIGN_CLASS_FACTS_LOCK_WAIT_MS', '600000');

      try {
        const [first, second] = await Promise.all([
          baseClassFactsOf([product]).get(product.name),
          baseClassFactsOf([product]).get(product.name),
        ]);

        expect(child).toHaveBeenCalledOnce();
        expect(second).toEqual(first);
        expect(first?.size).toBeGreaterThan(0);
        const syncCalls = vi.mocked(execFileSync).mock.calls.length;

        expect(classFactsOf({ product, classes })).toEqual(first);
        expect(vi.mocked(execFileSync).mock.calls).toHaveLength(syncCalls);
      } finally {
        child.mockRestore();
        vi.unstubAllEnvs();
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it('waits for another process that holds the Tailwind lock and reads its answer', async () => {
      const dir = sharedEntryOf();
      const target = projectOf();

      factsIn(target, ['bg-brand']);

      const { file, text } = markEntry(dir);
      const lock = `${file.slice(0, -'.json'.length)}.json.lock`;

      rmSync(file);

      const holder = spawn(
        process.execPath,
        [
          '-e',
          `const fs = require('fs'); setTimeout(() => { fs.writeFileSync(${JSON.stringify(file)}, ${JSON.stringify(text)}); fs.rmSync(${JSON.stringify(lock)}); }, 400);`,
        ],
        { stdio: 'ignore' },
      );

      writeFileSync(lock, `${holder.pid}\n`);

      expect(factsIn(target, ['bg-brand']).get('bg-brand')?.canonical).toBe('from-disk');
      expect(existsSync(lock)).toBe(false);

      await new Promise((done) => holder.on('exit', done));
    });
  });
});

it('gives both cold Tailwind children the same input file during sketch check', async () => {
  const target = projectOf();

  try {
    cpSync(join(__dirname, '../__fixtures__'), target, { recursive: true });
    write(target, '.prettierignore', '*\n');

    const config = readConfig(target);
    const productConfig = { ...config?.products?.['acme'], styles: ['styles.css'] };
    write(
      target,
      join(DESIGN_DIR, 'config.json'),
      JSON.stringify({
        ...config,
        products: { ...config?.products, acme: productConfig },
      }),
    );

    const product = resolveProduct({ target, name: 'acme', config: productConfig });
    const sketch = createSketch({
      product,
      sketch: { layer: 'components', name: 'button' },
      variants: ['a', 'b', 'c'],
      merge: 'override',
    });

    if (typeof sketch === 'string') throw new Error(sketch);

    const classes = Array.from({ length: 192 }, (_, index) => `z-[${index + 1}]`).join(' ');
    const path = 'components/button/button.ts';
    const source = readFileSync(join(product.dir, path), 'utf8');

    for (const variant of sketch.variants) {
      const missing = variant === 'b' ? ' bg-b1177-missing w-[420px]' : '';
      write(variantDirOf(sketch, variant), path, source.replace('acme-button"', `acme-button ${classes}${missing}"`));
    }

    const runChild = plainOutput.spawnPlainAsync;
    const inputs: (string | undefined)[] = [];
    let active = 0;
    let peak = 0;
    vi.spyOn(plainOutput, 'spawnPlainAsync').mockImplementation(async (argv, options) => {
      if (!argv[2]?.includes('__unstable__loadDesignSystem')) return runChild(argv, options);

      inputs.push(argv[4]);
      active++;
      peak = Math.max(peak, active);

      try {
        return await runChild(argv, options);
      } finally {
        active--;
      }
    });
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const code = await designSketch({
      target,
      invocation: 'et design',
      argv: ['check', 'components/button', '--product', 'acme'],
      warm: {
        server: () => Promise.reject(new Error('unexpected draw')),
        queue: () => {
          throw new Error('unexpected draw');
        },
      },
    });

    expect(code).toBe(1);
    expect(error.mock.calls.flat().filter((line) => String(line).includes('CLASS-UNDEFINED'))).toEqual([
      expect.stringMatching(
        /^components\/button b: CLASS-UNDEFINED .* The class `bg-b1177-missing` compiles to no CSS/,
      ),
    ]);
    expect(error.mock.calls.flat().filter((line) => String(line).includes('CANONICAL-CLASS'))).toContainEqual(
      expect.stringMatching(
        /^components\/button b: CANONICAL-CLASS .* The class `w-\[420px\]` can be written as `w-105`/,
      ),
    );
    expect(peak).toBe(2);
    const [input] = inputs;

    expect(input).toEqual(expect.any(String));
    expect(inputs).toEqual([input, input]);
    expect(existsSync(input ?? '')).toBe(false);
  } finally {
    vi.restoreAllMocks();
    rmSync(target, { recursive: true, force: true });
  }
}, 120_000);
