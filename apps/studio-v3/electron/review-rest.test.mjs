import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { baseOf, storeBaseReporting } from './sdk-base.mjs';
import { createdProductOf, reservedByOthersOf, reservedWriteOf } from './product-claim.mjs';
import { adoptReplyRepeatsEventOf } from './quiet-turns.mjs';
import { chatParserOf } from './stream-json.mjs';
import { adoptOption, registerStudioIpc, watchRoundFolders } from './studio-ipc.mjs';
import { layoutGeometryKey, openPinsOf, revealShiftOf } from '../src/app/canvas-layout.ts';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-rest-'));
after(() => rmSync(project, { recursive: true, force: true }));

test('a read error on walk.json does not delete it when a later file of the adopt fails', async () => {
  const folder = join(project, 'walk');
  const pageDir = join(folder, 'pages', 'start');
  mkdirSync(pageDir, { recursive: true });
  const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
  copyFileSync(fixture('page.json'), join(pageDir, 'page.json'));
  copyFileSync(fixture('header-round-1.json'), join(pageDir, 'header-round-1.json'));
  writeFileSync(join(pageDir, 'walk.json'), '{"hero":"kept"}');
  chmodSync(join(pageDir, 'walk.json'), 0o000);
  mkdirSync(join(pageDir, 'changes.json'));
  try {
    await assert.rejects(adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'b' }));
  } finally {
    chmodSync(join(pageDir, 'walk.json'), 0o644);
  }

  assert.equal(existsSync(join(pageDir, 'walk.json')), true);
  assert.equal(readFileSync(join(pageDir, 'walk.json'), 'utf8'), '{"hero":"kept"}');
});

test('the product watcher sees a file written alone into pages/start and into a part folder', async () => {
  const folder = join(project, 'watch');
  const changes = [];
  const watcher = await watchRoundFolders(folder, () => changes.push(1));
  const wait = () => new Promise((resolve) => setTimeout(resolve, 300));
  try {
    writeFileSync(join(folder, 'pages', 'start', 'header-round-1.json'), '{}');
    await wait();
    const afterSection = changes.length;
    mkdirSync(join(folder, 'parts', 'primary-button'), { recursive: true });
    writeFileSync(join(folder, 'parts', 'primary-button', 'round-1.json'), '{}');
    await wait();

    assert.ok(afterSection > 0);
    assert.ok(changes.length > afterSection);
  } finally {
    watcher.close();
  }
});

test('a chat that wrote into a folder keeps it when a later chat opens that product', () => {
  const creator = { productId: null, written: 'alpha' };
  const later = { productId: 'alpha', written: null };

  assert.equal(reservedByOthersOf([creator, later], creator).has('alpha'), false);
  assert.equal(reservedByOthersOf([creator, { productId: null, written: 'alpha' }], creator).has('alpha'), true);
});

test('a malformed config.json neither rejects baseOf nor is overwritten by a base store', async () => {
  const root = join(project, 'config');
  mkdirSync(root);
  writeFileSync(join(root, 'config.json'), '{ kaputt');
  const reported = [];

  assert.equal(await baseOf(root, 'a'), null);
  await storeBaseReporting(root, 'a', 'sdk', (text) => reported.push(text));

  assert.equal(reported.length, 1);
  assert.equal(readFileSync(join(root, 'config.json'), 'utf8'), '{ kaputt');
});

test('a tool call reports its result so a failed write can be told from a successful one', () => {
  const parse = chatParserOf();
  const lines = [
    {
      type: 'assistant',
      message: { id: 'm', content: [{ type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: '/x/a' } }] },
    },
    {
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: 'nope' }] },
    },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't2', content: 'ok' }] } },
  ].flatMap((line) => parse(JSON.stringify(line)));

  assert.deepEqual(lines, [
    { type: 'tool', id: 't1', name: 'Edit', path: '/x/a' },
    { type: 'tool-result', id: 't1', error: true },
    { type: 'tool-result', id: 't2', error: false },
  ]);
});

test('a replaced pages/start keeps its live updates', async () => {
  const folder = join(project, 'replaced');
  const changes = [];
  const watcher = await watchRoundFolders(folder, () => changes.push(1));
  const wait = () => new Promise((resolve) => setTimeout(resolve, 300));
  try {
    renameSync(join(folder, 'pages', 'start'), join(folder, 'pages', 'start-old'));
    mkdirSync(join(folder, 'pages', 'start'));
    await wait();
    changes.length = 0;
    writeFileSync(join(folder, 'pages', 'start', 'header-round-1.json'), '{}');
    await wait();

    assert.ok(changes.length > 0);
  } finally {
    watcher.close();
  }
});

test('switching A, B, A before the first watch is set up leaves no watcher of A behind', async () => {
  const root = join(project, 'switch');
  for (const id of ['alpha', 'beta']) {
    mkdirSync(join(root, '.ethlete', 'design', id, 'start'), { recursive: true });
    writeFileSync(join(root, '.ethlete', 'design', id, 'product.json'), JSON.stringify({ name: id }));
  }
  const previous = process.env.STUDIO_V3_PROJECT;
  process.env.STUDIO_V3_PROJECT = root;
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => join(root, 'user-data') },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_channel, event) => events.push(event) },
    },
  });
  const watch = (productId) => handlers.get('product:watch')({}, { key: 'k', productId });
  try {
    await Promise.all([watch('alpha'), watch('beta'), watch('alpha')]);
    await watch('beta');
    await new Promise((resolve) => setTimeout(resolve, 300));
    const before = events.length;
    copyFileSync(
      new URL('./fixtures/round-1.json', import.meta.url),
      join(root, '.ethlete', 'design', 'alpha', 'start', 'round-1.json'),
    );
    await new Promise((resolve) => setTimeout(resolve, 500));

    assert.deepEqual(events.slice(before), []);
  } finally {
    stop();
    if (previous === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous;
  }
});

test('two new chats that both write into alpha before either tool result: the first result wins alpha', () => {
  const first = { productId: null, written: null };
  const second = { productId: null, written: null };
  const sessions = [first, second];
  const result = (session) => {
    session.written = reservedWriteOf({ wrote: 'alpha', error: false, session, sessions }) ?? session.written;
  };

  result(first);
  result(second);
  const products = [{ id: 'alpha' }];
  const createdBy = (session) =>
    createdProductOf({ products, written: session.written, claimedByOthers: reservedByOthersOf(sessions, session) });

  assert.equal(createdBy(first)?.id, 'alpha');
  assert.equal(createdBy(second), null);
});

test('an adopt reply that only repeats the event line is hidden', () => {
  assert.equal(adoptReplyRepeatsEventOf({ partId: 'primary-button' }), true);
  assert.equal(adoptReplyRepeatsEventOf({ section: 'hero', walkBefore: { current: null } }), true);
  assert.equal(adoptReplyRepeatsEventOf({ section: 'hero', walkBefore: { current: 'hero' } }), false);
});

test('adopting the last open section keeps the page-complete reply, a later change adopt hides it', async () => {
  const folder = join(project, 'last-section');
  const pageDir = join(folder, 'pages', 'start');
  mkdirSync(pageDir, { recursive: true });
  const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
  copyFileSync(fixture('page.json'), join(pageDir, 'page.json'));
  copyFileSync(fixture('header-round-1.json'), join(pageDir, 'header-round-1.json'));
  const ids = JSON.parse(readFileSync(fixture('page.json'), 'utf8')).sections.map((section) => section.id);
  writeFileSync(
    join(pageDir, 'walk.json'),
    JSON.stringify(Object.fromEntries(ids.filter((id) => id !== 'header').map((id) => [id, 'kept']))),
  );

  const last = await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'a' });
  copyFileSync(fixture('header-round-1.json'), join(pageDir, 'header-round-2.json'));
  const change = await adoptOption(folder, { step: 'startseite', section: 'header', round: 2, id: 'b' });

  assert.equal(last.replyRepeatsEvent, false);
  assert.equal(change.replyRepeatsEvent, true);
});

const frame = (id, x, y, w = 100, h = 100) => ({ id, x, y, w, h });

test('the layout geometry key ignores everything but frame boxes', () => {
  const a = { frames: [{ ...frame('f', 0, 0), label: 'a' }] };
  const b = { frames: [{ ...frame('f', 0, 0), label: 'b' }] };

  assert.equal(layoutGeometryKey(a), layoutGeometryKey(b));
  assert.notEqual(layoutGeometryKey(a), layoutGeometryKey({ frames: [frame('f', 0, 5)] }));
});

test('a walk comment is answered by its part round once the walk is over', () => {
  const pin = {
    id: 'p',
    step: 's',
    round: null,
    option: 'o',
    x: 0,
    y: 0,
    text: 't',
    sentAt: 'x',
    afterRound: 1,
    partId: 'button',
    sectionId: 'cta',
    walkSection: true,
  };
  const rounds = [{ kind: 'part', targetId: 'button', number: 2 }];

  assert.equal(openPinsOf([pin], { step: 's', rounds, walking: true }).length, 1);
  assert.equal(openPinsOf([pin], { step: 's', rounds, walking: false }).length, 0);
});

test('the jump to a section prefers the box that is visible over a wider one above the viewport', () => {
  const viewport = { left: 0, right: 1000, top: 500, bottom: 900 };
  const desktopAbove = { left: 0, right: 1000, top: 0, bottom: 300 };
  const mobileVisible = { left: 100, right: 300, top: 600, bottom: 800 };

  assert.deepEqual(revealShiftOf({ viewport, boxes: [desktopAbove, mobileVisible], padding: 72 }), { dx: 0, dy: -28 });
});
