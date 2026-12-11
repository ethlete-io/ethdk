import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { DESIGN_DIR, readConfig } from '../design-config';
import { entryOf } from '../render-packages';
import { workRootOf } from '../work-root';
import { createTestDesignServer } from '../design-server.fixtures';
import { resolveProduct } from './resolve-product';
import { typecheckProduct, writeEditorTsconfig, writeSystemTsconfig } from './system-tsconfig';

const fixtures = join(__dirname, '__fixtures__', DESIGN_DIR);
const cwd = process.cwd();
const closing: (() => Promise<void>)[] = [];

afterEach(async () => {
  await Promise.all(closing.splice(0).map((close) => close()));
  process.chdir(cwd);
});

const writeJson = (file: string, value: unknown) => {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, JSON.stringify(value), 'utf8');
};

const BASE = 'node_modules/@acme/ui/design/sdk';

const consumer = (options: { linked?: boolean; throughSymlink?: boolean } = {}) => {
  const real = mkdtempSync(join(tmpdir(), 'cli-design-consumer-'));
  const target = options.throughSymlink ? `${real}-link` : real;

  if (options.throughSymlink) symlinkSync(real, target);

  const installed = options.linked ? 'node_modules/.store/ui/node_modules/@acme/ui' : 'node_modules/@acme/ui';

  cpSync(join(fixtures, 'acme-base'), join(target, installed, 'design/sdk'), { recursive: true });
  writeJson(join(target, installed, 'package.json'), { name: '@acme/ui', version: '1.0.0' });
  writeJson(join(target, installed, 'design/config.json'), {
    products: { sdk: { presets: { desktop: { width: 1280 } } } },
  });

  if (options.linked) {
    mkdirSync(join(target, 'node_modules/@acme'), { recursive: true });
    symlinkSync(join(target, installed), join(target, 'node_modules/@acme/ui'));
  }

  cpSync(join(fixtures, 'acme'), join(target, DESIGN_DIR, 'app'), { recursive: true });
  writeJson(join(target, DESIGN_DIR, 'config.json'), { products: { app: { base: BASE } } });

  writeJson(join(target, 'node_modules/@ethlete/components/package.json'), {
    name: '@ethlete/components',
    exports: { './design/*': './design/*.ts' },
  });

  return target;
};

const appOf = (target: string) =>
  resolveProduct({ target, name: 'app', config: readConfig(target)?.products?.['app'] ?? {} });

describe('a base installed in node_modules', () => {
  it("types @ethlete/* from node_modules without render.packages, and from dist/libs' own config otherwise", () => {
    const target = consumer();
    const pathsOf = () =>
      JSON.parse(readFileSync(writeSystemTsconfig({ target, product: appOf(target) }), 'utf8')).compilerOptions.paths;

    expect(pathsOf()['@ethlete/components/design/*']).toEqual([
      join(target, 'node_modules/@ethlete/components/design/*.ts'),
    ]);

    mkdirSync(join(target, 'dist/libs'), { recursive: true });

    expect(pathsOf()['@ethlete/components/design/*']).toBeUndefined();
  });

  it('fails at once for a mapped package that is not installed', () => {
    const target = consumer();

    expect(() => entryOf({ dir: join(target, 'node_modules/@ethlete/query'), subpath: './design' })).toThrow(
      /has no package\.json/,
    );
  });

  it('writes no editor tsconfig into the installed base, only into the product of the checkout', () => {
    const target = consumer();
    const product = appOf(target);

    writeEditorTsconfig({ target, product: { ...product, dir: join(target, BASE) } });
    writeEditorTsconfig({ target, product });

    expect(existsSync(join(target, BASE, 'tsconfig.json'))).toBe(false);
    expect(existsSync(join(target, DESIGN_DIR, 'app/tsconfig.json'))).toBe(true);
  });

  it('typechecks the base parts with @system/* mapped to the parts the product resolves', () => {
    const target = consumer();

    expect(appOf(target).problems.filter((problem) => problem.rule === 'BASE')).toEqual([]);
    expect(typecheckProduct({ target, product: appOf(target) }).kind).toBe('ok');

    const button = join(target, DESIGN_DIR, 'app/components/button/button.ts');

    writeFileSync(button, readFileSync(button, 'utf8').replace('{ label: string }', '{ label: string; size: number }'));

    expect(typecheckProduct({ target, product: appOf(target) })).toMatchObject({
      kind: 'failed',
      output: expect.stringContaining('card.ts'),
    });
  }, 30_000);

  it.each([false, true])(
    'passes on an error the installed base shows without the product, and fails on one of the product, through a symlink: %s',
    (throughSymlink) => {
      const target = consumer({ throughSymlink });

      appendFileSync(join(target, BASE, 'components/card/card.ts'), 'export const broken: number = "x";\n');

      expect(typecheckProduct({ target, product: appOf(target) })).toEqual({ kind: 'ok', skipped: 1 });

      appendFileSync(join(target, DESIGN_DIR, 'app/elements/hero/hero.ts'), 'export const own: number = "x";\n');

      expect(typecheckProduct({ target, product: appOf(target) })).toEqual({
        kind: 'failed',
        skipped: 1,
        output: expect.stringMatching(
          /^\.ethlete\/design\/app\/elements\/hero\/hero\.ts\(\d+,\d+\): error TS2322: [^\n]*$/u,
        ),
      });
    },
    30_000,
  );

  it('skips the base typecheck when no product part overrides a base part, and passes on the base own error', () => {
    const target = consumer();

    for (const layer of readdirSync(join(target, BASE), { withFileTypes: true }).filter((entry) => entry.isDirectory()))
      for (const part of readdirSync(join(target, BASE, layer.name)))
        rmSync(join(target, DESIGN_DIR, 'app', layer.name, part), { recursive: true, force: true });

    appendFileSync(join(target, BASE, 'components/card/card.ts'), 'export const broken: number = "x";\n');

    expect(appOf(target).parts.filter((part) => part.origin === 'overridden')).toEqual([]);
    expect(typecheckProduct({ target, product: appOf(target) })).toEqual({ kind: 'ok', skipped: 1 });
    expect(existsSync(join(workRootOf(target), 'system-app.base.tsconfig.json'))).toBe(false);
  }, 30_000);

  it.each([false, true])('resolves @system/* inside a base part to the product, linked: %s', async (linked) => {
    const target = consumer({ linked });
    const vite = await createTestDesignServer({ target, config: readConfig(target) ?? {}, listen: false });

    closing.push(() => vite.close());

    const card = await vite.transformRequest(`/@fs${join(target, BASE)}/components/card/card.ts?design-product=app`);

    expect(card?.code).toContain(`${join(target, DESIGN_DIR, 'app/components/button/button.ts')}?design-product=app`);
    expect(card?.code).toContain('__etMarkPart(__etPart, "components/card")');
  });
});
