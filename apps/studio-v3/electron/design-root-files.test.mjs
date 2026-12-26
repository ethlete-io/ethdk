import assert from 'node:assert/strict';
import { closeSync, mkdirSync, openSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { createServer } from 'vite';
import { designComponents } from '../design-components.vite.mts';

const until = async (isTrue) => {
  const end = performance.now() + 3000;
  while (!isTrue() && performance.now() < end) await pause(20);
};

const changeInOneStep = (file, text) => {
  const open = openSync(file, 'r+');
  writeSync(open, text);
  closeSync(open);
};

const openedIn = async (t, { onAdd = () => undefined, stands = [] } = {}) => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-root-files-')));
  const project = join(dir, 'project');
  const pages = join(project, '.ethlete', 'design', 'product-a', 'pages', 'start');
  await mkdir(join(dir, 'app'));
  await mkdir(project);
  for (const name of stands) {
    await mkdir(pages, { recursive: true });
    await writeFile(join(pages, name), '<p></p>');
  }
  const server = await createServer({
    root: join(dir, 'app'),
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, ws: false },
    plugins: [designComponents()],
  });
  t.after(async () => {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  });
  const add = server.watcher.add.bind(server.watcher);
  server.watcher.add = (path, ...rest) => {
    if (path === join(project, '.ethlete', 'design')) onAdd(pages);

    return add(path, ...rest);
  };
  const told = [];
  for (const event of ['add', 'change', 'unlink'])
    server.watcher.on(event, (file) => told.push(`${event} ${file.slice(pages.length + 1)}`));
  process.emit('message', { type: 'studio:design-root', root: project });

  const makeInOneStep = (file, text) => {
    writeFileSync(join(dir, 'made'), text);
    renameSync(join(dir, 'made'), file);
  };

  return { project, pages, told, server, watcher: server.watcher, makeInOneStep };
};

test('a file written after the design folder was seen and before its first read is reported', async (t) => {
  let isWritten = false;
  const { pages, told } = await openedIn(t, {
    onAdd: (folder) => {
      if (isWritten) return;
      isWritten = true;
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, 'late.html'), '<p></p>');
    },
  });
  await mkdir(pages, { recursive: true });
  await until(() => told.includes('add late.html'));
  assert.deepEqual(told, ['add late.html']);
});

test('files of a design folder deleted and made again while nobody looked are reported, also the later ones', async (t) => {
  const { project, pages, told, watcher, makeInOneStep } = await openedIn(t, { stands: ['old.html'] });
  await until(() => watcher.getWatched()[pages]?.includes('old.html'));
  rmSync(join(project, '.ethlete'), { recursive: true });
  mkdirSync(pages, { recursive: true });
  await until(() => told.includes('unlink old.html'));
  makeInOneStep(join(pages, 'later.html'), '<p></p>');
  await until(() => told.includes('add later.html'));
  assert.deepEqual(told, ['unlink old.html', 'add later.html']);
});

test('the files that stood when the project opened are not reported, their next change is', async (t) => {
  const { pages, told } = await openedIn(t, { stands: ['a.html', 'b.html'] });
  await pause(500);
  assert.deepEqual(told, []);
  await writeFile(join(pages, 'a.html'), '<b></b>');
  await until(() => told.length);
  assert.equal(told[0], 'change a.html');
});

test('a new file that Vite adds as a dependency of its css is still reported', async (t) => {
  const { pages, told, watcher } = await openedIn(t, { stands: ['a.html'] });
  await pause(500);
  mkdirSync(join(pages, 'new'));
  writeFileSync(join(pages, 'new', 'b.html'), '<p></p>');
  watcher.add(join(pages, 'new', 'b.html'));
  await until(() => told.length);
  assert.deepEqual(told, ['add new/b.html']);
});

const readingEnds = (watcher, folder, act) => {
  const handler = watcher._nodeFsHandler;
  const read = handler._handleRead.bind(handler);
  let isDone = false;
  handler._handleRead = async (path, ...rest) => {
    await read(path, ...rest);
    if (isDone || path !== folder) return;
    isDone = true;
    act();
  };
};

test('what is made in a new folder right after its first read is reported, also the later changes', async (t) => {
  const { pages, told, watcher } = await openedIn(t, { stands: ['a.html'] });
  await pause(500);
  const made = join(pages, 'new');
  readingEnds(watcher, made, () => {
    mkdirSync(join(made, 'inner'));
    writeFileSync(join(made, 'inner', 'b.html'), '<p></p>');
  });
  mkdirSync(made);
  await until(() => told.length);
  assert.deepEqual(told, ['add new/inner/b.html']);
  await pause(200);
  changeInOneStep(join(made, 'inner', 'b.html'), '<b></b>');
  await until(() => told.length > 1);
  await pause(200);
  assert.deepEqual(told, ['add new/inner/b.html', 'change new/inner/b.html']);
});

test('files of a folder deleted and made again at once are reported, also the later ones', async (t) => {
  const { pages, told, makeInOneStep } = await openedIn(t, { stands: ['a.html'] });
  const made = join(pages, 'new');
  mkdirSync(made);
  writeFileSync(join(made, 'b.html'), '<p></p>');
  await until(() => told.length);
  await pause(300);
  told.length = 0;
  rmSync(made, { recursive: true });
  mkdirSync(made);
  writeFileSync(join(made, 'b.html'), '<b></b>');
  await until(() => told.length);
  await pause(300);
  assert.deepEqual(told, ['change new/b.html']);
  makeInOneStep(join(made, 'later.html'), '<p></p>');
  await until(() => told.length > 1);
  assert.deepEqual(told, ['change new/b.html', 'add new/later.html']);
});

test('a folder made beside many files, deleted and made again, still reports what is made in it later', async (t) => {
  const { pages, told, makeInOneStep } = await openedIn(t, { stands: ['a.html'] });
  const made = join(pages, 'new');
  mkdirSync(made);
  writeFileSync(join(made, 'b.html'), '<p></p>');
  for (let n = 0; n < 12; n++) {
    writeFileSync(join(pages, `s${n}.html`), '<p></p>');
    await pause(0);
  }
  await until(() => told.length);
  await pause(300);
  told.length = 0;
  rmSync(made, { recursive: true });
  mkdirSync(made);
  writeFileSync(join(made, 'b.html'), '<b></b>');
  await until(() => told.length);
  await pause(300);
  assert.deepEqual(told, ['change new/b.html']);
  makeInOneStep(join(made, 'later.html'), '<p></p>');
  await until(() => told.length > 1);
  assert.deepEqual(told, ['change new/b.html', 'add new/later.html']);
});

test('a file seen empty in the middle of a write is reported again once its text stands', async (t) => {
  const { pages, watcher } = await openedIn(t, { stands: ['a.html'] });
  await pause(500);
  const file = join(pages, 'a.html');
  const sizes = [];
  watcher.on('change', () => sizes.push(statSync(file).size));
  const open = openSync(file, 'w');
  await until(() => sizes.length);
  writeSync(open, '<b></b>');
  closeSync(open);
  await until(() => sizes.at(-1) === 7);
  assert.deepEqual([sizes[0], sizes.at(-1)], [0, 7]);
});

test('a server closed while a design folder is read leaves no watch open', async (t) => {
  const { pages, server, watcher } = await openedIn(t);
  const files = watcher._nodeFsHandler;
  const read = files._handleRead.bind(files);
  let closed;
  files._handleRead = (folder, ...rest) => {
    const done = read(folder, ...rest);
    if (folder === pages) closed ??= server.close();

    return done;
  };
  mkdirSync(pages, { recursive: true });
  await until(() => closed);
  assert.ok(closed);
  await closed;
  const watches = () => process.getActiveResourcesInfo().filter((name) => name === 'FSEventWrap');
  await until(() => !watches().length);
  assert.deepEqual(watches(), []);
});
