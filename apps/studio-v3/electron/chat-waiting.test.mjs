import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { writeFiles } from './fixtures/section-pick.mjs';
import { firstPageFiles } from './fixtures/first-page-look.mjs';
import { fileURLToPath } from 'node:url';
import { readComments } from './comments.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const reply = fileURLToPath(new URL('./fixtures/agent-reply.jsonl', import.meta.url));
const key = 'produkt-a';

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail('timed out');
};

const openStudio = (dir) => {
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => dir },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_channel, event) => events.push(event) },
    },
  });

  return {
    call: (name, request) =>
      handlers.get(name)({}, Array.isArray(request) ? request : { key, productId: key, ...request }),
    events,
    stop,
  };
};

/** A product whose agent holds its first turn open until `end()` or `die()`; `heard()` is all that the agents were sent. */
const setUp = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-waiting-'));
  const project = join(dir, 'project');
  const folder = join(project, '.ethlete', 'design', key);
  const [bin, log, ending, dying] = ['bin', 'stdin.log', 'ending', 'dying'].map((name) => join(dir, name));
  await mkdir(bin);
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  await writeFile(join(folder, 'start', 'questions.json'), '{ "step": "farben", "questions": [] }');
  await writeFiles(folder, firstPageFiles());
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { appendFileSync, existsSync, readFileSync } = require('node:fs');
if (process.env.FAKE_CLAUDE_UNKNOWN && process.argv.includes('--resume')) {
  process.stderr.write('No conversation found with session ID: x\\n');
  process.exit(1);
}
let open = 0;
process.stdin.on('data', (chunk) => {
  appendFileSync(${JSON.stringify(log)}, chunk);
  open++;
});
setInterval(() => {
  if (!open) return;
  if (existsSync(${JSON.stringify(ending)})) {
    open--;
    process.stdout.write(readFileSync(${JSON.stringify(reply)}, 'utf8'));
  } else if (existsSync(${JSON.stringify(dying)})) {
    require('node:fs').rmSync(${JSON.stringify(dying)});
    process.exit(1);
  }
}, 20);
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${bin}:${previous.path}`;
  process.env.STUDIO_V3_PROJECT = project;
  const studio = openStudio(dir);
  t.after(async () => {
    await studio.stop();
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
    await rm(dir, { recursive: true, maxRetries: 5 });
  });
  const heard = () => readFile(log, 'utf8').catch(() => '');
  const lines = async () =>
    JSON.parse(await readFile(join(folder, 'start', 'chat.json'), 'utf8')).filter(({ kind }) => kind === 'user');
  await studio.call('chat:send', { text: 'Fang an', step: 'farben' });
  await until(async () => (await heard()).includes('Fang an'));

  return { dir, folder, studio, heard, lines, end: () => writeFile(ending, ''), die: () => writeFile(dying, '') };
};

const addPin = async ({ studio, folder }) => {
  await studio.call('comment:add', {
    comment: { step: 'logo', round: 1, option: 'a', optionName: 'Ruhig', x: 10, y: 20, text: 'Hier mehr Luft' },
  });
  const [pin] = (await readComments(folder)).comments;

  return pin.id;
};

const seen = ({ text, waits, comments }) => [text, waits ?? false, comments?.map((comment) => comment.text) ?? []];
const steps = { 'the same step': 'farben', 'another step': 'logo' };

for (const [name, step] of Object.entries(steps)) {
  test(`what is sent on ${name} while a turn is open is in the chat before a pin counts as sent, and after a close`, async (t) => {
    const setup = await setUp(t);
    const { dir, folder, studio, heard, lines } = setup;
    const id = await addPin(setup);
    const sending = [studio.call('chat:send', { text: 'Bitte so', step, commentIds: [id] })];
    await until(async () => (await readComments(folder)).comments[0].sentAt !== null);
    const atMark = await lines();
    sending.push(studio.call('chat:send', { text: 'Und ruhiger', step }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    await studio.stop();
    await Promise.all(sending);

    assert.deepEqual(atMark.map(seen).at(-1), ['Bitte so', true, ['Hier mehr Luft']]);
    assert.equal((await heard()).includes('Hier mehr Luft'), false);

    const reopened = openStudio(dir);
    try {
      await reopened.call('product:watch', {});
      const { items } = reopened.events.find(({ type }) => type === 'history');
      assert.deepEqual(items.filter(({ kind }) => kind === 'user').map(seen), [
        ['Fang an', false, []],
        ['Bitte so', true, ['Hier mehr Luft']],
        ['Und ruhiger', true, []],
      ]);
    } finally {
      await reopened.stop();
    }
  });

  test(`a message that waited on ${name} reaches the agent once when the open turn ends`, async (t) => {
    const setup = await setUp(t);
    const { studio, heard, lines } = setup;
    const id = await addPin(setup);
    const sending = studio.call('chat:send', { text: 'Bitte so', step, commentIds: [id] });
    await new Promise((resolve) => setTimeout(resolve, 200));
    await setup.end();
    await sending;
    await until(async () => (await heard()).includes('Hier mehr Luft'));

    assert.equal((await heard()).split('Hier mehr Luft').length, 2);
    await until(async () => !(await lines()).some(({ waits }) => waits));
    assert.deepEqual((await lines()).map(seen), [
      ['Fang an', false, []],
      ['Bitte so', false, ['Hier mehr Luft']],
    ]);
  });
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

for (const [name, step] of Object.entries(steps)) {
  test(`what waited on ${name} when Studio closed reaches the agent once, before the next message`, async (t) => {
    const setup = await setUp(t);
    const { dir, folder, studio, heard, lines } = setup;
    const id = await addPin(setup);
    await writeFile(join(dir, 'laden.png'), PNG);
    const { pictures: pasted } = await studio.call('pictures:hold', [
      { name: 'image.png', bytes: new Uint8Array(PNG) },
    ]);
    const sending = [
      studio.call('chat:send', {
        text: 'Ein Video',
        lead: 'Stattdessen:',
        context: 'Startseite › Anfang',
        contextSection: 'anfang',
        step,
        commentIds: [id],
        picked: [{ path: join(dir, 'laden.png'), name: 'laden.png' }, ...pasted],
      }),
      studio.call('chat:send', { text: 'Und ruhiger', step }),
    ];
    await until(async () => (await lines()).length === 3);
    await studio.stop();
    await Promise.all(sending);
    await setup.end();
    const before = await heard();

    const second = openStudio(dir);
    try {
      await second.call('product:watch', {});
      await new Promise((resolve) => setTimeout(resolve, 300));
      assert.equal(await heard(), before, 'opening starts no turn');

      const waited = (await lines()).filter(({ waits }) => waits).map((line) => line.id);
      await second.call('chat:send', { text: 'Weiter bitte', step });
      await until(async () => (await heard()).includes('Weiter bitte'));
      const text = (await heard()).slice(before.length);
      const parts = [
        'Gezeigt in Studio: Startseite › Anfang (Abschnitt anfang).',
        'Stattdessen: Ein Video',
        'Hier mehr Luft',
        'assets/images/laden.png',
        join(folder, 'start', 'pictures', pasted[0].name),
        'Und ruhiger',
        'Weiter bitte',
      ];
      const places = parts.map((part) => text.indexOf(part));
      assert.ok(!places.includes(-1), `${parts[places.indexOf(-1)]} is missing`);
      assert.deepEqual(
        places,
        places.toSorted((a, b) => a - b),
      );
      for (const part of parts) assert.equal(text.split(part).length, 2, part);
      await until(async () => !(await lines()).some(({ waits }) => waits));
      const delivered = second.events.filter(({ type }) => type === 'delivered').flatMap(({ ids }) => ids);
      assert.deepEqual(delivered.slice(0, 2), waited);
    } finally {
      await second.stop();
    }

    const third = openStudio(dir);
    try {
      await third.call('product:watch', {});
      await third.call('chat:send', { text: 'Danke', step });
      await until(async () => (await heard()).includes('Danke'));
      assert.equal((await heard()).split('Und ruhiger').length, 2);
      assert.equal((await heard()).split('Ein Video').length, 2);
    } finally {
      await third.stop();
    }
  });
}

test('what waited for an agent that died goes out once with the next message, as the error line says', async (t) => {
  const setup = await setUp(t);
  const { studio, heard, lines } = setup;
  const id = await addPin(setup);
  await studio.call('chat:send', { text: 'Bitte so', step: 'farben', commentIds: [id] });
  await setup.die();
  await until(() => studio.events.some(({ type }) => type === 'error'));
  assert.match(
    studio.events.find(({ type }) => type === 'error').text,
    / Wartende Nachrichten gehen mit deiner nächsten Nachricht mit\.$/,
  );
  assert.equal((await heard()).includes('Bitte so'), false);
  assert.deepEqual((await lines()).map(seen), [
    ['Fang an', false, []],
    ['Bitte so', true, ['Hier mehr Luft']],
  ]);
  await setup.end();
  const before = await heard();
  await studio.call('chat:send', { text: 'Weiter bitte', step: 'farben' });
  await until(async () => (await heard()).includes('Weiter bitte'));

  const text = (await heard()).slice(before.length);
  const places = ['Bitte so', 'Hier mehr Luft', 'Weiter bitte'].map((part) => text.indexOf(part));
  assert.ok(!places.includes(-1), text);
  assert.deepEqual(
    places,
    places.toSorted((a, b) => a - b),
  );
  await until(async () => !(await lines()).some(({ waits }) => waits));
  await studio.call('chat:send', { text: 'Danke', step: 'farben' });
  await until(async () => (await heard()).includes('Danke'));
  assert.equal((await heard()).split('Hier mehr Luft').length, 2);
});

test('without a product the error line says that what waited did not arrive, and the next message goes alone', async (t) => {
  const setup = await setUp(t);
  const { dir, studio, heard } = setup;
  const send = (text) => studio.call('chat:send', { key: 'neu', productId: null, text, step: 'farben' });
  await setup.end();
  await until(() => studio.events.some(({ type, busy }) => type === 'busy' && !busy));
  await rm(join(dir, 'ending'));
  await send('Etwas Neues');
  await until(async () => (await heard()).includes('Etwas Neues'));
  await send('Bitte so');
  await setup.die();
  await until(() => studio.events.some(({ type }) => type === 'error'));
  assert.match(studio.events.find(({ type }) => type === 'error').text, / Wartende Nachrichten kamen nicht an\.$/);
  await setup.end();
  await send('Weiter bitte');
  await until(async () => (await heard()).includes('Weiter bitte'));
  assert.equal((await heard()).includes('Bitte so'), false);
});

test('a message that never arrived is not sent after a later one that did', async (t) => {
  const setup = await setUp(t);
  const { dir, folder, studio, heard } = setup;
  await studio.stop();
  await setup.end();
  const log = join(folder, 'start', 'chat.json');
  const [first] = JSON.parse(await readFile(log, 'utf8'));
  const missed = { kind: 'user', id: 'missed', text: 'Bitte so', waits: true };
  await writeFile(log, JSON.stringify([first, missed, { kind: 'user', id: 'later', text: 'Doch anders' }]));

  const reopened = openStudio(dir);
  try {
    await reopened.call('product:watch', {});
    await reopened.call('chat:send', { text: 'Weiter bitte', step: 'farben' });
    await until(async () => (await heard()).includes('Weiter bitte'));
    assert.equal((await heard()).includes('Bitte so'), false);
  } finally {
    await reopened.stop();
  }
});

test('an agent that lost its session hears what waited once, not again in the summary of the chat', async (t) => {
  const setup = await setUp(t);
  const { dir, studio, heard, lines } = setup;
  const sending = studio.call('chat:send', { text: 'Bitte so', step: 'farben' });
  await until(async () => (await lines()).length === 2);
  await studio.stop();
  await sending;
  await setup.end();
  const before = await heard();

  process.env.FAKE_CLAUDE_UNKNOWN = '1';
  const reopened = openStudio(dir);
  try {
    await reopened.call('product:watch', {});
    await reopened.call('chat:send', { text: 'Weiter bitte', step: 'farben' });
    await until(async () => (await heard()).includes('Weiter bitte'));
    const text = (await heard()).slice(before.length);
    assert.match(text, /Person: Fang an/);
    assert.equal(text.split('Bitte so').length, 2);
  } finally {
    delete process.env.FAKE_CLAUDE_UNKNOWN;
    await reopened.stop();
  }
});
