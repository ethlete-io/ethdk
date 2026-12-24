import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { angular } from '@oxc-angular/vite';
import { createServer } from 'vite';
import { designComponents, withoutDesignReloads } from '../design-components.vite.mts';

const tsconfig = fileURLToPath(new URL('../tsconfig.app.json', import.meta.url));

const angularCore = fileURLToPath(new URL('../../../node_modules/@angular/core', import.meta.url));

const studioOf = async (t, morePlugins = []) => {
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
    plugins: [...plugins, ...morePlugins],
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

  return { server, file, html, css, sent, invalidations, saved, ask, compile, loaded, firstLoad };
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

test('a template or stylesheet whose class was written before its event arrives never updates the old class', async (t) => {
  const { server, file, html, css, sent, saved, loaded } = await studioOf(t);
  const source = await readFile(file, 'utf8');
  await writeFile(html, '<p>{{ neu() }}</p>');
  await writeFile(file, source.replace('class A {}', `class A {\n  protected readonly neu = () => 'neu';\n}`));

  await saved(html);
  await saved(css);
  assert.deepEqual(sent, [], 'the class on screen has no member for this template');

  server.moduleGraph.onFileChange(file);
  await loaded();
  await writeFile(html, '<p>{{ neu() }}!</p>');
  await saved(html);
  assert.equal(sent.length, 1, 'the class compiled since then gets the next update');
});

test('a template whose class changed without an event gets that event, so no later edit waits for ever', async (t) => {
  const { server, file, html, sent, saved, loaded } = await studioOf(t);
  await writeFile(file, `${await readFile(file, 'utf8')}// changed while another project was open\n`);
  await writeFile(html, '<p>second</p>');
  const event = once(server.watcher, 'change', { signal: AbortSignal.timeout(5_000) });
  await saved(html);
  assert.deepEqual(await event, [file]);

  await new Promise((resolve) => setTimeout(resolve, 50));
  await loaded();
  await writeFile(html, '<p>third</p>');
  await saved(html);
  assert.equal(sent.length, 1, 'the class compiled since then gets the next update');
});

test('a template replaced together with its class while the file compiled is drawn by the next compile', async (t) => {
  const { server, file, html, saved, compile, loaded } = await studioOf(t, [designComponents()]);
  const source = await readFile(file, 'utf8');
  const start = join(file, '../../../../start');
  mkdirSync(start);
  await saved(html);
  server.moduleGraph.onFileChange(file);
  let isReplaced = false;
  compile.during = () => {
    if (isReplaced) return;
    isReplaced = true;
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
    writeFileSync(join(start, 'replacing.json'), JSON.stringify({ writer: process.pid }));
    server.watcher.emit('change', html);
    server.watcher.emit('change', file);
    writeFileSync(html, '<p>second</p>');
    writeFileSync(file, `${source}// replaced\n`);
    rmSync(join(start, 'replacing.json'));
    for (let waited = 0; waited < 400; waited += 20) t.mock.timers.tick(20);
    t.mock.timers.reset();
  };
  await loaded();
  assert.ok(isReplaced, 'the files were replaced during the compile');
  await new Promise((resolve) => setTimeout(resolve, 50));

  server.moduleGraph.onFileChange(file);
  const load = await loaded();
  const { code } = await server.transformRequest(`/@fs${file}`);
  assert.match(`${code}${await load()}`, /second/u);
});

test('a class file emptied and then filled by one write draws its frames once', async (t) => {
  const { server, file, html, loaded } = await studioOf(t, [designComponents()]);
  const drawn = [];
  const { hot } = server.environments.client;
  const send = hot.send.bind(hot);
  hot.send = (message, ...rest) => {
    if (message?.event === 'studio:design-changed') drawn.push(message.data.file);
    send(message, ...rest);
  };
  const settled = () => new Promise((resolve) => setTimeout(resolve, 250));
  const source = await readFile(file, 'utf8');
  writeFileSync(file, '');
  server.watcher.emit('change', file);
  writeFileSync(file, `${source}// second\n`);
  await new Promise((resolve) => setTimeout(resolve, 20));
  await loaded();
  await settled();
  assert.deepEqual(drawn, [file], 'the frames already compiled the whole file');

  writeFileSync(file, '');
  server.watcher.emit('change', file);
  await new Promise((resolve) => setTimeout(resolve, 20));
  await server.transformRequest(`/@fs${file}`).catch(() => null);
  writeFileSync(file, `${source}// third\n`);
  await settled();
  assert.equal(drawn.length, 3, 'frames that compiled the empty file draw the whole one');
  await loaded();

  const start = join(file, '../../../../start');
  mkdirSync(start);
  writeFileSync(join(start, 'replacing.json'), JSON.stringify({ writer: process.pid }));
  writeFileSync(html, '<p>second</p>');
  server.watcher.emit('change', html);
  server.watcher.emit('change', file);
  rmSync(join(start, 'replacing.json'));
  await settled();
  await settled();
  assert.equal(drawn.length, 4, 'a template replaced together with its unchanged class is drawn');
});

test('a class that loads after an edit saved while its file compiled draws that edit', async (t) => {
  const { server, file, html, saved, compile, loaded } = await studioOf(t);
  await saved(html);
  server.moduleGraph.onFileChange(file);
  let edited;
  compile.during = () => {
    compile.during = () => undefined;
    writeFileSync(html, '<p>second</p>');
    edited = saved(html);
  };
  await loaded();
  assert.ok(edited, 'the edit was saved during the compile');
  await edited;
  await new Promise((resolve) => setTimeout(resolve, 5));

  server.moduleGraph.onFileChange(file);
  const load = await loaded();
  const { code } = await server.transformRequest(`/@fs${file}`);
  assert.match(`${code}${await load()}`, /second/u);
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

const REPLACED_WITH_ITS_CLASS = [
  ['template', 'html', ['<p>second</p>', '<p>third</p>'], /second/u],
  ['stylesheet', 'css', ['p { color: rebeccapurple }', 'p { color: teal }'], /rebeccapurple/u],
];
for (const [kind, key, [earlier, later], needle] of REPLACED_WITH_ITS_CLASS) {
  test(`a ${kind} that goes back to its earlier text after a newer class drew another one is drawn, once`, async (t) => {
    const studio = await studioOf(t);
    const { server, file, sent, saved, ask, loaded } = studio;
    const path = studio[key];
    const pause = () => new Promise((resolve) => setTimeout(resolve, 5));
    await writeFile(path, earlier);
    await saved(path);
    assert.match(await ask(sent.at(-1).timestamp), needle);

    await pause();
    await writeFile(path, later);
    await writeFile(file, `${await readFile(file, 'utf8')}// later\n`);
    await saved(path);
    server.moduleGraph.onFileChange(file);
    const load = await loaded();
    assert.equal(await load(), '', 'the newer class drew the later text itself');

    await pause();
    await writeFile(path, earlier);
    await saved(path);
    assert.match(await ask(sent.at(-1).timestamp), needle, 'the first window goes back');
    assert.match(await ask(sent.at(-1).timestamp), needle, 'the second window goes back too');

    await pause();
    await saved(path);
    assert.equal(await ask(sent.at(-1).timestamp), '', 'a second event for the same text draws nothing');
  });
}

test('a template that goes back to its earlier text after a window opened on another one is drawn', async (t) => {
  const { server, file, html, sent, saved, ask, loaded } = await studioOf(t);
  const pause = () => new Promise((resolve) => setTimeout(resolve, 5));
  await writeFile(html, '<p>second</p>');
  await saved(html);
  assert.match(await ask(sent.at(-1).timestamp), /second/u);

  await pause();
  await writeFile(html, '<p>third</p>');
  await saved(html);
  await pause();
  server.moduleGraph.onFileChange(file);
  const load = await loaded();
  assert.equal(await load(), '', 'the window that opens draws the third text itself');

  await pause();
  await writeFile(html, '<p>second</p>');
  await saved(html);
  assert.match(await ask(sent.at(-1).timestamp), /second/u);
});

test('a second event for the same content draws no window again after its class alone changed', async (t) => {
  const { server, file, html, sent, saved, ask, loaded } = await studioOf(t);
  await writeFile(html, '<p>second</p>');
  await saved(html);
  assert.match(await ask(sent.at(-1).timestamp), /second/u);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await writeFile(file, `${await readFile(file, 'utf8')}// later\n`);
  server.moduleGraph.onFileChange(file);
  await loaded();
  await new Promise((resolve) => setTimeout(resolve, 5));
  await saved(html);
  assert.equal(await ask(sent.at(-1).timestamp), '');
});

test('a class that goes back to its earlier text creates its frames again', async (t) => {
  const { server, file, loaded } = await studioOf(t, [designComponents()]);
  const drawn = [];
  const { hot } = server.environments.client;
  const send = hot.send.bind(hot);
  hot.send = (message, ...rest) => {
    if (message?.event === 'studio:design-changed') drawn.push(message.data.file);
    send(message, ...rest);
  };
  const source = await readFile(file, 'utf8');
  for (const text of [`${source}// later\n`, source, `${source}// later\n`, source]) {
    drawn.length = 0;
    writeFileSync(file, text);
    server.watcher.emit('change', file);
    await new Promise((resolve) => setTimeout(resolve, 250));
    await loaded();
    assert.deepEqual(drawn, [file]);
  }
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

test('more than eight values in one text or attribute reach Angular as one list, at the first load and in an update', async (t) => {
  const { server, file, html, sent, saved, ask } = await studioOf(t);
  const values = [...'abcdefghi'];
  const template = (separator) => {
    const joined = values.map((name) => `{{ ${name} }}`).join(separator);

    return `<p title="${joined}">${joined}</p>`;
  };
  const drawnBy = (code) => {
    const [source] = /function A_Template\(rf,\s*ctx\) \{[^]*?\n\s*\}(?=,)/u.exec(code);
    const drawn = [];
    const joined = (list) => (Array.isArray(list) ? list.join('') : `no list: ${list}`);
    const i0 = {
      ɵɵadvance: () => undefined,
      ɵɵdomProperty: (_name, value) => drawn.push(value),
      ɵɵinterpolateV: joined,
      ɵɵtextInterpolateV: (list) => drawn.push(joined(list)),
    };
    new Function('i0', `return ${source}`)(i0)(2, Object.fromEntries(values.map((name) => [name, name])));

    return drawn;
  };

  await writeFile(html, template('-'));
  await saved(html);
  assert.deepEqual(drawnBy(await ask(sent.at(-1).timestamp)), Array(2).fill(values.join('-')), 'an update');

  await writeFile(html, template('+'));
  await saved(html);
  server.moduleGraph.onFileChange(file);
  const { code } = await server.transformRequest(`/@fs${file}`);
  assert.deepEqual(drawnBy(code), Array(2).fill(values.join('+')), 'a first load');
});
