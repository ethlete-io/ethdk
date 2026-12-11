import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { createServer } from 'vite';
import { projectAssets } from './project-assets.mts';

const POSTER = '../../../sample-data/media/1917.webp';

const productFixture = async (context: TestContext, files: Record<string, string>) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-sample-media-'));
  const product = join(root, '.ethlete', 'design', 'app');
  const all: Record<string, string> = {
    'assets/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    'sample-data/media/1917.webp': 'x',
    'sample-data/shapes.ts': 'export type Film = { title: string; poster: string };\n',
    'sample-data/films.ts':
      "import poster from './media/1917.webp';\nexport default { '1917': { title: '1917', poster } };\n",
    ...files,
  };

  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(product, path)), { recursive: true });
    writeFileSync(join(product, path), text);
  }

  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [projectAssets()],
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });

  context.after(async () => {
    await server.close();
    rmSync(root, { recursive: true, force: true });
  });

  return { transform: (path: string) => server.transformRequest(`/@fs${join(product, path)}`) };
};

const DIRECTION = 'sketches/card/a/direction.component.ts';

test('a part importing a sample poster by relative path is refused at its import line', async (context) => {
  const { transform } = await productFixture(context, {
    [DIRECTION]: `export const title = 'Film';\nimport poster from '${POSTER}';\nexport const url = poster;\n`,
  });

  await assert.rejects(transform(DIRECTION), (error: Error & { loc?: { line: number } }) => {
    assert.match(
      error.message,
      /^app\/sketches\/card\/a\/direction\.component\.ts:2:\d+: .*sample-data\/media\/1917\.webp/u,
    );
    assert.equal(error.loc?.line, 2);

    return true;
  });
});

test('a sample poster through @assets or with a query is refused', async (context) => {
  const { transform } = await productFixture(context, {
    'sketches/card/a/assets-alias.ts':
      "import poster from '@assets/../sample-data/media/1917.webp';\nexport default poster;\n",
    'sketches/card/a/query.ts': `import poster from '${POSTER}?url';\nexport default poster;\n`,
  });

  await assert.rejects(transform('sketches/card/a/assets-alias.ts'), /sample-data\/media\/1917\.webp/u);
  await assert.rejects(transform('sketches/card/a/query.ts'), /sample-data\/media\/1917\.webp/u);
});

test('a helper of a part importing a sample poster is refused', async (context) => {
  const { transform } = await productFixture(context, {
    [DIRECTION]: "import { poster } from './poster';\nexport const url = poster;\n",
    'sketches/card/a/poster.ts': `export { default as poster } from '${POSTER}';\n`,
  });

  await transform(DIRECTION);
  await assert.rejects(transform('sketches/card/a/poster.ts'), /sample-data\/media\/1917\.webp/u);
});

test('fixed assets, shape types and the records file keep resolving', async (context) => {
  const { transform } = await productFixture(context, {
    [DIRECTION]:
      "import logo from '@assets/logo.svg';\nimport type { Film } from '../../../sample-data/shapes';\nexport const film: Film | null = null;\nexport const url = logo;\n",
  });

  assert.match((await transform(DIRECTION))?.code ?? '', /logo\.svg/u);
  assert.match((await transform('sample-data/films.ts'))?.code ?? '', /1917\.webp/u);
});
