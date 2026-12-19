import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { resumeKeyOf } from './agent-session.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

const openStudio = (project) => {
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => project },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_channel, event) => events.push(event) },
    },
  });

  return { call: (name, request) => handlers.get(name)({}, request), events, stop };
};

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail('timed out');
};

test('each step starts a fresh agent that reads the briefing, a round within a step resumes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-session-'));
  const bin = join(dir, 'bin');
  const project = join(dir, 'project');
  const folder = join(project, '.ethlete', 'design', 'frischling');
  const turnsLog = join(dir, 'turns.jsonl');
  await mkdir(bin);
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'product.json'), '{ "name": "Frischling" }');
  await writeFile(join(folder, 'start', 'questions.json'), '{ "step": "richtung", "questions": [] }');
  await writeFile(join(folder, 'start', 'brief.json'), '{ "idea": "Zahnpasta" }');
  await copyFile(fixture('round-1.json'), join(folder, 'start', 'round-1.json'));
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs');
const argv = process.argv.slice(2);
const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
process.stdin.on('data', (chunk) => {
  const text = JSON.parse(chunk.toString().trim()).message.content;
  appendFileSync(${JSON.stringify(turnsLog)}, JSON.stringify({ pid: process.pid, sessionId: flag('--session-id'), resume: flag('--resume'), text }) + '\\n');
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
  const idle = (studio) => studio.events.some((event) => event.type === 'busy' && event.busy === false);
  const request = { key: 'frischling', productId: 'frischling' };

  try {
    const first = openStudio(dir);
    try {
      await first.call('chat:send', { ...request, text: 'Daran weiterarbeiten: wärmer' });
      await until(async () => (await turns()).length === 1);
      await first.call('chat:send', { ...request, text: 'Noch etwas ruhiger' });
      await until(async () => (await turns()).length === 2);
    } finally {
      first.stop();
    }

    const second = openStudio(dir);
    try {
      await second.call('chat:send', { ...request, text: 'Mehr Weißraum' });
      await until(async () => (await turns()).length === 3);
      await until(() => idle(second));
      await second.call('option:adopt', {
        ...request,
        step: 'richtung',
        round: 1,
        id: 'a',
        text: 'Richtung „Klar“ übernommen.',
      });
      await until(async () => (await turns()).length === 4);
      await second.call('chat:send', {
        ...request,
        step: 'richtung',
        text: 'Daran weiterarbeiten: Richtung „Klar“ (aktueller Stand).',
      });
      await until(async () => (await turns()).length === 5);
      await second.call('chat:send', { ...request, step: 'farben', text: 'Weiter mit Logo' });
      await until(async () => (await turns()).length === 6);
      await second.call('option:adopt', {
        ...request,
        step: 'richtung',
        round: 1,
        id: 'a',
        text: 'Richtung „Klar“ erneut übernommen.',
      });
      await until(async () => (await turns()).length === 7);
    } finally {
      second.stop();
    }

    const [richtung, sameStep, reopened, logo, back, ahead, readopted] = await turns();
    assert.equal(back.resume, richtung.sessionId);
    assert.equal(back.text, 'Daran weiterarbeiten: Richtung „Klar“ (aktueller Stand).');
    assert.equal(ahead.resume, logo.sessionId);
    assert.equal(ahead.text, 'Weiter mit Logo');
    assert.equal(readopted.resume, richtung.sessionId);
    assert.equal(readopted.text, 'Richtung „Klar“ erneut übernommen.');
    assert.ok(richtung.sessionId);
    assert.match(richtung.text, /^Schritt Richtung\./);
    assert.match(richtung.text, /start\/brief\.json/);
    assert.match(richtung.text, /Daran weiterarbeiten: wärmer$/);

    assert.equal(sameStep.pid, richtung.pid);
    assert.equal(sameStep.text, 'Noch etwas ruhiger');

    assert.equal(reopened.resume, richtung.sessionId);
    assert.equal(reopened.text, 'Mehr Weißraum');

    assert.notEqual(logo.pid, reopened.pid);
    assert.equal(logo.resume, null);
    assert.ok(logo.sessionId && logo.sessionId !== richtung.sessionId);
    assert.match(logo.text, /^Schritt Logo\. Du startest in diesem Schritt neu, ohne den Chat der früheren Schritte\./);
    assert.match(logo.text, /Foundations: start\/brief\.json, start\/direction\.json\./);
    assert.match(logo.text, /Richtung „Klar“ übernommen\.$/);
    assert.deepEqual(JSON.parse(await readFile(join(folder, 'start', 'agent-sessions.json'), 'utf8')), {
      [resumeKeyOf({ step: 'richtung', settings: { cli: 'claude' } })]: richtung.sessionId,
      [resumeKeyOf({ step: 'logo', settings: { cli: 'claude' } })]: logo.sessionId,
    });

    const chat = JSON.parse(await readFile(join(folder, 'start', 'chat.json'), 'utf8'));
    assert.deepEqual(
      chat.filter((item) => !['agent', 'thinking'].includes(item.kind)).map((item) => [item.kind, item.text]),
      [
        ['user', 'Daran weiterarbeiten: wärmer'],
        ['user', 'Noch etwas ruhiger'],
        ['user', 'Mehr Weißraum'],
        ['event', 'Richtung „Klar“ übernommen.'],
        ['user', 'Daran weiterarbeiten: Richtung „Klar“ (aktueller Stand).'],
        ['user', 'Weiter mit Logo'],
        ['event', 'Richtung „Klar“ erneut übernommen.'],
      ],
    );
  } finally {
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
    await rm(dir, { recursive: true });
  }
});
