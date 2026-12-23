import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { angular } from '@oxc-angular/vite';
import { createServer } from 'vite';
import { withoutDesignReloads } from '../design-components.vite.mts';

const tsconfig = fileURLToPath(new URL('../tsconfig.app.json', import.meta.url));

const angularCore = fileURLToPath(new URL('../../../node_modules/@angular/core', import.meta.url));

const studioOf = async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'studio-two-windows-')));
  const folder = join(root, '.ethlete/design/produkt/pages/start/layouts-round-1');
  await mkdir(folder, { recursive: true });
  const file = join(folder, 'a.component.ts');
  const html = join(folder, 'a.html');
  const css = join(folder, 'a.css');
  await writeFile(html, '<p>first</p>');
  await writeFile(css, 'p { color: red }');
  await writeFile(
    file,
    `import { Component } from '@angular/core';\n@Component({ selector: 'x-a', templateUrl: './a.html', styleUrl: './a.css' })\nexport class A {}\n`,
  );
  const compile = { during: () => undefined };
  const plugins = withoutDesignReloads([
    angular({
      tsconfig,
      workspaceRoot: root,
      templateTransform: (content) => {
        compile.during();

        return content;
      },
    }),
  ]);
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins,
    resolve: { alias: { '@angular/core': angularCore } },
    optimizeDeps: { noDiscovery: true },
    server: { port: 0, host: '127.0.0.1', watch: null },
  });
  t.after(async () => {
    await server.close();
    await rm(root, { recursive: true, force: true });
  });
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const sent = [];
  const invalidations = [];
  const send = server.ws.send.bind(server.ws);
  server.ws.send = (message, ...rest) => {
    if (message?.event === 'angular:invalidate') invalidations.push(message.data);
    if (message?.event === 'angular:component-update') sent.push(message.data);
    send(message, ...rest);
  };
  const loaded = async () => {
    const { code } = await server.transformRequest(`/@fs${file}`);
    const [, stamp] = /_HmrLoad\((Date\.now\(\).*?)\);/u.exec(code);

    return () => ask(new Function(`return ${stamp}`)());
  };
  const plugin = plugins.flat(5).find(({ handleHotUpdate, name }) => handleHotUpdate && name.includes('angular'));
  const saved = (path) =>
    plugin.handleHotUpdate({ file: path, modules: [], timestamp: Date.now(), server, read: async () => '' });
  const ask = async (stamp) =>
    (await fetch(`${origin}/@ng/component?c=${encodeURIComponent(`${file}@A`)}&t=${stamp}`)).text();

  const firstLoad = await loaded();

  return { file, html, css, sent, invalidations, saved, ask, compile, loaded, firstLoad };
};

test('two windows that ask one after the other both get every template and style update', async (t) => {
  const { html, css, sent, saved, ask, loaded, firstLoad } = await studioOf(t);
  assert.equal(await firstLoad(), '', 'a first load before any edit stays empty');

  for (const [path, content, needle] of [
    [html, '<p>second</p>', /second/u],
    [css, 'p { color: rebeccapurple }', /rebeccapurple/u],
  ]) {
    await writeFile(path, content);
    await saved(path);
    const { timestamp } = sent.at(-1);
    assert.match(await ask(timestamp), needle, 'the first window gets the update');
    assert.match(await ask(timestamp), needle, 'the second window gets it too');
    await new Promise((resolve) => setTimeout(resolve, 5));
    const lateLoad = await loaded();
    assert.equal(await lateLoad(), '', 'a first load after the update stays empty');
  }
});

test('a class compiled before an update that loads after it gets the update', async (t) => {
  const { html, sent, saved, ask, firstLoad } = await studioOf(t);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await writeFile(html, '<p>second</p>');
  await saved(html);
  assert.match(await ask(sent.at(-1).timestamp), /second/u, 'the class before it gets the update');
  assert.match(await firstLoad(), /second/u, 'the class still on its way gets it too');
});

test('a second event for the same content draws no window again', async (t) => {
  const { html, sent, saved, ask, firstLoad } = await studioOf(t);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await writeFile(html, '<p>second</p>');
  await saved(html);
  assert.match(await ask(sent.at(-1).timestamp), /second/u);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await saved(html);
  assert.equal(await ask(sent.at(-1).timestamp), '');
  assert.match(await firstLoad(), /second/u, 'a class compiled before the edit still gets it');
});

test('a window that asks for an edit only after a second event for the same content still gets it, once', async (t) => {
  const { html, css, sent, saved, ask } = await studioOf(t);
  await writeFile(html, '<p>first</p>');
  await writeFile(css, 'p { color: rebeccapurple }');
  await saved(html);
  const first = sent.at(-1).timestamp;
  assert.match(await ask(first), /rebeccapurple/u, 'the first window gets the edit');
  await new Promise((resolve) => setTimeout(resolve, 5));
  await saved(css);
  const second = sent.at(-1).timestamp;
  assert.equal(await ask(second), '', 'the first window has it already');
  assert.match(await ask(first), /rebeccapurple/u, 'the slower window gets the edit');
  assert.equal(await ask(second), '', 'and draws it once');
});

test('an edit saved while the one before it compiles reaches both windows', async (t) => {
  const { html, sent, saved, ask, compile } = await studioOf(t);
  await writeFile(html, '<p>second</p>');
  await saved(html);
  const { timestamp } = sent.at(-1);
  await new Promise((resolve) => setTimeout(resolve, 5));
  let later;
  compile.during = () => {
    compile.during = () => undefined;
    writeFileSync(html, '<p>third</p>');
    later = saved(html);
  };
  await ask(timestamp);
  await later;
  assert.notEqual(sent.at(-1).timestamp, timestamp);
  assert.match(await ask(sent.at(-1).timestamp), /third/u, 'the first window gets the later edit');
  assert.match(await ask(sent.at(-1).timestamp), /third/u, 'the second window gets it too');
});

test('a deleted or broken design component is never told to invalidate itself, which reloads its window', async (t) => {
  const { file, html, sent, invalidations, saved, ask } = await studioOf(t);
  await writeFile(html, '@if (');
  await saved(html);
  assert.equal(await ask(sent.at(-1).timestamp), '');
  await rm(file);
  await writeFile(html, '<p>second</p>');
  await saved(html);
  assert.equal(await ask(sent.at(-1).timestamp), '');
  assert.deepEqual(invalidations, []);
});
