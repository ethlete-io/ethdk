import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { readChatLog } from './chat-log.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const ask = (when, page, text = 'Hast du passende Bilder?') => ({
  when,
  say: 'Für den Entwurf fehlen noch Bilder.',
  files: { 'start/questions.json': JSON.stringify({ step: 'startseite', picturesFor: page, text }) },
});
const skip = 'Ohne Bilder weiter';
const ready = 'Bereit für den Entwurf.';

const setup = async (t, id, { hasPictures = false, further = false, round = [] } = {}) => {
  const project = await mkdtemp(join(here, '.picture-question-'));
  const folder = join(project, '.ethlete', 'design', id);
  const bin = join(project, 'bin');
  const log = join(project, 'turns.log');
  const file = join(project, 'auswahl.png');
  const events = [];
  const keys = ['PATH', 'STUDIO_V3_PROJECT', 'STUDIO_V3_RECORD'];
  const previous = keys.map((key) => [key, process.env[key]]);
  let stop;
  t.after(async () => {
    await stop?.();
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(project, { recursive: true, force: true });
  });
  await cp(join(here, 'fixtures', 'split-pages', id), folder, { recursive: true });
  if (!further) await rm(join(folder, 'pages'), { recursive: true });
  if (!hasPictures) await rm(join(folder, 'assets/images'), { recursive: true, force: true });
  if (hasPictures) {
    await mkdir(join(folder, 'assets/images'), { recursive: true });
    await writeFile(join(folder, 'assets/images/bestand.png'), png);
  }
  await mkdir(join(folder, 'start'), { recursive: true });
  for (const name of round) {
    await mkdir(join(folder, 'pages/start/layouts-round-1'), { recursive: true });
    await writeFile(
      join(folder, 'pages/start/layouts-round-1', name),
      name.endsWith('.json')
        ? JSON.stringify({ name: 'Eins', why: 'Weil.', recommended: true, page: { name: 'Start' } })
        : '<main data-section="eins"><h1>Eins</h1></main>',
    );
  }
  await writeFile(join(folder, 'start/questions.json'), JSON.stringify({ step: 'startseite', questions: [] }));
  await writeFile(file, png);
  await mkdir(bin);
  const entries = [
    ask('Erster Entwurf.', 'start'),
    ask('Noch ein Hinweis.', 'start', 'Kannst du Bilder ergänzen?'),
    ask('Mehr über ein Stück erfahren.', 'details'),
    ask('Ergänzung zu Details.', 'details', 'Gibt es noch Bilder?'),
    ask('Noch mehr entdecken.', 'weiteres'),
    { when: 'Der Entwurf braucht keine Bilder.', say: ready },
    { when: skip, say: ready },
    { when: 'Mit Bildern weiter', say: ready },
  ];
  await writeFile(
    join(bin, 'claude'),
    `#!${process.execPath}
const { appendFileSync, writeFileSync } = require('node:fs');
const { createInterface } = require('node:readline');
const entries = ${JSON.stringify(entries)};
let id = 0;
createInterface({ input: process.stdin }).on('line', (line) => {
  const text = JSON.parse(line).message.content;
  appendFileSync(${JSON.stringify(log)}, JSON.stringify(text) + '\\n');
  const { files = {}, say = 'Verstanden.' } = entries.find(({ when }) => text.includes(when)) ?? {};
  for (const [file, value] of Object.entries(files)) writeFileSync(file, value);
  process.stdout.write(JSON.stringify({
    type: 'assistant', message: { id: String(++id), content: [{ type: 'text', text: say }] },
  }) + '\\n');
  process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: say }) + '\\n');
});
`,
    { mode: 0o755 },
  );
  Object.assign(process.env, {
    PATH: `${bin}:${process.env.PATH}`,
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
  });
  const request = { key: id, productId: id, step: 'startseite' };
  const handlers = new Map();
  const call = (name, body) => handlers.get(name)({}, body);
  const open = async () => {
    stop = registerStudioIpc({
      ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
      app: { getPath: () => project },
      dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [file] }) },
      window: { isDestroyed: () => false, webContents: { send: (_name, event) => events.push(event) } },
    });
    await call('product:watch', request);
  };
  await open();
  const turn = async (handler, body) => {
    const from = events.length;
    await call(handler, { ...request, ...body });
    for (let tries = 0; tries < 200; tries++) {
      const received = events.slice(from);
      const error = received.find(({ type }) => type === 'error');
      assert.equal(error, undefined, error?.text);
      if (received.some(({ type, busy }) => type === 'busy' && !busy)) return;
      await delay(20);
    }
    assert.fail(JSON.stringify(events.slice(from).filter(({ type }) => type === 'error')));
  };

  return {
    events,
    cards: () => events.filter(({ type, set }) => type === 'questions' && set.questions.length),
    history: () => readChatLog(join(folder, 'start/chat.json')),
    turns: () => readFile(log, 'utf8'),
    file: (path) => readFile(join(folder, path)),
    send: (text) => turn('chat:send', { text }),
    answer: (page, value, text, picked = []) =>
      turn('chat:answer', { answers: { [`pictures:${page}`]: [value] }, text, picked, messageId: 'answer' }),
    pick: async () => call('pictures:read', await call('pictures:pick')),
    reopen: async () => {
      await stop();
      await open();
    },
  };
};

for (const id of ['tischlerei', 'lagerleitstand']) {
  test(`${id}: asks once, after idle, and skipping starts the draft turn immediately`, async (t) => {
    const studio = await setup(t, id);
    await studio.send('Erster Entwurf.');
    const [card] = studio.cards();
    assert.equal(card?.set.picturesFor, 'start');
    assert.deepEqual(
      card.set.questions[0].options.map(({ label }) => label),
      ['Mit Bildern weiter', skip],
    );
    const idle = studio.events.find(({ type, busy }) => type === 'busy' && !busy);
    assert.ok(studio.events.indexOf(idle) < studio.events.indexOf(card));
    await assert.rejects(studio.file('pages/start/layouts-round-1/a.html'), { code: 'ENOENT' });

    await studio.answer('start', 'skip', skip);
    assert.match(await studio.turns(), /Ohne Bilder weiter/u);
    assert.match(await studio.turns(), /Beschriftung|beschriftet/u);
    assert.ok(studio.events.some(({ type, text }) => type === 'text' && text === ready));
    await studio.reopen();
    await studio.send('Noch ein Hinweis.');
    assert.equal(studio.cards().length, 1);
    assert.deepEqual(
      (await studio.history()).filter(({ kind }) => kind === 'questions').map(({ answered }) => answered),
      [{ 'pictures:start': ['skip'] }],
    );
  });

  test(`${id}: drafts that all failed leave the first question open, an answered one stays answered`, async (t) => {
    const studio = await setup(t, id, { round: ['a.html', 'a.undrawn.json'] });
    await studio.send('Erster Entwurf.');
    assert.equal(studio.cards()[0]?.set.picturesFor, 'start');
    await studio.answer('start', 'skip', skip);
    await studio.send('Noch ein Hinweis.');
    assert.equal(studio.cards().length, 1);
  });

  test(`${id}: a round with one draft that stands suppresses the start-page question`, async (t) => {
    const studio = await setup(t, id, { round: ['a.html', 'a.undrawn.json', 'b.html', 'b.json'] });
    await studio.send('Erster Entwurf.');
    assert.equal(studio.cards().length, 0);
  });

  test(`${id}: an asset already in the product suppresses the start-page question`, async (t) => {
    const studio = await setup(t, id, { hasPictures: true });
    await studio.send('Erster Entwurf.');
    assert.equal(studio.cards().length, 0);
  });

  test(`${id}: a design that needs no pictures has no question`, async (t) => {
    const studio = await setup(t, id);
    await studio.send('Der Entwurf braucht keine Bilder.');
    assert.equal(studio.cards().length, 0);
    assert.ok(studio.events.some(({ type, text }) => type === 'text' && text === ready));
  });

  test(`${id}: an answer takes selected pictures to the agent, the product and chat history`, async (t) => {
    const studio = await setup(t, id);
    await studio.send('Erster Entwurf.');
    const { pictures } = await studio.pick();
    assert.equal(pictures.length, 1);
    await studio.answer('start', 'add', 'Mit Bildern weiter', pictures);
    assert.match(await studio.turns(), /assets\/images\/auswahl\.png/u);
    assert.deepEqual(await studio.file('assets/images/auswahl.png'), png);
    const [card] = (await studio.history()).filter(({ kind }) => kind === 'questions');
    assert.equal(card.pictures[0].file, 'assets/images/auswahl.png');
  });

  test(`${id}: each further page can ask once for new pictures even with existing assets`, async (t) => {
    const studio = await setup(t, id, { hasPictures: true, further: true });
    await studio.send('Mehr über ein Stück erfahren.');
    assert.equal(studio.cards()[0]?.set.picturesFor, 'details');
    await studio.answer('details', 'skip', skip);
    await studio.send('Ergänzung zu Details.');
    await studio.send('Noch mehr entdecken.');
    assert.deepEqual(
      studio.cards().map(({ set }) => set.picturesFor),
      ['details', 'weiteres'],
    );
  });
}
