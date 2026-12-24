import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createServer } from 'vite';
import { sdkDirectImports } from '../sdk-direct-imports.mts';

const serve = async (t, files) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'sdk-direct-')));
  const write = (name, text) => writeFile(join(root, name), text);
  await mkdir(join(root, 'libs/part'), { recursive: true });
  for (const [name, text] of Object.entries(files)) await write(name, text);
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, ws: false },
    plugins: [sdkDirectImports(`${root}/libs/`)],
  });
  t.after(async () => {
    await server.close();
    await rm(root, { recursive: true, force: true });
  });
  const { client } = server.environments;

  return {
    server,
    write,
    codeOf: async (url) => (await client.transformRequest(url))?.code ?? '',
  };
};

const FILES = {
  'app.ts': `import { Used, Renamed as Mine } from './libs';\nconsole.log(Used, Mine);`,
  'libs/index.ts': `export * from './part';\nexport * from './other';`,
  'libs/other.ts': `export const Other = 1;`,
  'libs/part/index.ts': `export * from './used';\nexport { Inner as Renamed } from './inner';`,
  'libs/part/used.ts': `export class Used {}`,
  'libs/part/inner.ts': `export const Inner = 1;`,
};

test('a named import goes to the file that declares it, past every barrel', async (t) => {
  const { codeOf } = await serve(t, FILES);
  const code = await codeOf('/app.ts');

  assert.match(code, /import \{ Used as Used \} from "\/libs\/part\/used\.ts"/u);
  assert.match(code, /import \{ Inner as Mine \} from "\/libs\/part\/inner\.ts"/u);
  assert.doesNotMatch(code, /index\.ts|other\.ts/u);
});

test('a namespace import whose members are only read goes to the files that declare them', async (t) => {
  const { codeOf } = await serve(t, {
    ...FILES,
    'app.ts': `import * as i1 from './libs';\nconsole.log([i1.Used], i1.Renamed);`,
  });
  const code = await codeOf('/app.ts');

  assert.match(code, /import \{ Used as i1_Used \} from "\/libs\/part\/used\.ts"/u);
  assert.match(code, /import \{ Inner as i1_Renamed \} from "\/libs\/part\/inner\.ts"/u);
  assert.match(code, /console\.log\(\[i1_Used\], i1_Renamed\)/u);
  assert.doesNotMatch(code, /index\.ts|other\.ts/u);
});

test('a namespace that is passed on or read by a computed name stays as written', async (t) => {
  for (const use of ['i1', 'i1["Used"]', '((i1) => i1.Used)({})', 'i1.Nowhere']) {
    const { codeOf } = await serve(t, {
      ...FILES,
      'app.ts': `import * as i1 from './libs';\nconsole.log(i1.Used, ${use});`,
    });

    assert.match(await codeOf('/app.ts'), /import \* as i1 from "\/libs\/index\.ts"/u, use);
  }
});

test('an import with a name no SDK file declares stays as written', async (t) => {
  const { codeOf } = await serve(t, { ...FILES, 'app.ts': `import { Nowhere } from './libs';\nconsole.log(Nowhere);` });

  assert.match(await codeOf('/app.ts'), /import \{ Nowhere \} from "\/libs\/index\.ts"/u);
});

test('a declaration that moves to another SDK file is followed without a restart', async (t) => {
  const { server, write, codeOf } = await serve(t, FILES);
  await codeOf('/app.ts');
  await codeOf('/libs/part/used.ts');
  const changed = new Set();
  const both = new Promise((resolve) => {
    server.watcher.on('change', (file) => {
      changed.add(file);
      if (changed.size === 2) resolve(undefined);
    });
  });
  if (!Object.keys(server.watcher.getWatched()).length) await once(server.watcher, 'ready');
  await write('libs/other.ts', `export const Other = 1;\nexport class Used {}`);
  await write('libs/part/used.ts', `export const Gone = 1;`);
  await both;
  await server.waitForRequestsIdle();
  await new Promise((resolve) => setImmediate(resolve));

  assert.match(await codeOf('/app.ts'), /import \{ Used as Used \} from "\/libs\/other\.ts/u);
});
