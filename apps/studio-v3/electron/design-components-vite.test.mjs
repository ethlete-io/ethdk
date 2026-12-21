import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/postcss';
import postcss from 'postcss';
import { createServer } from 'vite';
import { designComponents, designTailwindOutput, designTailwindSources } from '../design-components.vite.mts';
import { designSourceFence } from '../design-source-fence.mts';

const environmentOf = (byFile) => {
  const invalidated = [];
  const sent = [];

  return {
    invalidated,
    sent,
    environment: {
      name: 'client',
      config: { root: '/studio' },
      moduleGraph: {
        getModulesByFile: (file) => byFile.get(file),
        invalidateModule: (module) => invalidated.push(module),
      },
      hot: { send: (message) => sent.push(message) },
    },
  };
};

test('a changed design helper is invalidated even when the Angular hook emptied the module list', () => {
  const file = '/p/.ethlete/design/produkt/pages/start/layouts-round-1/a/helper.ts';
  const helper = { id: 'helper', importers: new Set() };
  const { environment, invalidated, sent } = environmentOf(new Map([[file, new Set([helper])]]));
  const result = designComponents().hotUpdate.handler.call(
    { environment },
    { file, modules: [], timestamp: 5, type: 'update' },
  );
  assert.deepEqual(invalidated, [helper]);
  assert.equal(sent.at(-1).event, 'studio:design-changed');
  assert.deepEqual(result, []);
});

test('a changed design .mjs helper sends design-changed with the design modules that import it', () => {
  const file = '/p/.ethlete/design/produkt/pages/start/layouts-round-1/a/helper.mjs';
  const component = { file: '/p/.ethlete/design/produkt/pages/start/layouts-round-1/a/page.js', importers: new Set() };
  const helper = { id: 'helper', importers: new Set([component]) };
  const { environment, invalidated, sent } = environmentOf(new Map([[file, new Set([helper])]]));
  const result = designComponents().hotUpdate.handler.call(
    { environment },
    { file, modules: [], timestamp: 5, type: 'update' },
  );
  assert.deepEqual(invalidated, [helper]);
  assert.equal(sent.at(-1).event, 'studio:design-changed');
  assert.deepEqual(sent.at(-1).data.importers, [component.file]);
  assert.deepEqual(result, []);
});

test('the design root of a project switch replaces the old one and is acknowledged', () => {
  const allow = ['/workspace'];
  const config = { server: { fs: { allow } } };
  const messages = [];
  const handlers = [];
  const server = {
    config,
    environments: { client: { config, moduleGraph: { getModulesByFile: () => undefined } } },
    httpServer: { once: () => undefined },
  };
  const onProcess = process.on;
  const send = process.send;
  process.on = (event, handler) => event === 'message' && handlers.push(handler);
  process.send = (message) => messages.push(message);
  try {
    designComponents().configureServer(server);
    handlers[0]({ type: 'studio:design-root', root: '/a' });
    handlers[0]({ type: 'studio:design-root', root: '/b' });
  } finally {
    process.on = onProcess;
    process.send = send;
  }
  assert.deepEqual(allow, ['/workspace', '/b/.ethlete/design']);
  assert.deepEqual(messages, [
    { type: 'studio:design-root-ready', root: '/a' },
    { type: 'studio:design-root-ready', root: '/b' },
  ]);
});

const switchTo = (root) => {
  const config = { server: { fs: { allow: [] } } };
  const server = {
    config,
    environments: { client: { config, moduleGraph: { getModulesByFile: () => undefined } } },
    httpServer: { once: () => undefined },
    watcher: { add: () => undefined, on: () => undefined },
  };
  const handlers = [];
  const onProcess = process.on;
  const send = process.send;
  process.on = (event, handler) => event === 'message' && handlers.push(handler);
  process.send = () => undefined;
  try {
    designComponents().configureServer(server);
    handlers[0]({ type: 'studio:design-root', root });
  } finally {
    process.on = onProcess;
    process.send = send;
  }
};

const entry = fileURLToPath(new URL('../src/canvas/design-tailwind.css', import.meta.url));
const compile = async (css) => {
  const result = await postcss([tailwindcss(), designTailwindOutput()]).process(css, { from: entry });

  return result.css;
};
const entryCss = async () => (await import('node:fs/promises')).readFile(entry, 'utf8');
const transformed = async () => {
  const code = await entryCss();
  const result = designTailwindSources().transform.call({}, code, entry);

  return result ?? code;
};

test('the design Tailwind entry scans the open project even when it compiled before a project was open, and again after a switch', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-tw-'));
  try {
    for (const [name, klass] of [
      ['a', 'p-[37px]'],
      ['b', 'mt-[41px]'],
    ]) {
      await mkdir(join(dir, name, '.ethlete', 'design', 'p'), { recursive: true });
      await writeFile(join(dir, name, '.ethlete', 'design', 'p', 'x.html'), `<div class="${klass}"></div>`);
    }
    const before = await compile(await transformed());
    assert.doesNotMatch(before, /37px|41px/u);
    switchTo(join(dir, 'a'));
    const first = await compile(await transformed());
    assert.match(first, /p-\\\[37px\\\]/u, 'the first project utility is generated');
    switchTo(join(dir, 'b'));
    const second = await compile(await transformed());
    assert.match(second, /mt-\\\[41px\\\]/u, 'the second project utility is generated');
    assert.doesNotMatch(second, /37px/u, 'the first project is no longer scanned');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the design Tailwind entry scans JS and TS design helpers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-tw-helpers-'));
  try {
    const folder = join(dir, '.ethlete', 'design', 'p');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'a.mjs'), `export const A = 'p-[43px]';\n`);
    await writeFile(join(folder, 'b.js'), `export const B = 'mt-[47px]';\n`);
    switchTo(dir);
    const css = await compile(await transformed());
    assert.match(css, /p-\\\[43px\\\]/u);
    assert.match(css, /mt-\\\[47px\\\]/u);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('Studio own Tailwind scan does not read the electron test sources', async () => {
  const canvas = fileURLToPath(new URL('../src/canvas/canvas.css', import.meta.url));
  const { readFile } = await import('node:fs/promises');
  const result = await postcss([tailwindcss()]).process(await readFile(canvas, 'utf8'), { from: canvas });
  assert.doesNotMatch(result.css, /lg\\:mt-\\\[21px\\\]/u);
});

test('a created or edited design template refreshes the Tailwind entry as a js module update', () => {
  const root = '/studio';
  const module = { url: '/src/canvas/design-tailwind.css' };
  const invalidated = [];
  const sent = [];
  const environment = {
    name: 'client',
    config: { root },
    moduleGraph: {
      getModulesByFile: (file) => (file === `${root}/src/canvas/design-tailwind.css` ? new Set([module]) : undefined),
      invalidateModule: (m) => invalidated.push(m),
    },
    hot: { send: (message) => sent.push(message) },
  };
  const handler = designComponents().hotUpdate.handler;
  handler.call({ environment }, { file: '/p/.ethlete/design/x/new.html', modules: [], timestamp: 1, type: 'create' });
  assert.deepEqual(invalidated, [module]);
  assert.equal(sent[0].updates[0].type, 'js-update');
  assert.equal(sent[0].updates[0].path, module.url);
  handler.call({ environment }, { file: '/p/.ethlete/design/x/a.ts', modules: [], timestamp: 2, type: 'update' });
  assert.equal(sent.filter((message) => message.type === 'update').length, 2, 'an inline template edit refreshes it');
  for (const [at, name] of ['helper.js', 'helper.mjs', 'helper.mts'].entries()) {
    handler.call(
      { environment },
      { file: `/p/.ethlete/design/x/${name}`, modules: [], timestamp: 3 + at, type: 'update' },
    );
  }
  assert.equal(sent.filter((message) => message.type === 'update').length, 5, 'a JS or TS helper edit refreshes it');
});

test('a design template change hands Vite only js modules, so the page is not reloaded', () => {
  const root = '/studio';
  const js = { url: '/src/canvas/design-tailwind.css', type: 'js' };
  const asset = { url: '/@fs/studio/src/canvas/design-tailwind.css', type: 'asset' };
  const environment = {
    name: 'client',
    config: { root },
    moduleGraph: {
      getModulesByFile: (file) =>
        file === `${root}/src/canvas/design-tailwind.css` ? new Set([asset, js]) : undefined,
      invalidateModule: () => undefined,
    },
    hot: { send: () => undefined },
  };
  const handler = designComponents().hotUpdate.handler;
  const file = '/p/.ethlete/design/x/a.html';
  assert.deepEqual(handler.call({ environment }, { file, modules: [], timestamp: 1, type: 'create' }), [js]);
  assert.deepEqual(handler.call({ environment }, { file, modules: [asset], timestamp: 2, type: 'update' }), [js]);
});

const designServerOf = async (dir) => {
  const server = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    appType: 'custom',
    plugins: [designSourceFence(), designComponents()],
    server: { middlewareMode: true, ws: false, fs: { allow: [dir] } },
  });
  const environment = server.environments.client;
  const served = (file) => environment.transformRequest(`/@fs${file}`).then((result) => result?.code ?? '');

  return { server, served };
};

const settle = async (check, what, ms = 3000) => {
  const end = Date.now() + ms;
  for (;;) {
    if (await check()) return;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

test('a second save of a design file right after the first one still reaches the served module', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-save-'));
  const file = join(dir, '.ethlete/design/produkt/pages/start/v/page.component.ts');
  await mkdir(join(file, '..'), { recursive: true });
  await writeFile(file, "export const A = 'sauber';\n");
  const { server, served } = await designServerOf(dir);
  try {
    assert.match(await served(file), /sauber/u);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await writeFile(file, "export const A = 'abgelehnt';\nexport const B = () => parent;\n");
    await settle(async () => /Studio lehnt/u.test(await served(file)), 'the refusal is served');
    await writeFile(file, "export const A = 'wieder sauber';\n");
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.match(await served(file), /wieder sauber/u, 'the clean save replaces the cached refusal');
  } finally {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('a design .js or .mts helper with a banned global is served as a refusal', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-helper-'));
  const folder = join(dir, '.ethlete/design/produkt/pages/start/v');
  await mkdir(folder, { recursive: true });
  const { server, served } = await designServerOf(dir);
  try {
    for (const name of ['helper.js', 'helper.mjs', 'helper.mts', 'helper.cjs']) {
      await writeFile(join(folder, name), 'export const B = () => parent;\n');
      assert.match(await served(join(folder, name)), /Studio lehnt/u, name);
    }
  } finally {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('a symlink in a product folder whose real path leaves the folder is served as a refusal', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-symlink-'));
  const folder = join(dir, '.ethlete/design/produkt/pages/start/v');
  const outside = join(dir, 'outside');
  await mkdir(folder, { recursive: true });
  await mkdir(outside, { recursive: true });
  await writeFile(join(outside, 'helper.ts'), 'export const B = () => parent;\n');
  await writeFile(join(outside, 'clean.ts'), "export const C = 'sauber';\n");
  await symlink(join(outside, 'helper.ts'), join(folder, 'helper.ts'));
  await symlink(join(outside, 'clean.ts'), join(folder, 'clean.ts'));
  await symlink(outside, join(folder, 'shared'));
  await writeFile(join(folder, 'page.component.ts'), "export { C } from './shared/clean';\n");
  const { server, served } = await designServerOf(dir);
  try {
    assert.match(await served(join(folder, 'helper.ts')), /Studio lehnt.*Produktordner/u);
    assert.match(await served(join(folder, 'clean.ts')), /Studio lehnt.*Produktordner/u);
    const resolved = await server.environments.client.pluginContainer.resolveId(
      './shared/clean',
      join(folder, 'page.component.ts'),
    );
    assert.ok(resolved?.id.startsWith('\0'), resolved?.id);
    assert.doesNotMatch(await served(join(folder, 'page.component.ts')), /outside\/clean/u);
  } finally {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('a product folder reached through a symlink stays fenced', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-symlinked-product-'));
  const real = join(dir, 'real-produkt');
  await mkdir(join(real, 'v'), { recursive: true });
  await mkdir(join(dir, '.ethlete/design'), { recursive: true });
  await symlink(real, join(dir, '.ethlete/design/produkt'));
  await writeFile(join(real, 'v/bad.ts'), 'export const B = () => parent;\n');
  await writeFile(join(real, 'v/a.ts'), "export { C } from './b';\n");
  await writeFile(join(real, 'v/b.ts'), "export const C = 'sauber';\n");
  const { server, served } = await designServerOf(dir);
  try {
    const lexical = join(dir, '.ethlete/design/produkt/v');
    assert.match(await served(join(lexical, 'bad.ts')), /Studio lehnt.*parent/u);
    const clean = await served(join(lexical, 'a.ts'));
    assert.doesNotMatch(clean, /Studio lehnt/u);
    assert.match(clean, /\/v\/b\.ts/u);
  } finally {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
