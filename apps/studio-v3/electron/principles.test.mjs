import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptPrinciple, removePrinciple } from './adopt.mjs';
import { writeAtomic } from './atomic-write.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { workerPromptOf } from './layout-fan-out.mjs';
import { principlesFactOf } from './agent-session.mjs';
import { questionSetOf } from './questions.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const SEVEN = Array.from({ length: 7 }, (_, index) => `Grundsatz Nummer ${index + 1}.`);

const principleQuestion = (id, text, extra = {}) => ({
  id,
  text: `Als Grundsatz merken: „${text}“?`,
  choice: 'single',
  options: [
    { id: 'ja', label: 'Ja' },
    { id: 'nein', label: 'Nein' },
  ],
  principle: { text, ...extra },
});

const productWith = async (brief) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-principles-'));
  const folder = join(dir, 'product');
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'start', 'brief.json'), JSON.stringify(brief));

  return { dir, folder, brief: async () => JSON.parse(await readFile(join(folder, 'start', 'brief.json'), 'utf8')) };
};

test('an 8th principle is refused, a full list takes one only in place of an old one', async () => {
  const { dir, folder, brief } = await productWith({ idea: 'Kino', principles: SEVEN });
  try {
    await assert.rejects(adoptPrinciple(folder, { text: 'Immer gläsern.' }), /Grundsätze sind voll \(höchstens 7\)/);
    await adoptPrinciple(folder, { text: 'Immer gläsern.', replaces: 2 });
    assert.equal((await brief()).principles[1], 'Immer gläsern.');
    assert.equal((await brief()).principles.length, 7);
    await assert.rejects(adoptPrinciple(folder, { text: 'Hell. Und ruhig.', replaces: 1 }), /genau ein Satz/);
    await assert.rejects(adoptPrinciple(folder, { text: '  ' }), /braucht einen Text/);
    await removePrinciple(folder, 'Immer gläsern.');
    assert.deepEqual(
      (await brief()).principles,
      SEVEN.filter((_, index) => index !== 1),
    );
    assert.equal((await brief()).idea, 'Kino');
  } finally {
    await rm(dir, { recursive: true });
  }
});

test('a principle question needs ja and nein, and a full list makes the agent name the one that goes', () => {
  const text = (questions) => JSON.stringify({ step: 'farben', questions });
  const set = questionSetOf(text([principleQuestion('g1', 'Immer gläsern.')]));
  assert.deepEqual(set.questions[0].principle, { text: 'Immer gläsern.' });
  assert.equal(set.questions[0].freeText, false);
  assert.throws(
    () => questionSetOf(text([principleQuestion('g1', 'Immer gläsern.')]), { principles: SEVEN }),
    /Grundsätze sind voll/,
  );
  assert.doesNotThrow(() =>
    questionSetOf(text([principleQuestion('g1', 'Immer gläsern.', { replaces: 3 })]), { principles: SEVEN }),
  );
  assert.throws(
    () => questionSetOf(text([{ ...principleQuestion('g1', 'Immer gläsern.'), options: [{ id: 'ok', label: 'Ok' }] }])),
    /genau "ja" und "nein"/,
  );
});

test('every layout worker gets the principles line and judges its shot against it', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-v3-worker-principles-'));
  try {
    const variant = { id: 'a', name: 'Bühne', direction: 'Für Paare am Abend.' };
    const line = 'Grundsätze der Person (gelten für alles, was du zeichnest): 1. Immer gläsern.';
    assert.ok(!workerPromptOf(variant, [variant], folder).includes('Grundsätze'));
    await mkdir(join(folder, 'start'));
    await writeFile(
      join(folder, 'start', 'brief.json'),
      JSON.stringify({ idea: 'Filme', principles: ['Immer gläsern.'] }),
    );
    assert.ok(workerPromptOf(variant, [variant], folder).includes(line));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('a principle the person confirmed reaches the next fresh session, one they declined never does', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-principles-'));
  const bin = join(dir, 'bin');
  const project = join(dir, 'project');
  const folder = join(project, '.ethlete', 'design', 'kino');
  const turnsLog = join(dir, 'turns.jsonl');
  await mkdir(bin);
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'product.json'), '{ "name": "Kino" }');
  await writeFile(join(folder, 'start', 'brief.json'), '{ "idea": "Filme streamen" }');
  await copyFile(fixture('logo-round-1.json'), join(folder, 'start', 'logo-round-1.json'));
  for (const id of ['a', 'b', 'c'])
    for (const size of ['', '-small'])
      await copyFile(fixture(`logo-round-1-a${size}.svg`), join(folder, 'start', `logo-round-1-${id}${size}.svg`));
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs');
process.stdin.on('data', (chunk) => {
  const text = JSON.parse(chunk.toString().trim()).message.content;
  appendFileSync(${JSON.stringify(turnsLog)}, JSON.stringify({ pid: process.pid, text }) + '\\n');
  process.stdout.write(readFileSync(${JSON.stringify(fixture('agent-reply.jsonl'))}, 'utf8'));
});
setInterval(() => undefined, 1000);
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${bin}:${previous.path}`;
  process.env.STUDIO_V3_PROJECT = project;
  const turns = async () => completeJsonlLines(await readFile(turnsLog, 'utf8').catch(() => ''));
  const until = async (check) => {
    for (let tries = 0; tries < 200; tries++) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.fail('timed out');
  };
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
  const call = (name, request) => handlers.get(name)({}, request);
  const request = { key: 'kino', productId: 'kino' };
  const ask = (question) =>
    writeAtomic(join(folder, 'start', 'questions.json'), JSON.stringify({ step: 'logo', questions: [question] }));
  const idle = () => events.some((event) => event.type === 'busy' && event.busy === false);

  try {
    await ask(principleQuestion('g-glas', 'Der Look bleibt gläsern und modern.'));
    await call('chat:answer', { ...request, answers: { 'g-glas': ['ja'] }, text: 'Als Grundsatz merken? Ja' });
    await until(async () => (await turns()).length === 1);
    await until(idle);
    await ask(principleQuestion('g-bunt', 'Alles wird knallbunt.'));
    await call('chat:answer', { ...request, answers: { 'g-bunt': ['nein'] }, text: 'Als Grundsatz merken? Nein' });
    await until(async () => (await turns()).length === 2);
    await call('option:adopt', {
      ...request,
      step: 'logo',
      round: 1,
      id: 'a',
      text: 'Logo „Blatt und Name“ übernommen.',
    });
    await until(async () => (await turns()).length === 3);

    const next = (await turns())[2];
    assert.match(next.text, /^Schritt Startseite\./);
    assert.match(
      next.text,
      /\n- Grundsätze der Person \(gelten für alles, was du zeichnest\): 1\. Der Look bleibt gläsern und modern\.\n/,
    );
    assert.ok(!next.text.includes('knallbunt'), 'a declined principle stays out');
    assert.match(next.text, /- start\/brief\.json: \{"idea":"Filme streamen"\}\n/, 'the brief line carries it once');
    assert.equal(principlesFactOf(folder), next.text.match(/- (Grundsätze der Person.*)\n/)[1]);
  } finally {
    await stop();
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
    await rm(dir, { recursive: true });
  }
});
