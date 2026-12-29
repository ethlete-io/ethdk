import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { angular } from '@oxc-angular/vite';
import { createServer } from 'vite';
import { designComponents, withoutDesignReloads } from '../design-components.vite.mts';

const tsconfig = fileURLToPath(new URL('../tsconfig.app.json', import.meta.url));

const angularCore = fileURLToPath(new URL('../../../node_modules/@angular/core', import.meta.url));

const until = async (check, what) => {
  const end = Date.now() + 30_000;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
};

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

  const { moduleGraph } = server.environments.client;
  const isStale = () => [...moduleGraph.getModulesByFile(file)].every(({ transformResult }) => !transformResult);
  const stale = () => until(isStale, 'the event reaches the compiled class');

  const firstLoad = await loaded();

  return { server, file, html, css, sent, invalidations, saved, ask, compile, loaded, stale, firstLoad };
};

/** An empty answer, or one that only notes the version of the files that the window draws already. */
const DRAWS_NOTHING = /^(?:\n\(\(drawn, file\) => [^\n]*)?$/u;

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
  const { server, file, html, sent, saved, loaded, stale } = await studioOf(t);
  await writeFile(file, `${await readFile(file, 'utf8')}// changed while another project was open\n`);
  await writeFile(html, '<p>second</p>');
  const event = once(server.watcher, 'change', { signal: AbortSignal.timeout(30_000) });
  await saved(html);
  assert.deepEqual(await event, [file]);
  await stale();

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

const SETTLED_MS = 250;
const pauseOf = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const drawnStudioOf = async (t, morePlugins = []) => {
  const studio = await studioOf(t, [...morePlugins, designComponents()]);
  const { server, file } = studio;
  const drawn = [];
  const { hot } = server.environments.client;
  const send = hot.send.bind(hot);
  hot.send = (message, ...rest) => {
    if (message?.event === 'studio:design-changed') drawn.push(message.data.file);
    send(message, ...rest);
  };

  return {
    ...studio,
    drawn,
    source: await readFile(file, 'utf8'),
    changed: () => server.watcher.emit('change', file),
    mount: () => server.transformRequest(`/@fs${file}`).catch(() => null),
    told: (count) => until(() => drawn.length >= count, `the frames are told ${count} times`),
  };
};

const RUNS_IN_WINDOW = {
  'before the update, whose text it then draws': { order: ['class', 'update'], remounts: 0 },
  'after the update, which only the class before it got': { order: ['update', 'class'], remounts: 1 },
};
for (const [when, { order, remounts }] of Object.entries(RUNS_IN_WINDOW)) {
  test(`a failed frame of a class compiled before an update and run ${when}, mounts again ${remounts} times`, async (t) => {
    const listeners = new Map();
    const listening = {
      name: 'test-listening',
      configureServer: ({ environments }) => {
        const { hot } = environments.client;
        const on = hot.on.bind(hot);
        hot.on = (event, listener) => {
          listeners.set(event, listener);
          on(event, listener);
        };
      },
    };
    const { server, file, html, sent, drawn, ask } = await drawnStudioOf(t, [listening]);
    t.after(() => delete globalThis.studioDrawnVersions);
    const mountedAt = Date.now();
    const compiled = await server.transformRequest(`/@fs${file}`);
    await pauseOf(5);
    await writeFile(html, '<p>second</p>');
    server.watcher.emit('change', html);
    await until(() => sent.length > 0, 'the update of the template');
    const update = await ask(sent.at(-1).timestamp);
    assert.match(update, /second/u);
    await pauseOf(SETTLED_MS);

    const codes = { class: compiled.code, update };
    for (const name of order) {
      const [note] = /\(\(drawn, file\) =>[^]*?studioDrawnVersions[^]*?\);/u.exec(codes[name]);
      new Function(note)();
    }
    drawn.length = 0;
    const version = globalThis.studioDrawnVersions[file];
    listeners.get('studio:design-failed')({ file, drawn: [{ folder: dirname(file), version }], mountedAt });
    assert.deepEqual(drawn, Array(remounts).fill(file));
  });
}

const ONE_WRITE = {
  'compile between the two events': async ({ changed, mount, told, empty, fill }) => {
    empty();
    changed();
    fill();
    await told(1);
    await mount();
  },
  'compile only after the second event': async ({ changed, mount, told, empty, fill }) => {
    empty();
    changed();
    fill();
    await told(1);
    await pauseOf(SETTLED_MS);
    await mount();
  },
  'get the first event only after an earlier request': async ({ changed, mount, told, empty, fill, hold }) => {
    empty();
    const release = hold();
    changed();
    fill();
    await pauseOf(20);
    await mount();
    release();
    await told(1);
  },
  'compile the whole file before a third event': async ({ changed, mount, told, empty, fill }) => {
    empty();
    changed();
    fill();
    await told(1);
    await mount();
    await pauseOf(SETTLED_MS);
    changed();
  },
};
for (const [order, write] of Object.entries(ONE_WRITE)) {
  test(`a class file emptied and then filled by one write draws its frames once when they ${order}`, async (t) => {
    let held = Promise.resolve();
    const slow = { name: 'slow', hotUpdate: () => held };
    const studio = await drawnStudioOf(t, [slow]);
    const { file, source, drawn, mount } = studio;
    const hold = () => {
      let release;
      held = new Promise((resolve) => (release = resolve));

      return release;
    };
    for (const round of [1, 2]) {
      drawn.length = 0;
      const text = `${source}// round ${round}\n`;
      await write({
        ...studio,
        hold,
        empty: () => writeFileSync(file, ''),
        fill: () => writeFileSync(file, text),
      });
      await pauseOf(SETTLED_MS);
      assert.deepEqual(drawn, [file], `round ${round}`);
      await mount();
    }
  });
}

test('frames that compiled the emptied class file draw the whole one', async (t) => {
  const { file, source, drawn, changed, mount, told } = await drawnStudioOf(t);
  writeFileSync(file, '');
  changed();
  await pauseOf(SETTLED_MS);
  assert.deepEqual(drawn, [], 'no frame is told of an emptied file');
  await mount();
  writeFileSync(file, `${source}// second\n`);
  changed();
  await told(1);
  await pauseOf(SETTLED_MS);
  assert.deepEqual(drawn, [file]);
});

test('frames whose compile read the emptied class file before the event of its filling draw the whole one', async (t) => {
  let read = async () => undefined;
  const reader = {
    name: 'reader',
    enforce: 'pre',
    transform: (_code, id) => (id.endsWith('.ts') ? read() : undefined),
  };
  const { file, source, drawn, changed, mount, told } = await drawnStudioOf(t, [reader]);
  writeFileSync(file, '');
  changed();
  await pauseOf(SETTLED_MS);
  assert.deepEqual(drawn, [], 'no frame is told of an emptied file');
  read = async () => {
    read = async () => undefined;
    writeFileSync(file, `${source}// second\n`);
    changed();
    await pauseOf(SETTLED_MS);
  };
  await mount();
  await told(1);
  await pauseOf(SETTLED_MS);
  assert.deepEqual(drawn, [file]);
});

test('a class file without the head Studio writes tells no frame until that head stands', async (t) => {
  const { file, source, drawn, changed, mount, told } = await drawnStudioOf(t);
  for (const plain of ['export class A { neu = 1; }', 'const wert = 2;\n\nexport class Anders {\n  neu = wert;\n}\n']) {
    drawn.length = 0;
    writeFileSync(file, plain);
    changed();
    await pauseOf(SETTLED_MS);
    assert.deepEqual(drawn, [], plain);
    writeFileSync(file, `${source}// ${plain.length}\n`);
    changed();
    await told(1);
    await pauseOf(SETTLED_MS);
    assert.deepEqual(drawn, [file], plain);
    await mount();
  }
  writeFileSync(file, 'export const nichts = 1;');
  changed();
  await told(2);
  await pauseOf(SETTLED_MS);
  assert.deepEqual(drawn, [file, file], 'a file without a class is told at once');
});

test('a class in a file of its own beside the component, which never gets a head, tells the frames of each change', async (t) => {
  const { server, file, source, drawn, mount, told } = await drawnStudioOf(t);
  const helper = join(file, '../store.ts');
  const url = `/@fs${helper}`;
  writeFileSync(helper, 'export class Store { wert = 1; }\n');
  writeFileSync(file, `import { Store } from './store';\n${source}export const store = new Store();\n`);
  await mount();
  await server.transformRequest(url);
  for (const wert of [2, 3]) {
    drawn.length = 0;
    writeFileSync(helper, `export class Store { wert = ${wert}; }\n`);
    server.watcher.emit('change', helper);
    await told(1);
    await pauseOf(SETTLED_MS);
    assert.deepEqual(drawn, [helper]);
    assert.match((await server.transformRequest(url)).code, new RegExp(`wert = ${wert}`, 'u'));
  }
});

test('a component file left empty is an error for a frame that opens it, and its next whole text is drawn', async (t) => {
  const { file, source, drawn, changed, mount, told, stale } = await drawnStudioOf(t);
  await mount();
  writeFileSync(file, '');
  changed();
  await stale();
  await pauseOf(SETTLED_MS);
  assert.deepEqual(drawn, [], 'the frames keep the last whole page');
  assert.doesNotMatch((await mount())?.code ?? '', /ɵcmp/u, 'a frame that opens now finds no component');
  writeFileSync(file, source);
  changed();
  await told(1);
  await pauseOf(SETTLED_MS);
  assert.deepEqual(drawn, [file], 'the same text as before the emptying is news for the frame that opened');
});

test('a class file that did not compile and is repaired by one write draws its frames once', async (t) => {
  const { server, file, source, drawn, changed, mount, told } = await drawnStudioOf(t);
  writeFileSync(file, `${source}}`);
  changed();
  await told(1);
  const { port } = server.httpServer.address();
  const failure = await fetch(`http://127.0.0.1:${port}/@fs${file}?studio-failure`).then((answer) => answer.json());
  assert.equal(failure?.file, file);
  await pauseOf(SETTLED_MS);
  drawn.length = 0;
  writeFileSync(file, '');
  changed();
  writeFileSync(file, `${source}// repaired\n`);
  await told(1);
  await mount();
  await pauseOf(SETTLED_MS);
  assert.deepEqual(drawn, [file]);
});

test('every edit of a design helper that Angular does not compile is drawn', async (t) => {
  const { server, file, drawn, told } = await drawnStudioOf(t);
  const helper = join(file, '../helper.js');
  for (const value of [1, 2, 3]) {
    writeFileSync(helper, `export const value = ${value};\n`);
    server.watcher.emit('change', helper);
    await told(value);
    await server.transformRequest(`/@fs${helper}`);
  }
  await pauseOf(SETTLED_MS);
  assert.deepEqual(drawn, [helper, helper, helper]);
});

test('a template replaced together with its unchanged class is drawn', async (t) => {
  const { server, file, source, html, drawn, changed, mount, told } = await drawnStudioOf(t);
  writeFileSync(file, `${source}// edited\n`);
  changed();
  await told(1);
  await mount();
  const start = join(file, '../../../../start');
  mkdirSync(start);
  writeFileSync(join(start, 'replacing.json'), JSON.stringify({ writer: process.pid }));
  writeFileSync(html, '<p>second</p>');
  server.watcher.emit('change', html);
  changed();
  rmSync(join(start, 'replacing.json'));
  await told(2);
  await pauseOf(SETTLED_MS);
  assert.equal(drawn.length, 2);
});

test('a class written after its template was announced draws the new template itself, never the old class', async (t) => {
  for (const isWrittenDuringCompile of [false, true]) {
    const { server, file, html, sent, saved, ask, compile, loaded } = await studioOf(t);
    const source = await readFile(file, 'utf8');
    const writeClass = () => writeFileSync(file, source.replace('class A {}', `class A {\n  neu = 'neu';\n}`));
    await writeFile(html, '<p>{{ neu }}</p>');
    await saved(html);
    if (isWrittenDuringCompile) compile.during = writeClass;
    else writeClass();
    assert.equal(await ask(sent.at(-1).timestamp), '', `written during the compile: ${isWrittenDuringCompile}`);
    compile.during = () => undefined;
    assert.equal(await ask(sent.at(-1).timestamp), '', 'a second window with the old class');

    await pauseOf(5);
    server.moduleGraph.onFileChange(file);
    await loaded();
    await pauseOf(5);
    await saved(html);
    assert.match(await ask(sent.at(-1).timestamp), DRAWS_NOTHING, 'a second event for the template the new class drew');
    await writeFile(html, '<p>later {{ neu }}</p>');
    await saved(html);
    assert.match(await ask(sent.at(-1).timestamp), /later/u);
  }
});

const REWRITTEN_CLASS = {
  'taken while the class file is empty': async ({ file, html, source, sent, changed, templateChanged, taken }) => {
    writeFileSync(file, '');
    templateChanged();
    await taken(html);
    assert.deepEqual(sent, [], 'no update for the class that is gone');
    writeFileSync(file, source);
    changed();
  },
  'taken before the class file is emptied': async ({
    file,
    html,
    source,
    sent,
    ask,
    changed,
    templateChanged,
    taken,
  }) => {
    templateChanged();
    await taken(html);
    writeFileSync(file, '');
    assert.equal(await ask(sent.at(-1).timestamp), '');
    writeFileSync(file, source);
    changed();
  },
  'taken only after the class file is whole again': async ({ file, source, changed, templateChanged }) => {
    writeFileSync(file, '');
    writeFileSync(file, source);
    templateChanged();
    changed();
  },
};
for (const [order, rewrite] of Object.entries(REWRITTEN_CLASS)) {
  test(`a template edited while its class file is rewritten with the same text is drawn when its event is ${order}`, async (t) => {
    const events = [];
    const taking = { name: 'taking', hotUpdate: ({ file }) => void events.push(file) };
    const studio = await drawnStudioOf(t, [taking]);
    const { server, file, html, drawn, sent, ask, changed, mount, told } = studio;
    const source = `${studio.source}// edited\n`;
    const taken = async (path) => {
      while (!events.includes(path)) await pauseOf(1);
    };
    writeFileSync(file, source);
    changed();
    await told(1);
    await mount();
    await pauseOf(SETTLED_MS);
    drawn.length = 0;
    events.length = 0;
    writeFileSync(html, '<p>second</p>');
    await rewrite({ ...studio, source, taken, templateChanged: () => server.watcher.emit('change', html) });
    await taken(html);
    await taken(file);
    await pauseOf(SETTLED_MS);
    if (order === 'taken only after the class file is whole again') {
      assert.deepEqual(drawn, [], 'the update in place is enough');
      assert.match(await ask(sent.at(-1).timestamp), /second/u);
    } else {
      assert.deepEqual(drawn, [file]);
    }
  });
}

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
  assert.match(await ask(sent.at(-1).timestamp), DRAWS_NOTHING);
});

test('a class that goes back to its earlier text creates its frames again', async (t) => {
  const { file, source, drawn, changed, told, loaded } = await drawnStudioOf(t);
  for (const text of [`${source}// later\n`, source, `${source}// later\n`, source]) {
    drawn.length = 0;
    writeFileSync(file, text);
    changed();
    await told(1);
    await loaded();
    await pauseOf(SETTLED_MS);
    assert.deepEqual(drawn, [file]);
  }
});

/** A window that ran the class as it is compiled now: `asks` runs the loader of that class and returns what it draws. */
const windowOf = async ({ server, file, ask }) => {
  const { code } = await server.transformRequest(`/@fs${file}`);
  const [, loader] = /(function A_HmrLoad\(t\) \{[^]*?\n\t\})/u.exec(code);
  const drawn = [];
  const answerTo = async (stamp) => {
    const text = await ask(stamp);

    return import(`data:text/javascript,${encodeURIComponent(text)}`);
  };
  const runnable = loader
    .replace(/import\([^]*?'import'\)\s*\)/u, 'answerTo(t)')
    .replace('answerTo(t)', 'return answerTo(t)')
    .replaceAll('import.meta', '{}');
  const i0 = { ɵɵreplaceMetadata: (_class, update) => drawn.push(String(update)) };
  const load = new Function('answerTo', 'i0', 'A', 'id', `${runnable}; return A_HmrLoad;`)(answerTo, i0, class {}, '');

  return {
    asks: async (...stamps) => {
      drawn.length = 0;
      for (const stamp of stamps) await load(stamp);

      return [...drawn];
    },
  };
};

const inOneWrite = async ({ sent, saved, ...files }, order) => {
  await writeFile(files.html, '<p>second</p>');
  await writeFile(files.css, 'p { color: rebeccapurple }');
  for (const kind of order) {
    await saved(files[kind]);
    await pauseOf(5);
  }

  return sent.slice(-2).map(({ timestamp }) => timestamp);
};

for (const order of [
  ['html', 'css'],
  ['css', 'html'],
])
  test(`one write of ${order.join(' and ')} is drawn once in each window, in whatever order its requests arrive`, async (t) => {
    const studio = await studioOf(t, [designComponents()]);
    const windows = [await windowOf(studio), await windowOf(studio)];
    const [first, second] = await inOneWrite(studio, order);
    for (const [at, stamps] of [
      [first, second],
      [second, first],
    ].entries()) {
      const drawn = await windows[at].asks(...stamps);
      assert.equal(drawn.length, 1);
      assert.match(drawn[0], /second[^]*rebeccapurple/u);
    }
  });

test('a window whose class was compiled between two events asks only for the second and gets it', async (t) => {
  const studio = await studioOf(t, [designComponents()]);
  const { html, css, sent, saved } = studio;
  const before = await windowOf(studio);
  await writeFile(html, '<p>second</p>');
  await saved(html);
  await pauseOf(5);
  const between = await windowOf(studio);
  await pauseOf(5);
  await writeFile(css, 'p { color: rebeccapurple }');
  await saved(css);
  const [first, second] = sent.slice(-2).map(({ timestamp }) => timestamp);
  assert.equal((await before.asks(first, second)).length, 1);
  const drawn = await between.asks(second);
  assert.equal(drawn.length, 1);
  assert.match(drawn[0], /rebeccapurple/u);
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

test('a changed script of a design folder never reloads the window, also one kept from before a pick', async (t) => {
  const { server, file, saved } = await studioOf(t);
  const reloads = [];
  const send = server.ws.send.bind(server.ws);
  server.ws.send = (message, ...rest) => {
    if (message?.type === 'full-reload') reloads.push(message.path);
    send(message, ...rest);
  };
  const product = join(file, '../../../..');
  const kept = [
    'pages/start/previous/page.component.ts',
    'pages/start/previous/elements/a/a.component.ts',
    'elements/a/previous/a.component.ts',
    'components/a/previous/a.component.ts',
    'components/a/previous/names.ts',
  ].map((path) => join(product, path));
  for (const path of [file, ...kept]) await saved(path);

  assert.deepEqual(reloads, []);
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
