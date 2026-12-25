import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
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
  server.watcher.add = (...args) => {
    onAdd(pages);

    return add(...args);
  };
  const told = [];
  for (const event of ['add', 'change', 'unlink'])
    server.watcher.on(event, (file) => told.push(`${event} ${file.slice(pages.length + 1)}`));
  process.emit('message', { type: 'studio:design-root', root: project });

  return { project, pages, told, watcher: server.watcher };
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
  const { project, pages, told } = await openedIn(t, { stands: ['old.html'] });
  await pause(500);
  rmSync(join(project, '.ethlete'), { recursive: true });
  mkdirSync(pages, { recursive: true });
  await pause(500);
  await writeFile(join(pages, 'later.html'), '<p></p>');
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
  await writeFile(join(made, 'inner', 'b.html'), '<b></b>');
  await until(() => told.length > 1);
  await pause(200);
  assert.deepEqual(told, ['add new/inner/b.html', 'change new/inner/b.html']);
});

test('files of a folder deleted and made again at once are reported, also the later ones', async (t) => {
  const { pages, told } = await openedIn(t, { stands: ['a.html'] });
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
  await writeFile(join(made, 'later.html'), '<p></p>');
  await until(() => told.length > 1);
  assert.deepEqual(told, ['change new/b.html', 'add new/later.html']);
});
