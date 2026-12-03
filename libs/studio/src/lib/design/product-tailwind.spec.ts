import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { createDesignServer } from './serve';
import { stylesheetModuleIdOf } from './system/system-modules';

const roots: string[] = [];

const fixture = (stylesheet: string) => {
  const root = mkdtempSync(join(tmpdir(), 'cli-tailwind-'));
  symlinkSync(resolve(__dirname, '../../../../../node_modules'), join(root, 'node_modules'));
  roots.push(root);
  mkdirSync(join(root, 'sketches'));
  writeFileSync(join(root, 'styles.css'), stylesheet);
  writeFileSync(join(root, 'sketches', 'page.ts'), `export const page = '<div class="w-[137px] gap-[11px]"></div>';`);

  return join(root, 'styles.css');
};

const compile = async (file: string) => {
  const { default: postcss } = await import('postcss');
  const { default: tailwind } = await import('@tailwindcss/postcss');

  return (await postcss([tailwind()]).process(readFileSync(file, 'utf8'), { from: file })).css;
};

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('a product stylesheet that registers its drawing folders', () => {
  it('compiles a utility used only in a sketch file', async () => {
    const css = await compile(fixture(`@import 'tailwindcss' source(none);\n@source './sketches';\n`));

    expect(css).toContain('.w-\\[137px\\]');
    expect(css).toContain('.gap-\\[11px\\]');
  });

  it('leaves the utility out when the folder is not registered', async () => {
    const css = await compile(fixture(`@import 'tailwindcss' source(none);\n`));

    expect(css).not.toContain('.w-\\[137px\\]');
  });
});

describe('Studio product Tailwind sources', () => {
  it.each([false, true])('compiles sketch-only utilities with alternate sketch root: %s', async (alternate) => {
    const root = mkdtempSync(join(tmpdir(), 'cli-tailwind-'));
    roots.push(root);
    mkdirSync(join(root, 'node_modules'));
    symlinkSync(resolve(__dirname, '../../../../../node_modules/tailwindcss'), join(root, 'node_modules/tailwindcss'));
    const style = '.ethlete/design/styles.css';
    const productDir = join(root, '.ethlete/design/demo');
    const sketchesRoot = alternate ? join(root, 'history') : undefined;
    const sketchDir = join(sketchesRoot ?? productDir, 'sketches/pages-home/a/pages/home');
    mkdirSync(productDir, { recursive: true });
    mkdirSync(sketchDir, { recursive: true });
    mkdirSync(join(root, 'apps/demo/src/app'), { recursive: true });
    writeFileSync(join(root, style), "@import '../../apps/demo/src/styles.css';\n");
    writeFileSync(join(root, 'apps/demo/src/styles.css'), "@import 'tailwindcss' source(none);\n@source './app';\n");
    writeFileSync(join(root, 'apps/demo/src/app/home.html'), '<div class="w-[137px]"></div>');
    writeFileSync(
      join(sketchDir, 'home.ts'),
      `export const home = '<div class="grid-cols-[repeat(3,11.2rem)]"></div>';`,
    );

    const cwd = process.cwd();
    try {
      const server = await createDesignServer({
        target: root,
        config: { products: { demo: { styles: [style] } } },
        listen: false,
        sketchesRoot,
      });

      try {
        const { default: css } = await server.ssrLoadModule(
          stylesheetModuleIdOf({
            file: join(root, style),
            query: 'inline',
            product: 'demo',
            sketch: { target: 'pages/home', variant: 'a' },
          }),
        );

        expect(css).toContain('.w-\\[137px\\]');
        expect(css).toMatch(/grid-template-columns: repeat\(3,\s*11\.2rem\);/);
      } finally {
        await server.close();
      }
    } finally {
      process.chdir(cwd);
    }
  });
});

describe('the Studio product', () => {
  const root = resolve(__dirname, '../../../../..');
  const config = JSON.parse(readFileSync(join(root, '.ethlete/design/config.json'), 'utf8'));

  it('loads a stylesheet that registers the drawing folders', () => {
    const [sheet] = config.products.studio.styles ?? [];

    expect(sheet).toBeDefined();
    expect(existsSync(join(root, sheet))).toBe(true);
    expect(readFileSync(join(root, sheet), 'utf8')).toMatch(/@source/);
  });
});
