import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readdir, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { seedTest } from './seed-test.mjs';
import { startStateOf, stepOf } from './product-state.mjs';
import { freshStepTurnOf } from './agent-session.mjs';
import { chatLogPathOf, readChatLog } from './chat-log.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1946-test-4/', import.meta.url));
const foundations = fileURLToPath(new URL('./fixtures/b1943-startseite-before-round/', import.meta.url));
const RELATIVE = ['.ethlete', 'design', 'tomflix'];

async function sourceWithLaterWork() {
  const dir = await mkdtemp(join(tmpdir(), 'seed-test-'));
  const from = join(dir, 'test-4');
  await cp(fixture, from, { recursive: true });
  const product = join(from, ...RELATIVE);
  await cp(foundations, product, { recursive: true });
  await mkdir(join(product, 'pages', 'start', 'layouts-round-1'), { recursive: true });
  await mkdir(join(product, 'comments'), { recursive: true });
  await mkdir(join(product, 'parts', 'poster-card'), { recursive: true });
  await mkdir(join(product, 'assets', 'images'), { recursive: true });
  await writeFile(join(product, 'pages', 'start', 'layouts-round-1', 'a.json'), '{}');
  await writeFile(join(product, 'start', 'chat.json'), '[{"kind":"user","id":"1","text":"hi"}]');
  await writeFile(join(product, 'start', 'agent-sessions.json'), '{"[\\"claude\\",\\"\\",\\"startseite\\"]":"x"}');
  await writeFile(join(product, 'comments', 'c.json'), '{}');
  await writeFile(join(product, 'assets', 'images.json'), '{}');
  await writeFile(join(product, 'assets', 'images', 'a.png'), 'x');
  await writeFile(
    join(product, 'start', 'adopted.json'),
    JSON.stringify({ richtung: 1, logo: 1, farben: 1, schrift: 1, abstaende: 1, icons: 1, startseite: 1 }),
  );

  return { dir, from };
}

const filesOf = async (root) =>
  (await readdir(root, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1))
    .sort();

test('the seeded project opens at the Startseite before its first round and never writes the source', async (t) => {
  const { dir, from } = await sourceWithLaterWork();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const before = await filesOf(from);
  const to = join(dir, 'test-5');

  assert.deepEqual(await seedTest({ from, to }), ['tomflix']);
  assert.deepEqual(await filesOf(from), before);

  const product = join(to, ...RELATIVE);
  const files = await filesOf(product);
  for (const left of ['start/chat.json', 'start/agent-sessions.json']) assert.ok(!files.includes(left));
  assert.ok(!files.some((file) => /^(pages|comments|parts)\//u.test(file) || file.startsWith('assets/images')));
  assert.deepEqual(
    files.filter((file) => file.startsWith('foundations/')),
    ['foundations/logo/logo.json'],
  );
  assert.ok(!files.some((file) => file === 'start/direction.json' || file.startsWith('assets/icons/')));
  assert.ok(!files.some((file) => /^start\/(?!logo-).*round-\d/u.test(file)));
  assert.deepEqual(JSON.parse(await readFile(join(product, 'start/adopted.json'), 'utf8')), { logo: 1 });
  for (const kept of ['start/brief.json', 'start/logo-round-1.json', 'assets/logo.svg']) {
    assert.ok(files.includes(kept), kept);
  }
  assert.ok(files.some((file) => file.startsWith('data/')));

  assert.equal(await stepOf(product), 'startseite');
  const state = await startStateOf(product, { pageId: 'start' });
  assert.equal(state.step, 'startseite');
  assert.deepEqual(state.layoutRounds, []);
  assert.equal(state.page, null);
  assert.deepEqual(state.pages, []);
  assert.deepEqual(state.errors, []);
  assert.ok(state.logo);
  for (const later of ['adopted', 'colors', 'typography', 'spacing', 'icons']) assert.equal(state[later], null, later);

  assert.deepEqual(await readChatLog(chatLogPathOf(product)), []);
  const turn = freshStepTurnOf(product, 'startseite', 'Los');
  for (const file of ['start/brief.json', 'assets/logo.svg']) {
    assert.ok(turn.includes(file), `the first Startseite turn names ${file}`);
  }
  assert.doesNotMatch(turn, /direction\.json|colors\.json/u);
  assert.ok(turn.includes('Datensatz data/'));
});

test('an existing target is refused and left alone', async (t) => {
  const { dir, from } = await sourceWithLaterWork();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const to = join(dir, 'test-5');
  await mkdir(to);
  await assert.rejects(seedTest({ from, to }), /gibt es schon/u);
  assert.ok(!existsSync(join(to, '.ethlete')));
});
