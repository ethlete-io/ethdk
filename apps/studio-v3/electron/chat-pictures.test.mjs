import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chatSummaryOf } from './agent-session.mjs';
import {
  heldPicturesOf,
  keepPasted,
  moveHeld,
  messageWithPicturesOf,
  pastedUrlsOf,
  readPictures,
  storePictures,
} from './chat-pictures.mjs';
import { imageRecordOf, swapImage } from './images.mjs';
import { workerPromptOf } from './layout-fan-out.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const pngOf = (mark) => Buffer.concat([PNG, Buffer.from(String(mark))]);

const newDir = () => mkdtemp(join(tmpdir(), 'studio-v3-pictures-'));

const dirOf = async (t) => {
  const dir = await newDir();
  t.after(() => rm(dir, { recursive: true, force: true }));

  return dir;
};

const write = async (dir, files) => {
  for (const [path, bytes] of Object.entries(files)) {
    await mkdir(join(dir, path, '..'), { recursive: true });
    await writeFile(join(dir, path), bytes);
  }
};

const recordIn = async (folder) => imageRecordOf(await readFile(join(folder, 'assets/images.json'), 'utf8'));

test('a folder is read with its subfolders, and one line names what is left out', async (t) => {
  const dir = await dirOf(t);
  await write(dir, {
    'Auswahl/a 10.png': pngOf(10),
    'Auswahl/a 2.png': pngOf(2),
    'Auswahl/innen/b.JPG': Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    'Auswahl/.papierkorb/c.png': PNG,
    'Auswahl/.DS_Store': 'x',
    'Leer/.versteckt': 'x',
    'brief.pdf': '%PDF-1.7',
    'falsch.png': 'kein Bild',
    'gross.png': Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024)]),
  });
  const read = await readPictures(
    ['Auswahl', 'Auswahl/a 2.png', 'Leer', 'brief.pdf', 'falsch.png', 'gross.png'].map((path) => join(dir, path)),
  );

  assert.deepEqual(
    read.pictures.map(({ name }) => name),
    ['Auswahl/a 2.png', 'Auswahl/a 10.png', 'Auswahl/innen/b.JPG'],
  );
  assert.equal(
    read.refused,
    'Nicht dabei: Leer (leer), brief.pdf (Format nicht lesbar), falsch.png (kein Bild) und 1 weitere.',
  );
  assert.equal((await readPictures([join(dir, 'gross.png')])).refused, 'Nicht dabei: gross.png (größer als 8 MB).');
});

test('the same bytes are stored once and a name clash never overwrites', async (t) => {
  const dir = await dirOf(t);
  const folder = join(dir, 'produkt');
  await write(dir, {
    'eins/Größe Süd.png': pngOf(1),
    'zwei/Größe Süd.png': pngOf(2),
    'zwei/kopie.png': pngOf(1),
    'zwei/genutzt.png': pngOf(3),
    'produkt/assets/images/lose.png': pngOf('lose'),
    'zwei/lose.jpg': pngOf(4),
  });
  const { pictures } = await readPictures([join(dir, 'eins'), join(dir, 'zwei')]);
  const stored = await storePictures(folder, pictures, { taken: ['genutzt'] });

  assert.deepEqual(
    stored.pictures.map(({ file }) => file),
    ['groesse-sued', 'genutzt-2', 'groesse-sued-2', 'lose-2'].map(
      (id) => `assets/images/${id}.${id === 'lose-2' ? 'jpg' : 'png'}`,
    ),
  );
  assert.deepEqual(await readFile(join(folder, 'assets/images/groesse-sued.png')), pngOf(1));
  assert.deepEqual(await readFile(join(folder, 'assets/images/lose.png')), pngOf('lose'));
  assert.deepEqual(Object.keys(await recordIn(folder)), ['groesse-sued', 'genutzt-2', 'groesse-sued-2', 'lose-2']);

  const again = await storePictures(folder, pictures);
  assert.deepEqual(again.pictures.map(({ file }) => file).sort(), stored.pictures.map(({ file }) => file).sort());
  assert.equal((await readdir(join(folder, 'assets/images'))).length, 5);
});

test('a picture that is gone when the message is sent is named, the rest is stored', async (t) => {
  const dir = await dirOf(t);
  await write(dir, { 'a.png': PNG });
  const stored = await storePictures(join(dir, 'produkt'), [
    { path: join(dir, 'a.png'), name: 'a.png' },
    { path: join(dir, 'weg.png'), name: 'weg.png' },
  ]);

  assert.deepEqual(stored, {
    pictures: [{ file: 'assets/images/a.png', name: 'a.png' }],
    refused: 'Nicht dabei: weg.png (nicht lesbar).',
  });
});

test('the agent gets the paths as seen from its folder, also without text', () => {
  const pictures = [{ file: 'assets/images/a.png', name: 'Auswahl/A.png' }];

  assert.match(
    messageWithPicturesOf('Für oben', pictures),
    /^Für oben\n\nBilder .*\n- assets\/images\/a\.png \(„Auswahl\/A\.png“\)$/u,
  );
  assert.match(messageWithPicturesOf('', pictures, 'laden'), /^Bilder .*\n- laden\/assets\/images\/a\.png/u);
  assert.equal(messageWithPicturesOf('Hallo', []), 'Hallo');
});

for (const product of ['tischlerei', 'lagerleitstand']) {
  test(`${product}: pictures reach the agent and the chat, a clash with a placeholder leaves the placeholder`, async (t) => {
    const dir = await newDir();
    const project = join(dir, 'project');
    const folder = join(project, '.ethlete/design', product);
    const log = join(dir, 'stdin.log');
    await cp(fileURLToPath(new URL(`./fixtures/split-pages/${product}`, import.meta.url)), folder, { recursive: true });
    await write(folder, { 'product.json': JSON.stringify({ name: product }) });
    await write(dir, {
      'neu/eins.png': pngOf(1),
      'neu/zwei.png': pngOf(2),
      'mappe/innen/drei.png': pngOf(3),
      'mappe/liste.json': '[{"wert":"Süd"}]',
      'mappe/.env': 'TOKEN=1',
      'mappe/ton.bin': Buffer.from([0, 1, 2]),
      'allein.txt': 'Ein Absatz',
    });
    await mkdir(join(dir, 'bin'));
    await writeFile(
      join(dir, 'bin/claude'),
      `#!${process.execPath}
process.stdin.on('data', (chunk) => {
  require('node:fs').appendFileSync(${JSON.stringify(log)}, chunk);
  process.stdout.write(JSON.stringify({ type: 'result', is_error: false, duration_ms: 1, result: 'Gut.' }) + '\\n');
});
setInterval(() => undefined, 1000);
`,
      { mode: 0o755 },
    );
    const before = { PATH: process.env.PATH, STUDIO_V3_PROJECT: process.env.STUDIO_V3_PROJECT };
    process.env.PATH = `${join(dir, 'bin')}:${before.PATH}`;
    process.env.STUDIO_V3_PROJECT = project;
    const handlers = new Map();
    const events = [];
    const opened = [];
    const stop = registerStudioIpc({
      ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
      dialog: {
        showOpenDialog: async (_window, options) => {
          opened.push(options.defaultPath);

          return { canceled: false, filePaths: [join(dir, 'neu/zwei.png')] };
        },
      },
      app: { getPath: () => dir },
      window: {
        isDestroyed: () => false,
        webContents: { on: () => undefined, send: (_channel, event) => events.push(event) },
      },
    });
    t.after(async () => {
      await stop();
      process.env.PATH = before.PATH;
      if (before.STUDIO_V3_PROJECT === undefined) delete process.env.STUDIO_V3_PROJECT;
      else process.env.STUDIO_V3_PROJECT = before.STUDIO_V3_PROJECT;
      await rm(dir, { recursive: true, force: true });
    });
    const call = (name, request) => handlers.get(name)({}, request);
    const request = { key: product, productId: product, step: 'startseite' };
    await call('product:watch', request);
    const { pictures } = await call('pictures:read', [join(dir, 'neu/eins.png')]);
    const picked = await call('pictures:read', await call('pictures:pick'));
    assert.deepEqual(opened, [project], 'the dialog opens in the folder of the project');
    assert.deepEqual(
      picked.pictures.map(({ name }) => name),
      ['zwei.png'],
    );
    await Promise.all([
      call('chat:send', { ...request, text: '', picked: [...pictures, ...picked.pictures], messageId: 'm1' }),
      call('chat:send', { ...request, text: 'Danach', messageId: 'm2' }),
    ]);

    const stored = events.find(({ type }) => type === 'pictures-stored');
    assert.deepEqual(
      [stored.messageId, stored.pictures.map(({ file }) => file)],
      ['m1', ['assets/images/eins.png', 'assets/images/zwei.png']],
    );
    const start = events.findLast(({ type }) => type === 'start');
    assert.ok(start.designImageUrls['assets/images/eins.png'], 'the window can show it');
    const people = JSON.parse(await readFile(join(folder, 'start/chat.json'), 'utf8')).filter(
      ({ kind }) => kind === 'user',
    );
    assert.deepEqual(
      people.map(({ text, pictures: shown = [] }) => [text, shown.length]),
      [
        ['', 2],
        ['Danach', 0],
      ],
    );
    for (let tries = 0; tries < 200 && !(await readFile(log, 'utf8').catch(() => '')).includes('Danach'); tries++)
      await new Promise((resolve) => setTimeout(resolve, 25));
    assert.match(await readFile(log, 'utf8'), /- assets\/images\/eins\.png .*- assets\/images\/zwei\.png .*Danach/su);

    const folderRead = await call('pictures:read', [join(dir, 'mappe')]);
    assert.equal(
      folderRead.refused,
      'Nicht dabei: mappe/.env (sieht nach Zugangsdaten aus), mappe/ton.bin (Format nicht lesbar).',
    );
    const alone = await call('pictures:read', [join(dir, 'allein.txt')]);
    assert.equal(alone.refused, null);
    await call('chat:send', { ...request, text: 'Mappe', picked: folderRead.pictures, messageId: 'f1' });
    await call('chat:send', { ...request, text: '', picked: alone.pictures, messageId: 'f2' });
    assert.equal(await readFile(join(folder, 'start/files/liste.json'), 'utf8'), '[{"wert":"Süd"}]');
    assert.equal(await readFile(join(folder, 'start/files/allein.txt'), 'utf8'), 'Ein Absatz');
    assert.deepEqual((await readdir(join(folder, 'start/files'))).sort(), ['allein.txt', 'liste.json']);
    assert.deepEqual(events.findLast(({ type }) => type === 'pictures-stored').pictures, [
      { file: 'start/files/allein.txt', name: 'allein.txt', isText: true },
    ]);
    for (let tries = 0; tries < 200 && !(await readFile(log, 'utf8')).includes('allein.txt'); tries++)
      await new Promise((resolve) => setTimeout(resolve, 25));
    assert.match(
      await readFile(log, 'utf8'),
      /Mappe.*- start\/files\/liste\.json .*- assets\/images\/drei\.png .*- start\/files\/allein\.txt /su,
    );
    assert.match(
      workerPromptOf({ id: 'a', name: 'A', direction: 'x' }, [], folder),
      /start\/files\/allein\.txt, start\/files\/liste\.json/u,
      'a variant drawn later knows them',
    );

    const [placeholder] = start.imageIds;
    if (placeholder) {
      await write(dir, { [`${placeholder}.png`]: pngOf(9) });
      const clash = await call('pictures:read', [join(dir, `${placeholder}.png`)]);
      await call('chat:send', { ...request, text: '', picked: clash.pictures, messageId: 'm3' });
      const last = events.findLast(({ type }) => type === 'pictures-stored');
      assert.equal(last.pictures[0].file, `assets/images/${placeholder}-2.png`);
      const pages = [
        {
          id: 'start',
          name: 'Start',
          page: { free: { html: `<studio-media asset="${placeholder}"></studio-media>` } },
        },
      ];
      await swapImage(folder, { id: placeholder, name: 'x.png', bytes: PNG, pages });
      assert.equal((await recordIn(folder))[`${placeholder}-2`].file, `images/${placeholder}-2.png`);
    }

    await call('chat:send', {
      ...request,
      text: '',
      picked: [{ path: join(dir, 'weg.png'), name: 'weg.png' }],
      messageId: 'm4',
    });
    assert.ok(events.some(({ type, text }) => type === 'error' && text === 'Nicht dabei: weg.png (nicht lesbar).'));
  });
}

test('a picture without a file is held, kept with the chat and never becomes one of the product', async (t) => {
  const dir = await dirOf(t);
  const held = heldPicturesOf();
  t.after(() => held.clear());
  const read = await held.hold([
    { name: 'image.png', bytes: new Uint8Array(PNG) },
    { name: 'brief.pdf', bytes: new Uint8Array([1, 2, 3]) },
    { name: 'gross.png', bytes: new Uint8Array(Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024)])) },
    { name: 'weg.png', bytes: null },
  ]);
  assert.equal(
    read.refused,
    'Nicht dabei: brief.pdf (Format nicht lesbar), gross.png (größer als 8 MB), weg.png (nicht lesbar).',
  );
  const [{ path, name, pasted }] = read.pictures;
  assert.equal(pasted, true);

  const kept = await keepPasted(dir, read.pictures);
  const file = `start/pictures/${name}`;
  assert.deepEqual(kept, { pictures: [{ file, name, pasted: true }], paths: [join(dir, file)], refused: null });
  assert.deepEqual(await readFile(join(dir, file)), PNG);
  assert.deepEqual(await readdir(dir), ['start']);
  assert.ok((await pastedUrlsOf(dir))[file].endsWith(`/${file}`));

  held.clear();
  await assert.rejects(readFile(path));
});

/** A Studio whose agent makes the product `neu` when it hears „Leg es an“; `onEvent` sees each event as the window gets it. */
const draftStudio = async (t, onEvent = () => undefined, cli = 'claude') => {
  const dir = await newDir();
  const project = join(dir, 'project');
  const root = join(project, '.ethlete/design');
  const log = join(dir, 'stdin.log');
  await mkdir(root, { recursive: true });
  await write(dir, {
    'bin/claude': `#!${process.execPath}
const fs = require('node:fs');
const say = (line) => process.stdout.write(JSON.stringify(line) + '\\n');
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv) + '\\n');
process.stdin.on('data', (chunk) => {
  fs.appendFileSync(${JSON.stringify(log)}, chunk);
  if (String(chunk).includes('Leg es an')) {
    const file_path = ${JSON.stringify(join(root, 'neu/product.json'))};
    fs.mkdirSync(require('node:path').dirname(file_path), { recursive: true });
    fs.writeFileSync(file_path, '{"name":"Neu"}');
    say({ type: 'assistant', message: { id: 'm', content: [{ type: 'tool_use', id: 't1', name: 'Write', input: { file_path } }] } });
    say({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } });
  }
  if (String(chunk).includes('Warte')) return;
  say({ type: 'result', is_error: false, duration_ms: 1, result: 'Gut.' });
});
setInterval(() => undefined, 1000);
`,
  });
  await chmod(join(dir, 'bin/claude'), 0o755);
  if (cli === 'codex') {
    await write(dir, {
      'bin/codex': CODEX(root, log),
      'studio-v3-agent.json': JSON.stringify({ cli: 'codex' }),
    });
    await chmod(join(dir, 'bin/codex'), 0o755);
  }
  const before = { PATH: process.env.PATH, STUDIO_V3_PROJECT: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${join(dir, 'bin')}:${before.PATH}`;
  process.env.STUDIO_V3_PROJECT = project;
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => dir },
    window: {
      isDestroyed: () => false,
      webContents: {
        on: () => undefined,
        send: (_channel, event) => {
          events.push(event);
          onEvent(event);
        },
      },
    },
  });
  t.after(async () => {
    await stop();
    process.env.PATH = before.PATH;
    if (before.STUDIO_V3_PROJECT === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = before.STUDIO_V3_PROJECT;
    await rm(dir, { recursive: true, force: true });
  });
  const until = async (found, what) => {
    for (let tries = 0; tries < 400; tries++) {
      const value = await found();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.fail(`${what}: ${JSON.stringify(events.filter(({ type }) => type === 'error'))}`);
  };
  const call = (name, request) => handlers.get(name)({}, request);

  return { root, log, events, stop, until, call };
};

test('a chat without a product shows the agent a pasted picture and keeps it once the product exists', async (t) => {
  const { root, log, events, until, call } = await draftStudio(t);
  const { pictures } = await call('pictures:hold', [{ name: 'image.png', bytes: new Uint8Array(PNG) }]);
  const [{ path, name }] = pictures;
  const request = { key: 'neu-1', productId: null, step: 'start' };
  await call('chat:send', { ...request, text: '', picked: pictures, messageId: 'm1' });
  const sent = await until(async () => {
    const text = await readFile(log, 'utf8').catch(() => '');

    return text.includes(path) && text;
  }, 'the picture at the agent');
  assert.ok(JSON.parse(sent.split('\n')[0]).includes(join(path, '..')), 'the agent may read the folder');
  assert.deepEqual(await readFile(path), PNG);

  await call('chat:send', { ...request, text: 'Leg es an', messageId: 'm2' });
  const file = `start/pictures/${name}`;
  await until(
    () => events.some(({ type, pastedUrls }) => type === 'start' && pastedUrls?.[file]),
    'the picture in the product',
  );
  assert.deepEqual(await readFile(join(root, 'neu', file)), PNG);
  const [first] = JSON.parse(await readFile(join(root, 'neu/start/chat.json'), 'utf8'));
  assert.deepEqual(first.pictures, [{ file, name, pasted: true }]);
});

test('a pasted picture that cannot be kept with the new product is named without the error text', async (t) => {
  const logged = t.mock.method(console, 'error', () => undefined);
  const { root, events, until, call } = await draftStudio(t);
  const { pictures } = await call('pictures:hold', [{ name: 'image.png', bytes: new Uint8Array(PNG) }]);
  await write(root, { 'neu/start/pictures': 'belegt' });
  const request = { key: 'neu-1', productId: null, step: 'start' };
  await call('chat:send', { ...request, text: 'Leg es an', picked: pictures, messageId: 'm1' });
  const errors = () => events.filter(({ type }) => type === 'error').map(({ text }) => text);
  await until(() => errors().length, 'a line in the chat');

  assert.ok(errors().includes('Deine Bilder sind nicht beim Produkt gespeichert. Schick sie noch einmal.'));
  assert.doesNotMatch(errors().join('\n'), /EEXIST|ENOTDIR|\//u);
  assert.match(logged.mock.calls.map(({ arguments: [line] }) => line).join('\n'), /EEXIST|ENOTDIR/u);
});

test('a view that cannot be read after the pictures are kept does not tell the person that they are lost', async (t) => {
  t.mock.method(console, 'error', () => undefined);
  const { root, events, until, call } = await draftStudio(t);
  const { pictures } = await call('pictures:hold', [{ name: 'image.png', bytes: new Uint8Array(PNG) }]);
  await write(root, { 'neu/components': 'belegt' });
  const request = { key: 'neu-1', productId: null, step: 'start' };
  await call('chat:send', { ...request, text: 'Leg es an', picked: pictures, messageId: 'm1' });
  const errors = () => events.filter(({ type }) => type === 'error').map(({ text }) => text);
  await until(() => errors().some((text) => text.startsWith('Die Ansicht zeigt vielleicht')), 'the view named');

  assert.deepEqual(await readFile(join(root, 'neu/start/pictures', pictures[0].name)), PNG);
  assert.ok(!errors().some((text) => text.startsWith('Deine Bilder')), errors().join('\n'));
});

test('a picture pasted before there was a product reaches it when Studio closes while the product is made', async (t) => {
  let stopped = null;
  const studio = await draftStudio(t, ({ type }) => {
    if (type === 'product') stopped ??= studio.stop();
  });
  const { root, until, call } = studio;
  const { pictures } = await call('pictures:hold', [{ name: 'image.png', bytes: new Uint8Array(PNG) }]);
  const [{ path, name }] = pictures;
  const request = { key: 'neu-1', productId: null, step: 'start' };
  await call('chat:send', { ...request, text: 'Leg es an', picked: pictures, messageId: 'm1' });
  await until(() => !!stopped, 'the product');
  await stopped;

  const [first] = JSON.parse(await readFile(join(root, 'neu/start/chat.json'), 'utf8'));
  assert.deepEqual(first.pictures, [{ file: `start/pictures/${name}`, name, pasted: true }]);
  assert.deepEqual(await readFile(join(root, 'neu/start/pictures', name)), PNG);
  await assert.rejects(readFile(path), 'the held picture is gone after the close');
});

test('a video is kept with its still pictures, which the agent and a fresh session read; one that does not play is named', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-video-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const files = ['clip.mov', 'kaputt.mp4'].map((name) => ({ name, path: join(dir, name) }));
  for (const { name, path } of files) await writeFile(path, name);
  const folder = join(dir, 'produkt');
  const stillsOf = async (path) => (path.endsWith('.mov') ? [Buffer.from('1'), Buffer.from('2')] : null);
  assert.equal(
    (
      await readPictures(
        files.map(({ path }) => path),
        { stillsOf },
      )
    ).refused,
    'Nicht dabei: kaputt.mp4 (lässt sich nicht abspielen).',
  );
  const { pictures } = await storePictures(folder, files, { stillsOf });
  const stills = ['assets/stills/clip-1.jpg', 'assets/stills/clip-2.jpg'];
  assert.deepEqual(pictures, [{ file: 'assets/images/clip.mov', name: 'clip.mov', stills }]);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(join(folder, 'assets/images.json'), 'utf8')).images), [
    'clip',
  ]);
  for (const text of [messageWithPicturesOf('', pictures), chatSummaryOf([{ kind: 'user', text: '', pictures }])])
    for (const still of stills) assert.ok(text.includes(still), text);
});

/** The Codex of a draft Studio, which makes the product `neu` like its Claude. */
const CODEX = (root, log) => `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args.includes('login')) { console.log('Logged in using ChatGPT'); process.exit(0); }
if (!args.includes('exec')) process.exit(0);
const say = (line) => process.stdout.write(JSON.stringify(line) + '\\n');
let text = '';
process.stdin.on('data', (chunk) => (text += chunk)).on('end', () => {
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify([...process.argv, text]) + '\\n');
  say({ type: 'thread.started', thread_id: 'c1' });
  if (text.includes('Leg es an') || args.at(-1).includes('Leg es an')) {
    const path = ${JSON.stringify(join(root, 'neu/product.json'))};
    fs.mkdirSync(require('node:path').dirname(path), { recursive: true });
    fs.writeFileSync(path, '{"name":"Neu"}');
    say({ type: 'item.completed', item: { id: 'i1', type: 'file_change', changes: [{ path, kind: 'add' }], status: 'completed' } });
  }
  say({ type: 'item.completed', item: { id: 'i2', type: 'agent_message', text: 'Gut.' } });
  say({ type: 'turn.completed', usage: {} });
});
`;

const pickedIn = async (t) => {
  const dir = await dirOf(t);
  await write(dir, { 'a.png': pngOf('a'), 'mappe/b.png': pngOf('b'), 'mappe/text.md': 'Unsere Texte' });

  return { dir, ...(await readPictures([join(dir, 'a.png'), join(dir, 'mappe')])) };
};

for (const cli of ['claude', 'codex']) {
  test(`${cli}: files on a message without a product reach the agent at once and become files of the product`, async (t) => {
    const { root, log, events, until, call } = await draftStudio(t, undefined, cli);
    const { dir, pictures: picked } = await pickedIn(t);
    assert.equal(picked.length, 3);
    const request = { key: 'neu-1', productId: null, step: 'start' };
    const logged = () => readFile(log, 'utf8').catch(() => '');
    await call('chat:send', { ...request, text: 'Das sind wir', picked, messageId: 'm1' });
    const sent = await until(async () => {
      const text = await logged();

      return text.includes('Das sind wir') && text;
    }, 'the first message');
    const held = events.find(({ type }) => type === 'pictures-stored').pictures;
    assert.deepEqual(held.map(({ name }) => name).sort(), ['a.png', 'mappe/b.png', 'mappe/text.md']);
    for (const { heldAt, name, isText, url } of held) {
      assert.ok(sent.includes(heldAt), `${name} is named to the agent`);
      assert.deepEqual(await readFile(heldAt), await readFile(join(dir, name)));
      assert.equal(!!url?.startsWith('data:image/png;base64,'), !isText);
    }
    assert.ok(sent.includes(join(held[0].heldAt, '../..')), 'the agent may read the folder');
    await rm(dir, { recursive: true, force: true });

    await until(() => events.some(({ type, busy }) => type === 'busy' && !busy), 'the end of the first turn');
    await call('chat:send', { ...request, text: 'Leg es an', messageId: 'm2' });
    const { pictures } = await until(
      () =>
        events.find(
          ({ type, messageId, pictures }) => type === 'pictures-stored' && messageId === 'm1' && pictures[0].file,
        ),
      'the files in the product',
    );
    assert.deepEqual(
      pictures.map(({ file }) => file),
      ['assets/images/a.png', 'assets/images/b.png', 'start/files/text.md'],
    );
    assert.deepEqual(await readFile(join(root, 'neu/assets/images/a.png')), pngOf('a'));
    assert.equal(await readFile(join(root, 'neu/start/files/text.md'), 'utf8'), 'Unsere Texte');
    assert.deepEqual(Object.keys(await recordIn(join(root, 'neu'))), ['a', 'b']);

    await call('chat:send', { ...request, productId: 'neu', text: 'Weiter so', messageId: 'm3' });
    await until(async () => (await logged()).includes('Weiter so'), 'the next message');
    await call('chat:send', { ...request, productId: 'neu', text: 'Und noch eins', messageId: 'm4' });
    const all = await until(async () => {
      const text = await logged();

      return text.includes('Und noch eins') && text;
    }, 'the last message');
    assert.equal(all.split('liegen jetzt im Produkt').length, 2, 'the agent learns the place once');
    assert.ok(all.includes('neu/start/files/text.md'));
    const [first] = JSON.parse(await readFile(join(root, 'neu/start/chat.json'), 'utf8'));
    assert.deepEqual(first.pictures[0], { file: 'assets/images/a.png', name: 'a.png' });
  });
}

test('a stopped message leaves the place of the files to the next one, and undo keeps them', async (t) => {
  const { root, log, events, until, call } = await draftStudio(t);
  const { pictures: picked } = await pickedIn(t);
  const request = { key: 'neu-1', productId: null, step: 'start' };
  const idle = (count) =>
    until(() => events.filter(({ type, busy }) => type === 'busy' && busy === false).length >= count, `${count} turns`);
  const told = async () => (await readFile(log, 'utf8')).split('liegen jetzt im Produkt').length - 1;
  await call('chat:send', { ...request, text: 'Leg es an', picked, messageId: 'm1' });
  await idle(1);
  const given = { ...request, productId: 'neu' };
  await call('chat:send', { ...given, text: 'Warte', messageId: 'm2' });
  await until(async () => (await told()) === 1, 'the place');
  const stopped = await call('chat:stop', { key: 'neu-1', productId: 'neu', messageId: 'm2' });
  assert.equal(stopped.text, 'Warte');
  await call('chat:send', { ...given, text: 'Weiter', messageId: 'm3' });
  await until(async () => (await told()) === 2, 'the place again');
  await until(() => events.findLast(({ type }) => type === 'busy').busy === false, 'the end of the turn');
  await until(
    () =>
      call('state:undo', { key: 'neu-1', productId: 'neu' }).then(
        () => true,
        () => false,
      ),
    'the undo',
  );
  const [first] = JSON.parse(await readFile(join(root, 'neu/start/chat.json'), 'utf8'));
  assert.equal(first.pictures.length, 3);
  for (const { file } of first.pictures) assert.ok((await readFile(join(root, 'neu', file))).length);
});

test('files given before the product are in it when Studio closes while the product is made', async (t) => {
  let stopped = null;
  const studio = await draftStudio(t, ({ type }) => {
    if (type === 'product') stopped ??= studio.stop();
  });
  const { pictures: picked } = await pickedIn(t);
  const request = { key: 'neu-1', productId: null, step: 'start' };
  await studio.call('chat:send', { ...request, text: 'Leg es an', picked, messageId: 'm1' });
  await studio.until(() => !!stopped, 'the product');
  await stopped;

  const [first] = JSON.parse(await readFile(join(studio.root, 'neu/start/chat.json'), 'utf8'));
  assert.equal(first.pictures.length, 3);
  for (const { file, isMoved } of first.pictures) {
    assert.ok((await readFile(join(studio.root, 'neu', file))).length);
    assert.ok(isMoved, 'the next agent still has to learn the place');
  }
});

test('files given twice before the product are stored once', async (t) => {
  const held = heldPicturesOf();
  t.after(() => held.clear());
  const { pictures: picked } = await pickedIn(t);
  const kept = await held.keep(picked);
  const again = await held.keep(kept.pictures.map(({ heldAt, name }) => ({ path: heldAt, name })));
  assert.deepEqual(
    again.pictures.map(({ name }) => name),
    picked.map(({ name }) => name),
  );
  const product = await dirOf(t);
  const { moved } = await moveHeld(product, [
    { id: 'm1', pictures: kept.pictures },
    { id: 'm2', pictures: again.pictures },
  ]);
  assert.deepEqual(
    moved.get('m1').map(({ file }) => file),
    moved.get('m2').map(({ file }) => file),
  );
  assert.equal((await readdir(join(product, 'assets/images'))).length, 2, 'each picture is stored once');
});
