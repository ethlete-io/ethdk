import { spawnSync } from 'child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { basename, join } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { writeCallsTsconfig } from '../calls-tsconfig';
import { DESIGN_DIR, readConfig } from '../design-config';
import { installedAssetRoot } from '../package-root';
import { resolveProduct } from './resolve-product';
import { formatProblemsOf, formatSketch } from './sketch/check-format';
import { createSketch, Sketch } from './sketch/sketch';
import {
  repairEditorTsconfigs,
  withMergeTypecheckState,
  writeEditorTsconfig,
  writeSystemTsconfig,
} from './system-tsconfig';

const running = vi.hoisted(() => ({ root: null as string | null, served: null as string | null, spawns: 0 }));

vi.mock('child_process', async (original) => {
  const actual = await original<typeof import('child_process')>();
  const counted =
    <F extends (...args: never[]) => unknown>(run: F) =>
    (...args: Parameters<F>) => {
      running.spawns++;

      return run(...args);
    };

  return {
    ...actual,
    spawn: counted(actual.spawn),
    spawnSync: counted(actual.spawnSync),
    execFileSync: counted(actual.execFileSync),
    execSync: counted(actual.execSync),
  };
});

vi.mock('../package-root', async (original) => {
  const actual = await original<typeof import('../package-root')>();

  return {
    ...actual,
    assetRoot: () => running.served ?? actual.assetRoot(),
    installedAssetRoot: () => running.root ?? actual.installedAssetRoot(),
    editorAssetRootOf: (target: string) => actual.editorAssetRootOf(target, running.root ?? undefined),
  };
});

const acme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-editor-tsconfig-'));

  cpSync(join(__dirname, '__fixtures__'), target, { recursive: true });

  return target;
};

const resolveAcme = (target: string) =>
  resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });

const editorConfigOf = (target: string) =>
  JSON.parse(readFileSync(join(target, DESIGN_DIR, 'acme/tsconfig.json'), 'utf8')) as {
    compilerOptions: { paths: Record<string, string[]> };
    include: string[];
  };

const withRunningRoot = (root: string, run: () => void) => {
  mkdirSync(root, { recursive: true });
  running.root = root;

  try {
    run();
  } finally {
    running.root = null;
  }
};

describe('editor tsconfigs', () => {
  // The core writes a tsconfig per product with the paths for @design-system.
  it('writes the product tsconfig next to its parts', () => {
    const target = acme();
    const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });

    writeEditorTsconfig({ target, product });

    const config = JSON.parse(readFileSync(join(target, DESIGN_DIR, 'acme/tsconfig.json'), 'utf8'));

    expect(Object.keys(config.compilerOptions.paths)).toContain('@design-system');
  });

  it('leaves an unchanged editor tsconfig untouched, so the server does not reload every frame', () => {
    const target = acme();
    const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
    const productConfig = join(target, DESIGN_DIR, 'acme/tsconfig.json');
    const callsConfig = join(target, DESIGN_DIR, 'tsconfig.json');

    writeEditorTsconfig({ target, product });
    writeCallsTsconfig(target);
    utimesSync(productConfig, 0, 0);
    utimesSync(callsConfig, 0, 0);
    writeEditorTsconfig({ target, product });
    writeCallsTsconfig(target);

    expect(statSync(productConfig).mtimeMs).toBe(0);
    expect(statSync(callsConfig).mtimeMs).toBe(0);
  });

  it("maps @shared/* to a sketch's shared folder and includes its files", () => {
    const target = acme();
    const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
    const sharedDir = join(target, 'sketch/shared');
    const config = JSON.parse(
      readFileSync(writeSystemTsconfig({ target, product: { ...product, sharedDir } }), 'utf8'),
    );

    expect(config.compilerOptions.paths['@shared/*']).toEqual([join(sharedDir, '*')]);
    expect(config.include).toContain(join(sharedDir, '**/*.ts'));
  });

  it("maps @shared/* to the product's shared folder after a sketch's, once the folder exists", () => {
    const target = acme();
    const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
    const productShared = join(product.dir, 'shared');
    const sharedDir = join(target, 'sketch/shared');
    const pathsOf = () =>
      JSON.parse(readFileSync(writeSystemTsconfig({ target, product: { ...product, sharedDir } }), 'utf8'))
        .compilerOptions.paths['@shared/*'];

    expect(pathsOf()).toEqual([join(sharedDir, '*')]);
    mkdirSync(productShared);
    expect(pathsOf()).toEqual([join(sharedDir, '*'), join(productShared, '*')]);
  });

  it('writes the calls tsconfig into the design folder', () => {
    const target = acme();

    writeCallsTsconfig(target);

    expect(existsSync(join(target, DESIGN_DIR, 'tsconfig.json'))).toBe(true);
  });

  it('keeps the editor tsconfig when the CLI runs from a temporary build', () => {
    const target = acme();
    const product = resolveAcme(target);

    writeEditorTsconfig({ target, product });
    const before = readFileSync(join(target, DESIGN_DIR, 'acme/tsconfig.json'), 'utf8');

    withRunningRoot(join(target, 'tmp/cli-build/design'), () => writeEditorTsconfig({ target, product }));
    withRunningRoot(join(tmpdir(), 'cli-build/design'), () => writeEditorTsconfig({ target, product }));

    expect(readFileSync(join(target, DESIGN_DIR, 'acme/tsconfig.json'), 'utf8')).toBe(before);
    expect(existsSync(editorConfigOf(target).compilerOptions.paths['@design-system']?.[0] ?? '')).toBe(true);
  });

  it('repairs an editor tsconfig whose @design-system file is gone', () => {
    const target = acme();
    const path = join(target, DESIGN_DIR, 'acme/tsconfig.json');

    writeEditorTsconfig({ target, product: resolveAcme(target) });
    const good = readFileSync(path, 'utf8');
    const live = editorConfigOf(target).compilerOptions.paths['@design-system']?.[0] ?? '';

    writeFileSync(path, good.replaceAll(join(live, '..'), join(target, 'tmp/gone/design')));
    repairEditorTsconfigs(target);

    expect(readFileSync(path, 'utf8')).toBe(good);
  });

  it('formats the editor tsconfigs of many sketches with at most one process spawn per run', () => {
    const target = acme();
    const product = resolveAcme(target);

    for (const name of ['hero', 'card', 'list'])
      createSketch({ product, sketch: { layer: 'elements', name }, variants: ['a', 'b'] });

    running.spawns = 0;
    writeEditorTsconfig({ target, product: resolveAcme(target) });

    expect(running.spawns).toBeLessThanOrEqual(1);

    running.spawns = 0;
    writeEditorTsconfig({ target, product: resolveAcme(target) });

    expect(running.spawns).toBe(0);
  });

  it('writes every editor tsconfig in the form Prettier checks it with the checkout config', () => {
    const target = acme();
    const product = resolveAcme(target);

    writeFileSync(join(target, '.prettierrc.json'), JSON.stringify({ printWidth: 120, tabWidth: 2 }));
    createSketch({ product, sketch: { layer: 'elements', name: 'hero' }, variants: ['a', 'b'] });
    writeCallsTsconfig(target);
    writeEditorTsconfig({ target, product: resolveAcme(target) });

    const files = (readdirSync(join(target, DESIGN_DIR), { recursive: true }) as string[])
      .filter((file) => basename(file) === 'tsconfig.json')
      .map((file) => join(target, DESIGN_DIR, file));
    const prettier = require.resolve('prettier/bin/prettier.cjs');
    const checked = spawnSync(process.execPath, [prettier, '--check', '--ignore-path', '/dev/null', ...files], {
      cwd: target,
      encoding: 'utf8',
    });

    expect(files).toHaveLength(5);
    expect(checked.stdout + checked.stderr).toContain('All matched files use Prettier code style');
  });

  it('writes a variant tsconfig that the FORMAT rule accepts', () => {
    const target = acme();
    const product = resolveAcme(target);
    const sketch = createSketch({
      product,
      sketch: { layer: 'elements', name: 'hero' },
      variants: ['a'],
    }) as Sketch;

    formatSketch({ target, sketch, variants: sketch.variants });
    writeEditorTsconfig({ target, product });

    expect(existsSync(join(sketch.dir, 'a/tsconfig.json'))).toBe(true);
    expect(formatProblemsOf({ target, sketch, variant: 'a' })).toEqual([]);
  });

  it('gives each sketch variant an editor tsconfig with the paths of its typecheck', () => {
    const target = acme();
    const product = resolveAcme(target);
    const sketch = createSketch({
      product,
      sketch: { layer: 'elements', name: 'hero' },
      variants: ['a', 'b'],
    }) as Sketch;

    mkdirSync(join(sketch.dir, 'b/components/card'), { recursive: true });
    writeFileSync(join(sketch.dir, 'b/components/card/card.ts'), "export default 'card b';");
    mkdirSync(join(sketch.dir, 'shared'), { recursive: true });
    writeFileSync(join(sketch.dir, 'shared/chrome.ts'), 'export const chrome = 1;');
    writeEditorTsconfig({ target, product: resolveAcme(target) });

    const configOf = (dir: string) => JSON.parse(readFileSync(join(sketch.dir, dir, 'tsconfig.json'), 'utf8'));

    expect(configOf('.').include).toContain(join(sketch.dir, 'shared/**/*.ts'));
    expect(configOf('a').include).toContain(join(sketch.dir, 'a/**/*.ts'));
    expect(configOf('a').compilerOptions.paths['@system/components/card']).not.toEqual([
      join(sketch.dir, 'b/components/card/card.ts'),
    ]);
    expect(configOf('b').compilerOptions.paths['@system/components/card']).toEqual([
      join(sketch.dir, 'b/components/card/card.ts'),
    ]);
    expect(configOf('b').compilerOptions.paths['@shared/*'].slice(0, 2)).toEqual([
      join(sketch.dir, 'b/shared/*'),
      join(sketch.dir, 'shared/*'),
    ]);
    expect(existsSync(configOf('b').compilerOptions.paths['@design-system'][0])).toBe(true);
  });

  it('writes the same editor tsconfig from two servers that each serve their own package snapshot', () => {
    const target = acme();
    const productDir = join(target, DESIGN_DIR, 'app');
    const installedBase = join(target, 'node_modules/@ethlete/components/design/sdk');

    mkdirSync(join(installedBase, 'components/button'), { recursive: true });
    writeFileSync(join(installedBase, 'components/button/button.ts'), 'export {};');
    writeFileSync(join(target, 'node_modules/@ethlete/components/design/config.json'), '{"products":{"sdk":{}}}');
    const snapshotOf = (server: string) => {
      const dir = join(target, 'node_modules/.design-explore', server, 'design');

      cpSync(installedAssetRoot(), dir, { recursive: true });

      return dir;
    };
    const servers = [snapshotOf('server-1'), snapshotOf('server-2')];

    mkdirSync(productDir, { recursive: true });
    const texts = servers.map((served) => {
      running.served = served;

      try {
        writeEditorTsconfig({
          target,
          product: resolveProduct({ target, name: 'app', config: { base: '@ethlete/components' } }),
        });
      } finally {
        running.served = null;
      }

      return readFileSync(join(productDir, 'tsconfig.json'), 'utf8');
    });

    expect(texts[1]).toBe(texts[0]);
    expect(texts[0]).not.toContain('.design-explore');
    expect(texts[0]).toContain(installedBase);
  });
});

describe('merge typecheck state', () => {
  it("seeds a merge copy with the typecheck state the last merge of the checkout left, and keeps the copy's", () => {
    const target = mkdtempSync(join(tmpdir(), 'cli-design-merge-state-'));
    const copy = mkdtempSync(join(tmpdir(), 'cli-design-merge-copy-'));
    const kept = join(target, 'node_modules/.design-explore');
    const work = join(copy, 'node_modules/.design-explore');
    const state = 'system-acme.tsconfig.json.tsbuildinfo';

    mkdirSync(kept, { recursive: true });
    writeFileSync(join(kept, `merge-${state}`), 'last merge');

    const seen = withMergeTypecheckState({ target, copy }, () => {
      const seeded = readFileSync(join(work, state), 'utf8');

      writeFileSync(join(work, state), 'this merge');

      return seeded;
    });

    expect(seen).toBe('last merge');
    expect(readFileSync(join(kept, `merge-${state}`), 'utf8')).toBe('this merge');
  });
});
