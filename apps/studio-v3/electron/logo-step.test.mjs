import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { explorerOf } from '../src/app/explorer-tree.ts';
import { roundsLayoutOf } from '../src/app/canvas-layout.ts';
import { layoutCanvasOf, logoCanvasOf } from '../src/app/logo-canvas.ts';
import { sessionStepFor } from './agent-session.mjs';
import { GUIDE_STEPS } from './questions.mjs';
import { adoptOption } from './adopt.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';
import { startStateOf, stepOf } from './product-state.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-logo-step-'));
const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

after(() => rmSync(project, { recursive: true, force: true }));

const copyLogoRound = (start) => {
  copyFileSync(fixture('logo-round-1.json'), join(start, 'logo-round-1.json'));
  for (const id of ['a', 'b', 'c']) copyFileSync(fixture('logo-round-1-a.svg'), join(start, `logo-round-1-${id}.svg`));
};

const productAfterRichtung = async (name) => {
  const folder = join(project, name);
  mkdirSync(join(folder, 'start'), { recursive: true });
  writeFileSync(join(folder, 'product.json'), JSON.stringify({ name }));
  writeFileSync(join(folder, 'start', 'questions.json'), '{ "step": "richtung", "questions": [] }');
  copyFileSync(fixture('round-1.json'), join(folder, 'start', 'round-1.json'));
  await adoptOption(folder, { step: 'richtung', round: 1, id: 'a' });

  return folder;
};

test('the guided start asks for the logo right after Richtung', async () => {
  assert.deepEqual(GUIDE_STEPS, [
    'start',
    'fragen',
    'richtung',
    'logo',
    'farben',
    'schrift',
    'abstaende',
    'icons',
    'startseite',
  ]);
  const folder = await productAfterRichtung('reihenfolge');
  assert.equal(await stepOf(folder), 'logo');
  assert.equal(sessionStepFor('logo', 'farben'), 'logo');

  copyLogoRound(join(folder, 'start'));
  await adoptOption(folder, { step: 'logo', round: 1, id: 'a' });
  assert.equal(await stepOf(folder), 'farben');
  assert.equal((await startStateOf(folder)).step, 'farben');

  const foundations = explorerOf(await stepOf(folder), await startStateOf(folder))[1].nodes;
  assert.deepEqual(
    foundations.map((node) => [node.step, node.state]),
    [
      ['logo', 'done'],
      ['farben', 'running'],
      ['schrift', 'open'],
      ['abstaende', 'open'],
      ['icons', 'open'],
    ],
  );
});

test('before Farben exists the logo screen draws each logo on the direction colours and fonts', async () => {
  const folder = await productAfterRichtung('ohne-farben');
  copyLogoRound(join(folder, 'start'));

  const state = await startStateOf(folder);
  const canvas = logoCanvasOf(state, state.adopted);

  assert.deepEqual(state.errors, []);
  assert.equal(state.colors, null);
  assert.deepEqual(
    canvas.rounds.map((round) => round.options.map((option) => option.id)),
    [['a', 'b', 'c']],
  );
  for (const option of canvas.rounds[0].options) {
    assert.match(option.logo, /^<svg /);
    assert.equal(option.direction, state.adopted);
    assert.equal(option.palette, null);
    assert.equal(option.typography, null);
    assert.equal(option.icons, null);
  }
  assert.equal(canvas.current.id, state.adopted.id);
  assert.equal(canvas.adoptedRound, null);
});

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail('timed out');
};

test('a fake agent run goes Richtung → Logo → Farben and reads the adopted logo for the colours', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-logo-run-'));
  const bin = join(dir, 'bin');
  const runProject = join(dir, 'project');
  const folder = join(runProject, '.ethlete', 'design', 'frischling');
  const start = join(folder, 'start');
  const turnsLog = join(dir, 'turns.jsonl');
  await mkdir(bin);
  await mkdir(start, { recursive: true });
  await writeFile(join(folder, 'product.json'), '{ "name": "Frischling" }');
  await writeFile(join(start, 'questions.json'), '{ "step": "richtung", "questions": [] }');
  await writeFile(join(start, 'brief.json'), '{ "idea": "Zahnpasta" }');
  copyFileSync(fixture('round-1.json'), join(start, 'round-1.json'));
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { appendFileSync, copyFileSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const start = ${JSON.stringify(start)};
const fixture = (name) => join(${JSON.stringify(fileURLToPath(new URL('./fixtures/', import.meta.url)))}, name);
process.stdin.on('data', (chunk) => {
  const text = JSON.parse(chunk.toString().trim()).message.content;
  appendFileSync(${JSON.stringify(turnsLog)}, JSON.stringify({ text }) + '\\n');
  if (text.startsWith('Schritt Logo.')) {
    for (const id of ['a', 'b', 'c']) copyFileSync(fixture('logo-round-1-a.svg'), join(start, 'logo-round-1-' + id + '.svg'));
    copyFileSync(fixture('logo-round-1.json'), join(start, 'logo-round-1.json'));
  }
  if (text.startsWith('Schritt Farben.')) copyFileSync(fixture('colors-round-1.json'), join(start, 'colors-round-1.json'));
  process.stdout.write(readFileSync(fixture('agent-reply.jsonl'), 'utf8'));
});
setInterval(() => undefined, 1000);
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { project: process.env.STUDIO_V3_PROJECT };
  // Never restored: a turn queued before stop() can still spawn `claude` after the test ends.
  process.env.PATH = `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`;
  process.env.STUDIO_V3_PROJECT = runProject;
  const turns = async () => completeJsonlLines(await readFile(turnsLog, 'utf8').catch(() => ''));
  const handlers = new Map();
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => dir },
    window: { isDestroyed: () => false, webContents: { on: () => undefined, send: () => undefined } },
  });
  const call = (name, request) => handlers.get(name)({}, request);
  const request = { key: 'frischling', productId: 'frischling' };

  try {
    await call('option:adopt', {
      ...request,
      step: 'richtung',
      round: 1,
      id: 'a',
      text: 'Richtung „Klar“ übernommen.',
    });
    await until(async () => (await turns()).length === 1);
    assert.equal(await stepOf(folder), 'logo');
    await until(async () => (await startStateOf(folder)).logoRounds.length === 1);
    const atLogo = await startStateOf(folder);
    assert.deepEqual(atLogo.errors, []);
    assert.match(atLogo.logoSvgs['1:a'], /^<svg /);

    await call('option:adopt', { ...request, step: 'logo', round: 1, id: 'a', text: 'Logo „Blatt“ übernommen.' });
    await until(async () => (await turns()).length === 2);
    assert.equal(await stepOf(folder), 'farben');
    await until(async () => (await startStateOf(folder)).colorRounds.length === 1);

    const [logo, farben] = await turns();
    assert.match(logo.text, /^Schritt Logo\./);
    assert.match(farben.text, /^Schritt Farben\./);
    assert.match(farben.text, /^- foundations\/logo\/logo\.json: \{/m, 'the step message carries the adopted logo');
    assert.match(farben.text, /^- assets\/logo\.svg: <svg/m);
    assert.doesNotMatch(farben.text, /foundations\/colors/);
  } finally {
    stop();
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
    await rm(dir, { recursive: true, force: true });
  }
});

test('the Startseite before its first round shows no board as "Aktuell"', async () => {
  const folder = join(project, 'startseite-before-round');
  cpSync(fixture('b1943-startseite-before-round'), folder, { recursive: true });

  const state = await startStateOf(folder);
  assert.equal(await stepOf(folder), 'startseite');
  assert.deepEqual(state.layoutRounds, []);

  const canvas = layoutCanvasOf(state, state.adopted);
  assert.deepEqual(canvas.rounds, []);
  assert.equal(canvas.current, null);
  assert.equal(canvas.adoptedRound, null);
  assert.equal(roundsLayoutOf({ ...canvas, expanded: new Set() }).rows.length, 0);
});
