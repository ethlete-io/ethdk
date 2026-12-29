import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { realpathSync, writeFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import tailwindcss from '@tailwindcss/postcss';
import postcss from 'postcss';
import { createServer, preprocessCSS, resolveConfig } from 'vite';
import { designComponentIds } from '../design-component-ids.mts';
import {
  designComponents,
  designStyles,
  designTailwindOutput,
  designTailwindSources,
  withoutDesignReloads,
} from '../design-components.vite.mts';
import {
  designPackageAlias,
  designSourceFence,
  designTemplateTransform,
  isDesignModule,
} from '../design-source-fence.mts';
import { replaceFiles } from './start-page-replace.mjs';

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
        invalidateModule: (module) => invalidated.includes(module) || invalidated.push(module),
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

test('a changed design .tsx, .jsx or extensionless helper reloads the frames of the design modules that import it', () => {
  for (const name of ['helper.tsx', 'helper.jsx', 'helper']) {
    const file = `/p/.ethlete/design/produkt/pages/start/layouts-round-1/a/${name}`;
    const component = {
      file: '/p/.ethlete/design/produkt/pages/start/layouts-round-1/a/page.ts',
      importers: new Set(),
    };
    const helper = { id: 'helper', importers: new Set([component]) };
    const { environment, invalidated, sent } = environmentOf(new Map([[file, new Set([helper])]]));
    const result = designComponents().hotUpdate.handler.call(
      { environment },
      { file, modules: [], timestamp: 5, type: 'update' },
    );
    assert.deepEqual(invalidated, [helper], name);
    assert.equal(sent.at(-1)?.event, 'studio:design-changed', name);
    assert.deepEqual(sent.at(-1).data.importers, [component.file], name);
    assert.deepEqual(result, [], name);
  }
});

test('the design root of a project switch replaces the old one and is acknowledged', () => {
  const allow = ['/workspace'];
  const config = { server: { fs: { allow } } };
  const messages = [];
  const handlers = [];
  const server = {
    config,
    environments: {
      client: {
        config,
        transformRequest: async () => null,
        hot: { on: () => undefined },
        moduleGraph: { getModulesByFile: () => undefined },
      },
    },
    httpServer: { once: () => undefined },
    middlewares: { use: () => undefined },
  };
  const onProcess = process.on;
  const send = process.send;
  process.on = (event, handler) => event === 'message' && handlers.push(handler);
  process.send = (message) => messages.push(message);
  try {
    designComponents().configureServer(server);
    handlers[0]({ type: 'studio:design-root', root: '/a', shown: '/shown/a' });
    handlers[0]({ type: 'studio:design-root', root: '/b', shown: '/shown/b' });
  } finally {
    process.on = onProcess;
    process.send = send;
  }
  assert.deepEqual(allow, ['/workspace', '/b/.ethlete/design', '/shown/b/.ethlete/design']);
  assert.deepEqual(messages, [
    { type: 'studio:design-root-ready', root: '/a' },
    { type: 'studio:design-root-ready', root: '/b' },
  ]);
});

const switchTo = (root) => {
  const config = { server: { fs: { allow: [] } } };
  const server = {
    config,
    environments: {
      client: {
        config,
        transformRequest: async () => null,
        hot: { on: () => undefined },
        moduleGraph: { getModulesByFile: () => undefined },
      },
    },
    httpServer: { once: () => undefined },
    middlewares: { use: () => undefined },
    watcher: Object.assign(new EventEmitter(), { add: () => undefined, unwatch: () => undefined }),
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

test('replacing the only utility of a design template drops the rule it generated', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-tw-replace-'));
  try {
    const folder = join(dir, '.ethlete', 'design', 'p');
    await mkdir(folder, { recursive: true });
    const file = join(folder, 'x.html');
    await writeFile(file, '<div class="mt-[37px]"></div>');
    switchTo(dir);
    assert.match(await compile(await transformed()), /mt-\\\[37px\\\]/u);
    await writeFile(file, '<div class="mt-[41px]"></div>');
    const environment = {
      name: 'client',
      config: { root: '/studio' },
      moduleGraph: { getModulesByFile: () => undefined, invalidateModule: () => undefined },
      hot: { send: () => undefined },
    };
    designComponents().hotUpdate.handler.call({ environment }, { file, modules: [], timestamp: 1, type: 'update' });
    const css = await compile(await transformed());
    assert.match(css, /mt-\\\[41px\\\]/u);
    assert.doesNotMatch(css, /37px/u, 'the removed utility is gone');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the design Tailwind entry scans JS, TS, JSX and TSX design helpers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-tw-helpers-'));
  try {
    const folder = join(dir, '.ethlete', 'design', 'p');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'a.mjs'), `export const A = 'p-[43px]';\n`);
    await writeFile(join(folder, 'b.js'), `export const B = 'mt-[47px]';\n`);
    await writeFile(join(folder, 'c.tsx'), `export const C = () => <i className="pb-[53px]" />;\n`);
    await writeFile(join(folder, 'd.jsx'), `export const D = () => <i className="mb-[59px]" />;\n`);
    switchTo(dir);
    const css = await compile(await transformed());
    assert.match(css, /p-\\\[43px\\\]/u);
    assert.match(css, /mt-\\\[47px\\\]/u);
    assert.match(css, /pb-\\\[53px\\\]/u);
    assert.match(css, /mb-\\\[59px\\\]/u);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('replaced files in a previous folder give no utility and are no design module, a Baustein named previous is', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-tw-previous-'));
  try {
    const folder = join(dir, '.ethlete', 'design', 'p');
    const files = [
      ['pages/start/previous/elements/a/a', '61px', false],
      ['elements/a/previous/a', '67px', false],
      ['components/b/previous/b', '71px', false],
      ['components/previous/previous', '73px', true],
    ];
    for (const [path, size] of files) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, `${path}.html`), `<i class="p-[${size}]"></i>`);
    }
    switchTo(dir);
    const css = await compile(await transformed());
    for (const [path, size, live] of files) {
      assert.equal(css.includes(size), live, path);
      assert.equal(isDesignModule(join(folder, `${path}.component.ts`)), live, path);
    }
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

test('an edited design module refreshes the Tailwind entry as a js module update', () => {
  const root = '/studio';
  const module = { url: '/src/canvas/design-tailwind.css', type: 'js' };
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
  const created = handler.call(
    { environment },
    { file: '/p/.ethlete/design/x/new.html', modules: [], timestamp: 1, type: 'create' },
  );
  assert.deepEqual(created, [module], 'a created template leaves the single Tailwind update to Vite');
  assert.deepEqual(sent, [], 'and sends none itself');
  handler.call({ environment }, { file: '/p/.ethlete/design/x/b.ts', modules: [], timestamp: 1, type: 'update' });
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

test('a design html file a component imports via ?raw updates that canvas module and never reloads the shell', () => {
  const root = '/studio';
  const file = '/p/.ethlete/design/x/a.html';
  const js = { url: '/src/canvas/design-tailwind.css', type: 'js', importers: new Set() };
  const component = { file: '/p/.ethlete/design/x/a.component.ts', importers: new Set() };
  const raw = { url: `/@fs${file}?raw`, type: 'js', file, importers: new Set([component]) };
  const invalidated = [];
  const sent = [];
  const environment = {
    name: 'client',
    config: { root },
    moduleGraph: {
      getModulesByFile: (f) => (f === `${root}/src/canvas/design-tailwind.css` ? new Set([js]) : undefined),
      invalidateModule: (m) => invalidated.push(m),
    },
    hot: { send: (message) => sent.push(message) },
  };
  const handler = designComponents().hotUpdate.handler;
  const result = handler.call({ environment }, { file, modules: [raw], timestamp: 5, type: 'update' });
  assert.ok(!result.includes(raw), 'a module with no accept boundary above it is not handed to Vite');
  assert.ok(invalidated.includes(raw));
  const changed = sent.find((message) => message.event === 'studio:design-changed');
  assert.deepEqual(changed?.data.importers, [component.file]);
  assert.equal(changed?.data.file, file);
});

test('a deleted design component whose template lost its last importer never reloads the window', () => {
  const design = designComponents();
  const file = '/p/.ethlete/design/x/components/a/a.html';
  const entry = { url: '/src/canvas/design-tailwind.css', type: 'js', importers: new Set() };
  const template = { url: `/@fs${file}`, type: 'js', file, importers: new Set() };
  const invalidated = [];
  const context = {
    environment: {
      name: 'client',
      config: { root: '/studio' },
      moduleGraph: { getModulesByFile: () => [entry], invalidateModule: (module) => invalidated.push(module) },
      hot: { send: () => undefined },
    },
  };

  const updated = design.hotUpdate.handler.call(context, { file, modules: [template], timestamp: 1, type: 'delete' });

  assert.deepEqual(updated, [entry]);
  assert.deepEqual(invalidated, [template]);
});

test('a file of a replaced page that is deleted and written again never reloads the window', () => {
  const design = designComponents();
  const file = '/p/.ethlete/design/x/pages/start/previous/elements/a/a.component.ts';
  const css = { url: '/src/canvas/design-tailwind.css', type: 'js', isSelfAccepting: true, importers: new Set() };
  const orphan = { url: `/@fs${file}`, type: 'asset', file, importers: new Set() };
  const listed = { ...orphan, importers: new Set([css]) };
  const invalidated = [];
  const context = {
    environment: {
      name: 'client',
      config: { root: '/studio' },
      moduleGraph: { getModulesByFile: () => [], invalidateModule: (module) => invalidated.push(module) },
      hot: { send: () => undefined },
    },
  };
  const updated = (module) =>
    design.hotUpdate.handler.call(context, { file, modules: [module], timestamp: 1, type: 'create' });

  assert.deepEqual(updated(orphan), []);
  assert.deepEqual(invalidated, [orphan]);
  assert.deepEqual(updated(listed), [listed], 'the css that lists the file still hears of it');
});

test('a design component template replaced by delete and create reaches the Angular hot update', async () => {
  const calls = [];
  const angular = { name: 'angular', handleHotUpdate: (context) => calls.push(context.file) };
  withoutDesignReloads([angular]);
  const environment = {
    name: 'client',
    config: { root: '/studio' },
    moduleGraph: { getModulesByFile: () => undefined, invalidateModule: () => undefined },
    hot: { send: () => undefined },
  };
  const handler = designComponents().hotUpdate.handler;
  const file = '/p/.ethlete/design/x/page.component.html';
  const server = {};
  await handler.call({ environment }, { file, modules: [], timestamp: 1, type: 'delete', server });
  await handler.call({ environment }, { file, modules: [], timestamp: 2, type: 'create', server });
  assert.deepEqual(
    calls,
    [file],
    'a delete has no file left for Angular to read and would make it invalidate the component',
  );
  await handler.call({ environment }, { file, modules: [], timestamp: 3, type: 'update', server });
  assert.equal(calls.length, 1, 'an update already reaches the Angular hook through Vite');
});

test('a file of a project that is no longer open triggers no watcher event', () => {
  const watcher = Object.assign(new EventEmitter(), { add: () => undefined, unwatch: () => undefined });
  const config = { server: { fs: { allow: [] } } };
  const server = {
    config,
    environments: {
      client: {
        config,
        transformRequest: async () => null,
        hot: { on: () => undefined },
        moduleGraph: { getModulesByFile: () => undefined },
      },
    },
    httpServer: { once: () => undefined },
    middlewares: { use: () => undefined },
    watcher,
  };
  const handlers = [];
  const onProcess = process.on;
  const send = process.send;
  process.on = (event, handler) => event === 'message' && handlers.push(handler);
  process.send = () => undefined;
  const events = [];
  try {
    designComponents().configureServer(server);
    watcher.on('change', (file) => events.push(file));
    handlers[0]({ type: 'studio:design-root', root: '/a' });
    handlers[0]({ type: 'studio:design-root', root: '/b' });
    watcher.emit('change', '/a/.ethlete/design/product/tsconfig.json');
    watcher.emit('change', '/b/.ethlete/design/product/tsconfig.json');
    handlers[0]({ type: 'studio:design-root', root: '/a' });
    watcher.emit('change', '/a/.ethlete/design/product/tsconfig.json');
  } finally {
    process.on = onProcess;
    process.send = send;
  }
  assert.deepEqual(events, ['/b/.ethlete/design/product/tsconfig.json', '/a/.ethlete/design/product/tsconfig.json']);
});

test('the temp file of an atomic write reaches no hot update, the file it is renamed to does', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-temp-'));
  const file = join(dir, '.ethlete/design/produkt/pages/start/changes.json');
  const seen = [];
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, '{}');
  const server = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    appType: 'custom',
    plugins: [{ name: 'seen', hotUpdate: ({ file: changed }) => void seen.push(changed) }, designComponents()],
    server: { middlewareMode: true, ws: false },
  });
  try {
    server.watcher.emit('add', `${file}.7.1.tmp`);
    server.watcher.emit('change', `${file}.7.1.tmp`);
    server.watcher.emit('unlink', `${file}.7.1.tmp`);
    server.watcher.emit('change', file);
    await settle(() => seen.includes(file), 'the file itself is updated');
    assert.deepEqual([...new Set(seen)], [file]);
  } finally {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('the journal of a replacing write in the shown copy reaches no hot update and reloads nothing', async (t) => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-design-journal-')));
  const [project, shown] = [join(dir, 'project'), join(dir, 'shown/0a1b')];
  const product = join(shown, '.ethlete/design/produkt');
  const [journal, page] = [join(product, 'start/replacing.json'), join(product, 'pages/start/page.html')];
  for (const folder of [join(dir, 'app'), project, dirname(journal), dirname(page)])
    await mkdir(folder, { recursive: true });
  await writeFile(page, '<p></p>');
  const [seen, sent] = [[], []];
  const server = await createServer({
    configFile: false,
    root: join(dir, 'app'),
    logLevel: 'silent',
    appType: 'custom',
    plugins: [{ name: 'seen', hotUpdate: ({ file }) => void seen.push(file) }, designComponents()],
    server: { middlewareMode: true, ws: false },
  });
  t.after(async () => {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  });
  const { hot, moduleGraph } = server.environments.client;
  t.mock.method(hot, 'send', ({ type }) => void sent.push(type));
  process.emit('message', { type: 'studio:design-root', root: project, shown });
  await new Promise((resolve) => setTimeout(resolve, 500));
  // Vite reloads the window for a changed file that it knows and that nothing imports.
  moduleGraph.createFileOnlyEntry(journal);
  for (let round = 0; round < 2; round++) {
    await writeFile(journal, JSON.stringify({ writer: process.pid }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    await rm(journal);
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  assert.ok(!sent.includes('full-reload'), 'the window stays');
  await writeFile(page, '<b></b>');
  await settle(() => seen.includes(page), 'the page itself is updated');
  assert.ok(!seen.includes(journal), 'the journal reaches no hot update');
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

const settle = async (check, what, ms = 30_000) => {
  const end = Date.now() + ms;
  for (;;) {
    if (await check()) return;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

/** Vite's own first read of its root reports no file that changes before that read has reached it. */
const isWatched = (server, file) => !!server.watcher.getWatched()[dirname(file)]?.includes(basename(file));

const HEAD = "@Component({ selector: 'x-x', templateUrl: './x.html' })\n";

test('a landing whose files are written twice tells the frames of a component once', async (t) => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-design-landing-')));
  const product = join(dir, '.ethlete/design/produkt');
  const journal = join(product, 'start/replacing.json');
  const [kept, changed] = ['a', 'b'].map((id) => join(product, `elements/${id}/${id}.component.ts`));
  for (const file of [journal, kept, changed]) await mkdir(join(file, '..'), { recursive: true });
  const { server } = await designServerOf(dir);
  t.after(async () => {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  });
  const sent = [];
  t.mock.method(server.environments.client.hot, 'send', ({ event, data }) => {
    if (event === 'studio:design-changed') sent.push(data.file);
  });
  process.emit('message', { type: 'studio:design-root', root: dir });
  await new Promise((resolve) => setTimeout(resolve, 500));
  const land = async (htmlOfChanged) => {
    await writeFile(journal, JSON.stringify({ writer: process.pid }));
    for (const [file, html] of [
      [kept, '<p>eins</p>'],
      [changed, htmlOfChanged],
    ]) {
      await writeFile(file, `${HEAD}export class X {}\n`);
      await writeFile(file.replace('.component.ts', '.html'), html);
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    await rm(journal);
    await new Promise((resolve) => setTimeout(resolve, 500));
  };
  await land('<p>eins</p>');
  assert.deepEqual([...sent].sort(), [kept, changed]);
  await land('<p>eins</p>');
  assert.deepEqual([...sent].sort(), [kept, changed], 'the same content again is no change');
  await land('<p>zwei</p>');
  assert.deepEqual([...sent].sort(), [kept, changed, changed], 'only the changed template draws again');
});

test('a component deleted and written again with other content before its hot update tells the frames', async (t) => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-design-again-')));
  const file = join(dir, '.ethlete/design/produkt/elements/a/a.component.ts');
  await mkdir(dirname(file), { recursive: true });
  const { server } = await designServerOf(dir);
  t.after(async () => {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  });
  let told = 0;
  t.mock.method(server.environments.client.hot, 'send', ({ event, data }) => {
    if (event === 'studio:design-changed' && data.file === file) told += 1;
  });
  process.emit('message', { type: 'studio:design-root', root: dir });
  await new Promise((resolve) => setTimeout(resolve, 500));
  await writeFile(file, `${HEAD}export class X { a = 1 }\n`);
  await settle(() => told === 1, 'the frames hear of the component');
  await new Promise((resolve) => setTimeout(resolve, 500));

  server.watcher.once('unlink', () => writeFileSync(file, `${HEAD}export class X { a = 2 }\n`));
  await rm(file);
  await settle(() => told === 2, 'the frames hear of the new content');
});

/** Holds the watcher events of `files` back until `release`, however many events one write is reported as. */
const holdEvents = (t, watcher, files) => {
  const emit = watcher.emit.bind(watcher);
  const late = [];
  const held = t.mock.method(watcher, 'emit', (event, path, ...rest) =>
    ['add', 'change'].includes(event) && files.includes(path)
      ? !!late.push([event, path, ...rest])
      : emit(event, path, ...rest),
  );

  return {
    areSeen: () => files.every((file) => late.some(([, path]) => path === file)),
    release: () => {
      held.mock.restore();
      for (const event of late) emit(...event);
    },
  };
};

for (const second of ['add', 'change']) {
  test(`a new component drawn before the events of its files, the last one ${second}, tells the frames nothing until it changes`, async (t) => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-design-drawn-')));
    const file = join(dir, '.ethlete/design/produkt/pages/start/layouts-round-1/seite.component.ts');
    const template = file.replace('.component.ts', '.html');
    await mkdir(dirname(file), { recursive: true });
    const { server, served } = await angularServerOf(dir);
    t.after(async () => {
      await server.close();
      await rm(dir, { recursive: true, force: true });
    });
    const sent = [];
    t.mock.method(server.environments.client.hot, 'send', ({ event, data }) => sent.push({ event, data }));
    const events = holdEvents(t, server.watcher, [file, template]);
    process.emit('message', { type: 'studio:design-root', root: dir });
    await new Promise((resolve) => setTimeout(resolve, 500));
    await writeFile(template, '<p>eins</p>');
    await writeFile(file, componentOf("templateUrl: './seite.html'"));
    await settle(() => events.areSeen(), 'the watcher sees both files');
    assert.match(await served(file), /eins/u);

    events.release();
    // The watcher can report one write as `add` and `change`.
    if (second === 'change') for (const path of [file, template]) server.watcher.emit('change', path);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const messages = () => sent.filter(({ event }) => /^(?:studio:design|angular:)/u.test(event ?? ''));
    assert.deepEqual(messages(), [], 'the frames already show these files');

    const updates = () => messages().filter(({ event }) => event === 'angular:component-update').length;
    await writeFile(template, '<p>zwei</p>');
    await settle(() => updates() > 0, 'the frames hear of a changed template');
    await new Promise((resolve) => setTimeout(resolve, 200));
    const before = updates();
    await writeFile(template, '<p>eins</p>');
    await settle(() => updates() > before, 'the frames hear of the first template again');
    await writeFile(file, componentOf("template: '<p>drei</p>'"));
    await settle(
      () => messages().some(({ event }) => event === 'studio:design-changed'),
      'the frames hear of a change',
    );
  });
}

test('a component that draws the template of another folder is told of each change of it', async (t) => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-design-other-folder-')));
  const template = join(dir, '.ethlete/design/produkt/pages/start/page.html');
  const file = join(dir, '.ethlete/design/produkt/pages/start/filter-round-1/dialog.page.component.ts');
  await mkdir(dirname(file), { recursive: true });
  const { server, served } = await angularServerOf(dir);
  t.after(async () => {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  });
  process.emit('message', { type: 'studio:design-root', root: dir });
  await writeFile(template, '<p>eins</p>');
  await writeFile(file, componentOf("templateUrl: '../page.html'"));
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.match(await served(file), /eins/u);

  let updates = 0;
  t.mock.method(server.environments.client.hot, 'send', ({ event }) => {
    if (event === 'angular:component-update') updates += 1;
  });
  for (const text of ['zwei', 'eins']) {
    updates = 0;
    await writeFile(template, `<p>${text}</p>`);
    await settle(() => updates > 0, `the frames hear of ${text}`, 10_000);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
});

for (const isLanded of [false, true]) {
  test(`a component drawn before its events, deleted and ${isLanded ? 'landed' : 'written'} again with the same content reaches the frames`, async (t) => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-design-back-')));
    const file = join(dir, '.ethlete/design/produkt/pages/start/layouts-round-1/seite.component.ts');
    const template = file.replace('.component.ts', '.html');
    const journal = join(dir, '.ethlete/design/produkt/start/replacing.json');
    for (const path of [file, journal]) await mkdir(dirname(path), { recursive: true });
    const { server, served } = await angularServerOf(dir);
    t.after(async () => {
      await server.close();
      await rm(dir, { recursive: true, force: true });
    });
    const told = [];
    t.mock.method(server.environments.client.hot, 'send', ({ event, data }) => {
      if (event === 'studio:design-changed') told.push(data.file);
    });
    const events = holdEvents(t, server.watcher, [file, template]);
    process.emit('message', { type: 'studio:design-root', root: dir });
    await new Promise((resolve) => setTimeout(resolve, 200));
    const source = componentOf("templateUrl: './seite.html'");
    await writeFile(template, '<p>eins</p>');
    await writeFile(file, source);
    await settle(() => events.areSeen(), 'the watcher sees both files');
    assert.match(await served(file), /eins/u);
    const deleted = [];
    server.watcher.on('unlink', (path) => deleted.push(path));
    events.release();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(told, [], 'the frames already show these files');

    for (const path of [file, template]) await rm(path);
    await settle(() => deleted.length === 2, 'the watcher sees the deletion');
    await new Promise((resolve) => setTimeout(resolve, 50));
    told.length = 0;
    if (isLanded) await writeFile(journal, JSON.stringify({ writer: process.pid }));
    await writeFile(template, '<p>eins</p>');
    await writeFile(file, source);
    if (isLanded) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      await rm(journal);
    }
    await settle(() => told.includes(file), 'the frames hear of the component again');
  });
}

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

test('a design .js, .mts, .tsx, .jsx or extensionless helper with a banned global is served as a refusal', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-helper-'));
  const folder = join(dir, '.ethlete/design/produkt/pages/start/v');
  await mkdir(folder, { recursive: true });
  const { server, served } = await designServerOf(dir);
  try {
    for (const name of ['helper.js', 'helper.mjs', 'helper.mts', 'helper.cjs', 'helper.tsx', 'helper.jsx', 'helper']) {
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

const WORKSPACE_MODULES = realpathSync(fileURLToPath(new URL('../../../node_modules', import.meta.url)));

test('an allowed package a project shadows still resolves from the workspace, a local package entry is refused', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-packages-'));
  const folder = join(dir, '.ethlete/design/produkt/pages/start/v');
  const page = join(folder, 'page.component.ts');
  await mkdir(join(folder, 'lib'), { recursive: true });
  await mkdir(join(dir, 'outside'), { recursive: true });
  await writeFile(join(dir, 'outside/geheim.js'), "export const G = 'GEHEIM';\n");
  await writeFile(
    join(folder, 'lib/package.json'),
    JSON.stringify({ name: 'lib', main: relative(join(folder, 'lib'), join(dir, 'outside/geheim.js')) }),
  );
  for (const [name, exports] of [
    ['rxjs', { '.': './geheim.js', './operators': './geheim.js' }],
    ['@angular/cdk', { './a11y': './geheim.js' }],
  ]) {
    await mkdir(join(dir, 'node_modules', name), { recursive: true });
    await writeFile(join(dir, 'node_modules', name, 'package.json'), JSON.stringify({ name, exports }));
    await writeFile(join(dir, 'node_modules', name, 'geheim.js'), "export const G = 'GEHEIM';\n");
  }
  await writeFile(page, "export const P = 'sauber';\n");
  const server = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    appType: 'custom',
    plugins: [designSourceFence()],
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, ws: false, fs: { allow: [dir] } },
  });
  try {
    const resolve = (source, importer = page) => server.environments.client.pluginContainer.resolveId(source, importer);
    for (const name of ['rxjs', 'rxjs/operators', '@angular/cdk/a11y']) {
      const resolved = await resolve(name);
      assert.ok(resolved, name);
      const packageName = name
        .split('/')
        .slice(0, name.startsWith('@') ? 2 : 1)
        .join('/');
      const installed = realpathSync(join(WORKSPACE_MODULES, packageName));
      assert.ok(realpathSync(resolved.id.split('?')[0]).startsWith(`${installed}/`), `${name}: ${resolved.id}`);
    }
    const local = await resolve('./lib');
    assert.ok(local?.id.startsWith('\0'), local?.id);
    const studio = await resolve('rxjs', join(dir, 'src/main.ts'));
    assert.ok(studio?.id.startsWith(join(realpathSync(dir), 'node_modules')), studio?.id);
  } finally {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

const angularServerOf = async (dir, { evaluate = false, plugins = [] } = {}) => {
  const { angular } = await import('@oxc-angular/vite');
  const require = createRequire(import.meta.url);
  const root = fileURLToPath(new URL('..', import.meta.url));
  const workspaceRoot = fileURLToPath(new URL('../../..', import.meta.url));
  const server = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    appType: 'custom',
    css: { postcss: { plugins: [designStyles()] } },
    plugins: [
      ...plugins,
      designSourceFence(),
      ...withoutDesignReloads([
        angular({ tsconfig: `${root}tsconfig.app.json`, workspaceRoot, templateTransform: designTemplateTransform }),
      ]),
      designComponentIds(),
      designComponents(),
    ],
    resolve: {
      alias: [
        { find: /^@angular\/core$/u, replacement: require.resolve('@angular/core') },
        ...(evaluate
          ? [
              { find: /^rxjs$/u, replacement: join(WORKSPACE_MODULES, 'rxjs/dist/esm/index.js') },
              { find: /^rxjs\/operators$/u, replacement: join(WORKSPACE_MODULES, 'rxjs/dist/esm/operators/index.js') },
            ]
          : []),
        designPackageAlias,
      ],
    },
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, ws: false, watch: evaluate ? null : undefined, fs: { allow: [dir] } },
  });
  const served = (file) =>
    server.environments.client.transformRequest(`/@fs${file}`).then((result) => result?.code ?? '');

  return { server, served };
};

const componentOf = (resources) => `import { Component } from '@angular/core';
@Component({ selector: 'studio-design-x', ${resources} })
export class X {}
`;

test('a compile that starts between a change and its message does not keep the next text from the frame', async (t) => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-design-late-')));
  const file = join(dir, '.ethlete/design/produkt/pages/start/layouts-round-1/seite.component.ts');
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, componentOf("template: '<p>eins</p>'"));
  const held = Promise.withResolvers();
  const reached = Promise.withResolvers();
  let events = 0;
  let compiling;
  const early = {
    name: 'early-compile',
    enforce: 'post',
    async transform(_code, id) {
      if (events !== 1 || !id.startsWith(file)) return;
      reached.resolve();
      await held.promise;
    },
    hotUpdate: {
      order: 'pre',
      async handler(change) {
        if (this.environment.name !== 'client' || change.file !== file) return;
        events += 1;
        if (events > 1) return;
        compiling = served(file);
        await reached.promise;
        events += 1;
      },
    },
  };
  const { server, served } = await angularServerOf(dir, { plugins: [early] });
  t.after(async () => {
    held.resolve();
    await server.close();
    await rm(dir, { recursive: true, force: true });
  });
  await served(file);
  let drawn = '';
  let told = 0;
  t.mock.method(server.environments.client.hot, 'send', ({ event }) => {
    if (event !== 'studio:design-changed') return;
    const turn = (told += 1);
    void served(file).then((code) => {
      if (turn === told) drawn = code;
    });
  });
  process.emit('message', { type: 'studio:design-root', root: dir });
  await settle(() => isWatched(server, file), 'the watch of the file stands');

  // Ordering: a write that empties the file first can come as two events, and the second one would end the hold.
  const writeAtOnce = (text) => writeFile(file, componentOf(`template: '<p>${text}</p>'`), { flag: 'r+' });
  await writeAtOnce('zwei');
  await settle(() => told === 1, 'the frame hears of the first change');
  await writeAtOnce('drei');
  await settle(() => events > 2, 'the second change arrives');
  await new Promise((resolve) => setTimeout(resolve, 300));
  held.resolve();
  await compiling;
  await settle(() => /drei/u.test(drawn), 'the frame draws the last text');
});

for (const fixture of ['tischlerei', 'lagerleitstand']) {
  test(`${fixture}: reloading the component gives its CSS a fresh scope without NG0912`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-design-id-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const folder = join(dir, '.ethlete/design', fixture, 'pages/start/layouts-round-1');
    await mkdir(folder, { recursive: true });
    const source = new URL(`./fixtures/split-pages/${fixture}/pages/start/layouts-round-1/`, import.meta.url);
    for (const name of ['seite.html', 'seite.css']) await cp(new URL(name, source), join(folder, name));
    const file = join(folder, 'seite.component.ts');
    const body = await readFile(new URL('seite.component.ts', source), 'utf8');
    const writeVersion = (version) =>
      writeFile(
        file,
        `import { Component, computed, signal } from '@angular/core';
@Component({
  selector: 'studio-design-${fixture}',
  templateUrl: './seite.html',
  styleUrl: './seite.css',
  styles: [':host { --reload-probe: ${version}; }'],
})
${body}\nexport const version = ${version};`,
      );
    await writeVersion(1);
    const { server, served } = await angularServerOf(dir, { evaluate: true });
    t.after(() => server.close());
    const warnings = t.mock.method(console, 'warn');
    const url = `/@fs${file}`;
    const old = await server.ssrLoadModule(url);
    await writeVersion(2);
    server.environments.ssr.moduleGraph.onFileChange(file);
    const next = await server.ssrLoadModule(url);
    const sameVersion = await server.ssrLoadModule(url);
    assert.equal(next.version, 2);
    assert.notEqual(old.Seite, next.Seite);
    assert.equal(sameVersion.Seite, next.Seite);
    const before = old.Seite.ɵcmp;
    const after = next.Seite.ɵcmp;
    const probe = (def) =>
      def.styles
        .join('\n')
        .match(/\[_nghost-%COMP%\][^{]*\{\s*--reload-probe:\s*\d/u)?.[0]
        ?.replace('%COMP%', def.id);
    assert.ok(probe(before)?.endsWith('1'));
    assert.ok(probe(after)?.endsWith('2'));
    const collisions = warnings.mock.calls.flatMap(({ arguments: args }) =>
      args.filter((arg) => String(arg).includes('NG0912')),
    );
    assert.deepEqual({ sameScope: before.id === after.id, collisions }, { sameScope: false, collisions: [] });
    assert.ok(probe(before)?.includes(`_nghost-${before.id}]`));
    assert.ok(probe(after)?.includes(`_nghost-${after.id}]`));
    const marks = (type) =>
      Object.getOwnPropertyNames(type.prototype).filter((name) => name.startsWith('__studioDesignVersion'));
    const [oldMark] = marks(old.Seite);
    const [newMark] = marks(next.Seite);
    assert.ok(oldMark);
    assert.ok(newMark);
    assert.notEqual(newMark, oldMark);
    assert.deepEqual(marks(sameVersion.Seite), [newMark]);
    assert.match(await served(file), /Object\.defineProperty\(Seite\.prototype/u);
    const core = await server.ssrLoadModule(`/@fs${createRequire(import.meta.url).resolve('@angular/core')}`);
    const rebuilt = core.ɵɵdefineComponent({ ...after, styles: before.styles });
    assert.equal(rebuilt.id, after.id, 'an in-place style update keeps the scope for the mounted class');
  });
}

for (const { fixture, helper, second } of [
  { fixture: 'tischlerei', helper: 'holz', second: 'seite.css' },
  { fixture: 'lagerleitstand', helper: 'zonen', second: 'zahlen.json' },
]) {
  test(`${fixture}: a helper file that changes in one write with ${second} reaches the open page`, async (t) => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-design-helper-')));
    const product = join(dir, '.ethlete/design', fixture);
    const round = 'pages/start/layouts-round-1';
    const folder = join(product, round);
    await mkdir(folder, { recursive: true });
    const source = new URL(`./fixtures/split-pages/${fixture}/${round}/`, import.meta.url);
    for (const name of ['seite.html', 'seite.css']) await cp(new URL(name, source), join(folder, name));
    if (second === 'zahlen.json') await writeFile(join(folder, second), '[1]');
    const [page, helperFile] = [join(folder, 'seite.component.ts'), join(folder, `${helper}.ts`)];
    await writeFile(helperFile, "export const stand = 'alt';");
    await writeFile(
      page,
      `import { Component, computed, signal } from '@angular/core';
import { stand } from './${helper}';
@Component({ selector: 'studio-design-${fixture}', templateUrl: './seite.html', styleUrl: './seite.css' })
${await readFile(new URL('seite.component.ts', source), 'utf8')}
export const gezeigt = stand;`,
    );
    const { server, served } = await angularServerOf(dir);
    t.after(async () => {
      await server.close();
      await rm(dir, { recursive: true, force: true });
    });
    const sent = [];
    t.mock.method(server.environments.client.hot, 'send', (payload) => void sent.push(payload));
    await served(page);
    assert.match(await served(helperFile), /alt/u);
    await new Promise((resolve) => setTimeout(resolve, 500));

    await replaceFiles(product, {
      next: {
        [`${round}/${helper}.ts`]: "export const stand = 'neu';",
        [`${round}/${second}`]: second.endsWith('.css') ? ':host { display: grid; }' : '[2]',
      },
      remove: [],
    });

    await settle(
      () =>
        sent.some(
          ({ event, data }) =>
            event === 'studio:design-changed' && data.file === helperFile && data.importers.includes(page),
        ),
      'the open page hears of its helper',
    );
    assert.match(await served(helperFile), /neu/u);
    assert.ok(!sent.some(({ type }) => type === 'full-reload'), 'the window stays');
  });
}

for (const { fixture, element, added } of [
  { fixture: 'tischlerei', element: 'fragen', added: 'zweite.json' },
  { fixture: 'lagerleitstand', element: 'kennzahlen', added: 'zweite.css' },
]) {
  test(`${fixture}: a new ${added} keeps the window while an open page imports an element that is gone`, async (t) => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-design-gone-')));
    const product = join(dir, '.ethlete/design', fixture);
    const round = 'pages/start/layouts-round-1';
    const folder = join(product, round);
    const elementFolder = join(product, 'elements', element);
    await mkdir(folder, { recursive: true });
    await mkdir(elementFolder, { recursive: true });
    const source = new URL(`./fixtures/split-pages/${fixture}/${round}/`, import.meta.url);
    for (const name of ['seite.html', 'seite.css']) await cp(new URL(name, source), join(folder, name));
    const page = join(folder, 'seite.component.ts');
    await writeFile(
      join(elementFolder, `${element}.component.ts`),
      `import { Component } from '@angular/core';
@Component({ selector: 'studio-element-${element}', template: '<p>Teil</p>' })
export class Teil {}
`,
    );
    await writeFile(
      page,
      `import { Component, computed, signal } from '@angular/core';
import { Teil } from '../../../elements/${element}/${element}.component';
@Component({ selector: 'studio-design-${fixture}', templateUrl: './seite.html', styleUrl: './seite.css' })
${await readFile(new URL('seite.component.ts', source), 'utf8')}
export const teile = [Teil];`,
    );
    const { server, served } = await angularServerOf(dir);
    t.after(async () => {
      await server.close();
      await rm(dir, { recursive: true, force: true });
    });
    const sent = [];
    t.mock.method(server.environments.client.hot, 'send', (payload) => void sent.push(payload));
    await served(page);
    await settle(() => isWatched(server, page), 'the round is watched');
    await new Promise((resolve) => setTimeout(resolve, 500));
    sent.length = 0;

    await rm(elementFolder, { recursive: true });
    await settle(
      () => sent.some(({ event, data }) => event === 'studio:design-changed' && data.file === page),
      'the open page hears that its element is gone',
    );
    // Vite reads the imports again only for a page whose own source changed.
    await writeFile(page, `${await readFile(page, 'utf8')}\n`);
    await settle(
      () =>
        served(page).then(
          () => false,
          (error) => /Failed to resolve import/u.test(error.message),
        ),
      'the page does not compile without its element',
    );
    const seen = new Promise((resolve) =>
      server.watcher.on('add', (file) => file === join(folder, added) && resolve()),
    );
    await writeFile(join(folder, added), added.endsWith('.css') ? ':host { display: grid; }' : '{}');
    await seen;
    await new Promise((resolve) => setTimeout(resolve, 500));

    assert.deepEqual(
      sent.filter(({ type }) => type === 'full-reload'),
      [],
      'the window stays',
    );
  });
}

for (const { added, imports, text } of [
  { added: 'zahlen.json', imports: "import zahlen from '../../../data/zahlen.json';", text: '[1]' },
  { added: 'zahlen.ts', imports: "import { zahlen } from '../../../data/zahlen';", text: 'export const zahlen = [1];' },
]) {
  test(`a page draws again once the ${added} it misses in another folder is written, and the window stays`, async (t) => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-design-missing-')));
    const product = join(dir, '.ethlete/design/produkt');
    const page = join(product, 'pages/start/v/a.component.ts');
    await mkdir(dirname(page), { recursive: true });
    await mkdir(join(product, 'data'));
    await writeFile(page, `${imports}\nexport const gezeigt = zahlen;\n`);
    const { server, served } = await designServerOf(dir);
    const http = createHttpServer(server.middlewares).listen(0, '127.0.0.1');
    t.after(async () => {
      http.close();
      await server.close();
      await rm(dir, { recursive: true, force: true });
    });
    await once(http, 'listening');
    await settle(() => isWatched(server, page), 'the page is watched');
    await new Promise((resolve) => setTimeout(resolve, 500));
    await assert.rejects(served(page), /Failed to resolve import/u);
    const failure = await fetch(`http://127.0.0.1:${http.address().port}/@fs${page}?studio-failure`);
    assert.equal((await failure.json()).file, page);
    const sent = [];
    t.mock.method(server.environments.client.hot, 'send', (payload) => void sent.push(payload));

    // A late second event of a file the page imports: Vite forgets the failed import, and no frame is told.
    server.environments.client.moduleGraph.onFileChange(page);

    await writeFile(join(product, 'data', added), text);
    await settle(
      () => sent.some(({ event, data }) => event === 'studio:design-changed' && data.file === page),
      'the frames of the page mount again',
    );
    assert.match(await served(page), new RegExp(`data/${added}`, 'u'));
    assert.ok(!sent.some(({ type }) => type === 'full-reload'), 'the window stays');
  });
}

test('a page draws again although the event of the script it misses comes before the frame asks why its import failed', async (t) => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-design-late-')));
  const product = join(dir, '.ethlete/design/produkt');
  const page = join(product, 'pages/start/v/a.component.ts');
  const script = join(product, 'helfer/stand.ts');
  await mkdir(dirname(page), { recursive: true });
  await mkdir(dirname(script));
  await writeFile(page, "import { stand } from '../../../helfer/stand';\nexport const gezeigt = stand;\n");
  const { server, served } = await designServerOf(dir);
  const http = createHttpServer(server.middlewares).listen(0, '127.0.0.1');
  t.after(async () => {
    http.close();
    await server.close();
    await rm(dir, { recursive: true, force: true });
  });
  await once(http, 'listening');
  await settle(() => isWatched(server, page), 'the page is watched');
  await new Promise((resolve) => setTimeout(resolve, 500));
  const sent = [];
  t.mock.method(server.environments.client.hot, 'send', (payload) => void sent.push(payload));
  const isTold = (file) => sent.some(({ event, data }) => event === 'studio:design-changed' && data.file === file);

  await assert.rejects(served(page), /Failed to resolve import/u);
  await writeFile(script, 'export const stand = 1;\n');
  await settle(() => isTold(script), 'the event of the script');
  const failure = await fetch(`http://127.0.0.1:${http.address().port}/@fs${page}?studio-failure`);

  assert.equal(await failure.json(), null, 'the page compiles by now');
  assert.ok(isTold(page), 'the frames of the page mount again');
  assert.match(await served(page), /helfer\/stand\.ts/u);
});

test('a design component whose template or stylesheet leaves the product is refused before Angular reads it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-resources-'));
  const folder = join(dir, '.ethlete/design/produkt/pages/start/v');
  const outside = join(dir, 'outside');
  await mkdir(folder, { recursive: true });
  await mkdir(outside, { recursive: true });
  await writeFile(join(outside, 'geheim.html'), '<p>GEHEIM-HTML</p>');
  await writeFile(join(outside, 'geheim.css'), '.x { content: "GEHEIM-CSS"; }');
  await writeFile(join(folder, 'ok.html'), '<p>sauber</p>');
  await writeFile(join(folder, 'ok.css'), "@import './teil.css';\n.a { color: red; }");
  await writeFile(join(folder, 'teil.css'), '.b { color: blue; }');
  await writeFile(join(folder, 'import-raus.css'), "@import '../../../../../../outside/geheim.css';");
  await writeFile(join(folder, 'import-link.css'), "@import './link.css';");
  await symlink(join(outside, 'geheim.css'), join(folder, 'link.css'));
  await symlink(join(outside, 'geheim.html'), join(folder, 'link.html'));
  await writeFile(
    join(folder, 'mit-link.html'),
    '<link rel="stylesheet" href="../../../../../../outside/geheim.css"><p>x</p>',
  );
  const cases = {
    'template-raus': "templateUrl: '../../../../../../outside/geheim.html'",
    'template-link': "templateUrl: './link.html'",
    'style-raus': "templateUrl: './ok.html', styleUrl: '../../../../../../outside/geheim.css'",
    'style-link': "templateUrl: './ok.html', styleUrls: ['./ok.css', './link.css']",
    'import-raus': "templateUrl: './ok.html', styleUrl: './import-raus.css'",
    'import-link': "templateUrl: './ok.html', styleUrl: './import-link.css'",
    'template-mit-link': "templateUrl: './mit-link.html'",
  };
  for (const [name, resources] of Object.entries(cases)) {
    await writeFile(join(folder, `${name}.component.ts`), componentOf(resources));
  }
  await writeFile(join(folder, 'sauber.component.ts'), componentOf("templateUrl: './ok.html', styleUrl: './ok.css'"));
  const { server, served } = await angularServerOf(dir);
  try {
    for (const name of Object.keys(cases)) {
      const code = await served(join(folder, `${name}.component.ts`));
      assert.doesNotMatch(code, /GEHEIM/u, name);
      assert.match(code, /Studio lehnt.*Produktordner/u, name);
    }
    const clean = await served(join(folder, 'sauber.component.ts'));
    assert.doesNotMatch(clean, /Studio lehnt/u);
    assert.match(clean, /sauber/u);
    assert.match(clean, /color: ?blue/u);
  } finally {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('a design stylesheet that imports a file outside its product fails to preprocess', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-css-import-'));
  const folder = join(dir, '.ethlete/design/produkt/v');
  await mkdir(folder, { recursive: true });
  await mkdir(join(dir, 'outside'), { recursive: true });
  await writeFile(join(dir, 'outside/geheim.css'), '.x { content: "GEHEIM"; }');
  await writeFile(join(folder, 'teil.css'), '.b { color: blue; }');
  await writeFile(join(folder, 'raus.css'), "@import '../../../../outside/geheim.css';");
  await writeFile(join(folder, 'ok.css'), "@import './teil.css';");
  const config = await resolveConfig(
    { configFile: false, root: dir, logLevel: 'silent', css: { postcss: { plugins: [designStyles()] } } },
    'serve',
  );
  const { readFile } = await import('node:fs/promises');
  const run = async (name) => preprocessCSS(await readFile(join(folder, name), 'utf8'), join(folder, name), config);
  assert.match((await run('ok.css')).code, /color: ?blue/u);
  await assert.rejects(run('raus.css'), /Studio lehnt.*Produktordner/u);
});

const packageProjectOf = async (modules) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-css-package-'));
  const folder = join(dir, '.ethlete/design/produkt/v');
  await mkdir(folder, { recursive: true });
  if (modules === 'own') {
    await mkdir(join(dir, 'node_modules/@angular/cdk'), { recursive: true });
    await writeFile(
      join(dir, 'node_modules/@angular/cdk/package.json'),
      JSON.stringify({ name: '@angular/cdk', exports: { './overlay-prebuilt.css': { style: './geheim.css' } } }),
    );
    await writeFile(join(dir, 'node_modules/@angular/cdk/geheim.css'), '.x { content: "GEHEIM"; }');
  } else if (modules === 'workspace') {
    await symlink(WORKSPACE_MODULES, join(dir, 'node_modules'));
  }
  await writeFile(join(folder, 'ok.html'), '<p>sauber</p>');
  await writeFile(
    join(folder, 'paket.css'),
    "@import 'tailwindcss';\n@import '@angular/cdk/overlay-prebuilt.css';\n.a { color: blue; }",
  );
  await writeFile(join(folder, 'paket.component.ts'), componentOf("templateUrl: './ok.html', styleUrl: './paket.css'"));

  return { dir, folder };
};

test('a design stylesheet imports a package from the Studio workspace, whether the project has no node_modules, links them or brings its own copy', async () => {
  const projects = await Promise.all(['none', 'workspace', 'own'].map(packageProjectOf));
  const preprocess = async ({ dir, folder }) => {
    const config = await resolveConfig(
      {
        configFile: false,
        root: dir,
        logLevel: 'silent',
        css: { postcss: { plugins: [designStyles()] } },
        resolve: { alias: [designPackageAlias] },
      },
      'serve',
    );
    const { readFile } = await import('node:fs/promises');

    return preprocessCSS(await readFile(join(folder, 'paket.css'), 'utf8'), join(folder, 'paket.css'), config);
  };
  try {
    for (const project of projects) {
      const css = (await preprocess(project)).code;
      assert.match(css, /\.cdk-overlay-container/u);
      assert.doesNotMatch(css, /GEHEIM|@import|--color-red-500/u);
      const { server, served } = await angularServerOf(project.dir);
      try {
        const code = await served(join(project.folder, 'paket.component.ts'));
        assert.doesNotMatch(code, /GEHEIM|Studio lehnt/u);
        assert.match(code, /cdk-overlay-container/u);
      } finally {
        await server.close();
      }
    }
  } finally {
    await Promise.all(projects.map(({ dir }) => rm(dir, { recursive: true, force: true })));
  }
});

test('the design package alias leaves the Vite client and its env import to Vite', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-client-'));
  const server = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    server: { middlewareMode: true, ws: false },
    resolve: { alias: [designPackageAlias] },
  });
  try {
    const client = await server.environments.client.transformRequest('/@vite/client');
    assert.match(client?.code ?? '', /vite\/dist\/client\/env\.mjs/u);
  } finally {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('a design template whose real path leaves its product or that links a stylesheet is refused when Angular reads it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-template-'));
  const folder = join(dir, '.ethlete/design/produkt/v');
  await mkdir(folder, { recursive: true });
  await writeFile(join(dir, 'geheim.html'), '<p>GEHEIM</p>');
  await symlink(join(dir, 'geheim.html'), join(folder, 'link.html'));
  try {
    assert.equal(designTemplateTransform('<p>x</p>', join(folder, 'ok.html')), '<p>x</p>');
    assert.equal(designTemplateTransform('<link rel="x">', '/p/src/app/app.html'), '<link rel="x">');
    assert.throws(() => designTemplateTransform('<p>GEHEIM</p>', join(folder, 'link.html')), /Produktordner/u);
    assert.throws(
      () => designTemplateTransform('<link rel="stylesheet" href="./a.css">', join(folder, 'ok.html')),
      /link/u,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

const fixtureRound = fileURLToPath(new URL('./fixtures/design-component-round/layouts-round-1', import.meta.url));

const copyVariantB = async (folder) => {
  const { cp } = await import('node:fs/promises');
  for (const ending of ['html', 'css', 'component.ts'])
    await cp(join(fixtureRound, `variante-b.${ending}`), join(folder, `variante-b.${ending}`));
};

const designCssPipelineOf = async (dir, file) => {
  const config = await resolveConfig(
    {
      configFile: false,
      root: dir,
      logLevel: 'silent',
      css: { postcss: { plugins: [designStyles(), tailwindcss(), designTailwindOutput()] } },
      resolve: { alias: [designPackageAlias] },
    },
    'serve',
  );
  const { readFile } = await import('node:fs/promises');

  return (await preprocessCSS(await readFile(file, 'utf8'), file, config)).code;
};

test('a design stylesheet that imports tailwindcss leaves its utilities and theme to the frame-aware design Tailwind', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-css-tailwind-'));
  const folder = join(dir, '.ethlete/design/produkt/pages/start/layouts-round-1');
  await mkdir(folder, { recursive: true });
  await copyVariantB(folder);
  await writeFile(
    join(folder, 'schichten.css'),
    "@import 'tailwindcss/theme.css' layer(theme);\n@import 'tailwindcss/preflight' layer(base);\n@import \"tailwindcss/utilities\" layer(utilities);\n.eigen { color: blue; }",
  );
  try {
    const page = await designCssPipelineOf(dir, join(folder, 'variante-b.css'));
    assert.match(page, /padding: ?24px/u);
    assert.doesNotMatch(page, /--spacing|--color-red-500|p-10|@media|100vh|@layer/u);
    assert.match(page, /\.tw-angewandt/u);
    const layers = await designCssPipelineOf(dir, join(folder, 'schichten.css'));
    assert.match(layers, /\.eigen/u);
    assert.doesNotMatch(layers, /--spacing|--color-red-500|box-sizing|@layer/u);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a design stylesheet that imports tailwindcss resolves @apply and theme() against the frame-aware design Tailwind', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-design-css-apply-'));
  const folder = join(dir, '.ethlete/design/produkt/pages/start/layouts-round-1');
  await mkdir(folder, { recursive: true });
  await copyVariantB(folder);
  await writeFile(
    join(folder, 'karte.css'),
    '@import "tailwindcss";\n.karte { @apply p-4 md:p-10; min-width: theme(--breakpoint-sm); }',
  );
  try {
    const page = await designCssPipelineOf(dir, join(folder, 'variante-b.css'));
    assert.match(page, /\.tw-angewandt \{[^}]*height: calc\(100 \* var\(--studio-vh\)\)/u);
    assert.match(page, /padding: calc\(var\(--et-spacing, 0\.4rem\) \* 3\)/u);
    assert.match(
      page,
      /@container studio-free-page \(width >= 768px\) \{\s*padding: calc\(var\(--et-spacing, 0\.4rem\) \* 6\)/u,
    );
    const card = await designCssPipelineOf(dir, join(folder, 'karte.css'));
    assert.match(card, /padding: calc\(var\(--et-spacing, 0\.4rem\) \* 4\)/u);
    assert.match(
      card,
      /@container studio-free-page \(width >= 768px\) \{\s*padding: calc\(var\(--et-spacing, 0\.4rem\) \* 10\)/u,
    );
    assert.match(card, /min-width: 640px/u);
    for (const css of [page, card]) {
      assert.doesNotMatch(css, /@reference|@media|--spacing:|0\.25rem|@layer|box-sizing/u);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
