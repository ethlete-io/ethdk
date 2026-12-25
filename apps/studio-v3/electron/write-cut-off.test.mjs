import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chatLogPathOf, readChatLog } from './chat-log.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const here = (file) => fileURLToPath(new URL(file, import.meta.url));
const CHANGE = { id: 'wahl', text: 'Entwurf gewählt.' };
const NEW_HTML = '<main data-section="regal" data-name="Neu"><p>Zweite Runde</p></main>\n';
const OLD_PAGE = {
  'pages/start/page.json': '{ "free": true, "split": true, "name": "Alt" }',
  'pages/start/page.html': '<section studio-element-kopf data-section="kopf" data-name="Kopf"></section>',
  'pages/start/page.css': '',
  'elements/kopf/kopf.json': '{ "name": "Kopf" }',
  'elements/kopf/kopf.html': '<p>Alt</p>',
  'elements/kopf/kopf.css': '',
  'start/adopted.json': '{ "startseite": 1 }',
};

/** A product in a project folder of its own, which `openIn` deletes. */
const productWith = async (old) => {
  const project = await mkdtemp(join(tmpdir(), 'studio-v3-cut-off-'));
  await cp(checkedInCase, project, { recursive: true });
  const design = join(project, '.ethlete/design');
  const [productId] = Object.keys(JSON.parse(await readFile(join(design, 'config.json'), 'utf8')).products);
  const folder = join(design, productId);
  for (const part of ['pages', 'elements', 'components'])
    await rm(join(folder, part), { recursive: true, force: true });
  await rm(chatLogPathOf(folder), { force: true });
  const files = {
    'start/adopted.json': '{}',
    ...old,
    'pages/start/layouts-round-2/neu.html': NEW_HTML,
    'pages/start/layouts-round-2/neu.css': '',
    'pages/start/layouts-round-2/neu.json': '{ "name": "Neu", "why": "Ein Satz.", "recommended": true }',
  };
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }

  return { project, productId, folder };
};

/** Picks the round in a process of its own that is killed right after its `renames`th rename below pages or elements. */
const pickKilledAfter = (folder, renames) =>
  spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
const { rename } = fs;
let left = ${renames};
fs.rename = async (from, to) => {
  await rename(from, to);
  if (/\\/(?:pages|elements)\\//u.test(to) && --left === 0) process.kill(process.pid, 'SIGKILL');
};
syncBuiltinESMExports();
const { adoptOption } = await import(${JSON.stringify(here('./adopt.mjs'))});
await adoptOption(${JSON.stringify(folder)}, { step: 'startseite', round: 2, id: 'neu', change: ${JSON.stringify(CHANGE)} });`,
    ],
    { encoding: 'utf8' },
  );

const openIn = async (t, { project, productId }) => {
  const previous = { ...process.env };
  Object.assign(process.env, {
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(project, 'claude-config'),
  });
  const handlers = new Map();
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => project },
    window: { isDestroyed: () => false, webContents: { on: () => undefined, send: () => undefined } },
  });
  t.after(async () => {
    await stop();
    process.env = previous;
    await rm(project, { recursive: true, force: true });
  });
  const call = (channel, more) => handlers.get(channel)({}, { key: productId, productId, ...more });
  await call('product:watch');

  return { call, stop };
};

const textOf = (folder, path) => readFile(join(folder, path), 'utf8').catch(() => null);
const linesIn = async (folder) => (await readChatLog(chatLogPathOf(folder))).map(({ text }) => text);

for (const [name, old] of [
  ['a first start page', {}],
  ['a start page that replaces one', OLD_PAGE],
])
  test(`the pick of ${name}, killed between two files, is whole once the product is open, with its chat line once`, async (t) => {
    const product = await productWith(old);
    const { folder } = product;
    const { signal, stderr } = pickKilledAfter(folder, 2);
    assert.equal(signal, 'SIGKILL', stderr);

    const { call } = await openIn(t, product);
    await call('product:watch');

    assert.match((await textOf(folder, 'pages/start/page.html')) ?? '', /studio-element-regal/u);
    assert.match((await textOf(folder, 'elements/regal/regal.html')) ?? '', /Zweite Runde/u);
    assert.equal(await textOf(folder, 'elements/kopf/kopf.html'), null);
    assert.equal(JSON.parse(await textOf(folder, 'start/adopted.json')).startseite, 2);
    assert.deepEqual(await linesIn(folder), [CHANGE.text]);
    const left = await readdir(folder, { recursive: true });
    assert.deepEqual(
      left.filter((path) => path.endsWith('.tmp') || path.endsWith('replacing.json')),
      [],
    );
  });

for (const [name, journal] of [
  ['is cut short', '{ "next": { "pages/start/page.html": "x'],
  ['names the product itself', '{ "next": {}, "remove": ["."] }'],
  ['names a file outside', '{ "next": { "../fremd.txt": "x" }, "remove": [] }'],
])
  test(`a journal that ${name} changes no file and is set aside`, async (t) => {
    t.mock.method(console, 'error', () => undefined);
    const product = await productWith(OLD_PAGE);
    const { folder } = product;
    await writeFile(join(folder, 'start/replacing.json'), journal);
    await openIn(t, product);

    for (const path of ['pages/start/page.html', 'elements/kopf/kopf.html', 'start/adopted.json'])
      assert.equal(await textOf(folder, path), OLD_PAGE[path]);
    assert.equal(await textOf(dirname(folder), 'fremd.txt'), null);
    assert.equal(await textOf(folder, 'start/replacing.json'), null);
    assert.equal(await textOf(folder, 'start/replacing.unreadable.json'), journal);
  });

test('a closing Studio is done only once the open pick stands with its chat line', async (t) => {
  const product = await productWith(OLD_PAGE);
  const { folder } = product;
  const { call, stop } = await openIn(t, product);
  const pick = call('option:adopt', { step: 'startseite', round: 2, id: 'neu', text: CHANGE.text });
  await stop();

  assert.match(await textOf(folder, 'pages/start/page.html'), /studio-element-regal/u);
  assert.deepEqual(await linesIn(folder), [CHANGE.text]);
  await pick.catch(() => undefined);
});
