import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { productSdkProblemOf } from './product-sdk-problem.mts';
import { projectSdk } from './project-sdk.mts';

const sourceOfProductSdk = fileURLToPath(new URL('../src/app/product-sdk.ts', import.meta.url));
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'sdk-problem-')));

after(() => rmSync(scratch, { recursive: true, force: true }));

const fixture = (name: string, withPackageJson: boolean) => {
  const workspaceRoot = join(scratch, name, 'workspace');
  const root = join(scratch, name, 'studio');
  const projectRoot = join(scratch, name, 'product');
  const installed = join(projectRoot, 'node_modules', '@ethlete');

  for (const library of ['core', 'components']) {
    mkdirSync(join(workspaceRoot, 'libs', library), { recursive: true });
    writeFileSync(join(workspaceRoot, 'libs', library, 'index.ts'), 'export const ɵProvideColorThemes = 1;\n');
    mkdirSync(join(installed, library), { recursive: true });
    writeFileSync(
      join(installed, library, 'package.json'),
      JSON.stringify({
        name: `@ethlete/${library}`,
        version: '1.0.0',
        exports: { '.': { import: './index.mjs' }, './design/theme-css': { import: './index.mjs' } },
      }),
    );
    writeFileSync(join(installed, library, 'index.mjs'), 'export const ɵProvideColorThemes = 2;\n');
  }

  for (const library of ['core', 'components']) {
    const checkoutPackage = join(scratch, name, 'node_modules', '@ethlete', library);

    mkdirSync(checkoutPackage, { recursive: true });
    writeFileSync(
      join(checkoutPackage, 'package.json'),
      JSON.stringify({ name: `@ethlete/${library}`, version: '0.0.0', exports: { '.': { types: './index.d.ts' } } }),
    );
  }

  mkdirSync(join(workspaceRoot, 'libs', 'core', 'design'), { recursive: true });
  writeFileSync(join(workspaceRoot, 'libs', 'core', 'design', 'theme-css.ts'), 'export const themeCss = 1;\n');
  writeFileSync(
    join(workspaceRoot, 'tsconfig.base.json'),
    JSON.stringify({
      compilerOptions: {
        paths: {
          '@ethlete/core': ['libs/core/index.ts'],
          '@ethlete/core/design/theme-css': ['libs/core/design/theme-css.ts'],
          '@ethlete/components': ['libs/components/index.ts'],
        },
      },
    }),
  );
  writeFileSync(join(workspaceRoot, 'package.json'), '{ "name": "workspace" }');
  mkdirSync(join(root, 'src', 'app'), { recursive: true });
  cpSync(sourceOfProductSdk, join(root, 'src', 'app', 'product-sdk.ts'));
  mkdirSync(projectRoot, { recursive: true });
  if (withPackageJson) writeFileSync(join(projectRoot, 'package.json'), '{ "name": "product" }');

  return { workspaceRoot, root, projectRoot };
};

const loadProductSdk = async (name: string, withPackageJson: boolean) => {
  const options = fixture(name, withPackageJson);
  const server = await createServer({
    configFile: false,
    root: options.root,
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null, fs: { strict: false } },
    optimizeDeps: { noDiscovery: true },
    plugins: [projectSdk(options)],
  });

  try {
    return { ...options, result: await server.transformRequest('/src/app/product-sdk.ts') };
  } finally {
    await server.close();
  }
};

test('a product without package.json loads product-sdk.ts carrying the error with the path and the fix', async () => {
  const { projectRoot, result } = await loadProductSdk('without', false);

  assert.ok(result);
  assert.match(result.code, /export const productSdkProblem = "[^"]*package\.json/u);
  assert.ok(result.code.includes(projectRoot));
});

test('a product with package.json carries no error', async () => {
  const { result } = await loadProductSdk('with', true);

  assert.ok(result);
  assert.match(result.code, /export const productSdkProblem[^=]*= null;/u);
});

test('a product with package.json but no installed @ethlete packages warns, naming node_modules and the fix', () => {
  const workspaceRoot = join(scratch, 'warn', 'workspace');
  const projectRoot = join(scratch, 'warn', 'product');

  mkdirSync(projectRoot, { recursive: true });
  writeFileSync(join(projectRoot, 'package.json'), '{ "name": "product" }');

  const problem = productSdkProblemOf(workspaceRoot, projectRoot);

  assert.ok(problem);
  assert.ok(problem.includes(join(projectRoot, 'node_modules')));
  assert.match(problem, /Installation/u);

  mkdirSync(join(projectRoot, 'node_modules', '@ethlete', 'core'), { recursive: true });
  assert.equal(productSdkProblemOf(workspaceRoot, projectRoot), null);
});
