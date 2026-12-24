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
  for (const id of ['a', 'b', 'c']) {
    copyFileSync(fixture('logo-round-1-a.svg'), join(start, `logo-round-1-${id}.svg`));
    copyFileSync(fixture('logo-round-1-a-small.svg'), join(start, `logo-round-1-${id}-small.svg`));
  }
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

  const groups = explorerOf(await stepOf(folder), await startStateOf(folder));
  const foundations = groups.find((group) => group.id === 'foundations').nodes;
  assert.deepEqual(
    foundations.map((node) => [node.step, node.state]),
    [
      ['richtung', 'done'],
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
  assert.equal(canvas.current, null);
  assert.equal(canvas.adoptedRound, null);
});

test('a pick writes the drawings of the logo and removes those the new one does not have', async () => {
  const folder = await productAfterRichtung('zeichnungen');
  const start = join(folder, 'start');
  copyLogoRound(start);
  copyFileSync(fixture('logo-round-1-a.svg'), join(start, 'logo-round-1-a-inverse.svg'));
  const asset = (name) => readFile(join(folder, 'assets', name), 'utf8').catch(() => null);

  const drawn = await startStateOf(folder);
  assert.deepEqual(drawn.errors, []);
  assert.deepEqual(Object.keys(drawn.logoSvgs).sort(), [
    '1:a',
    '1:a:inverse',
    '1:a:small',
    '1:b',
    '1:b:small',
    '1:c',
    '1:c:small',
  ]);

  await adoptOption(folder, { step: 'logo', round: 1, id: 'a' });
  const first = await startStateOf(folder);
  assert.equal(first.logo.small, 'logo-small.svg');
  assert.equal(first.logo.inverse, 'logo-inverse.svg');
  assert.match(await asset('logo-small.svg'), /^<svg /);
  assert.equal(first.logoSvgs['adopted:small'], drawn.logoSvgs['1:a:small']);
  assert.equal(first.logoSvgs['adopted:inverse'], drawn.logoSvgs['1:a:inverse']);

  await adoptOption(folder, { step: 'logo', round: 1, id: 'b' });
  const second = await startStateOf(folder);
  assert.ok(!('inverse' in second.logo));
  assert.equal(await asset('logo-inverse.svg'), null);
  assert.equal(second.logoSvgs['adopted:inverse'], undefined);
  assert.deepEqual(second.errors, []);
});

test('a missing small drawing is reported for an open round, and an adopted logo without one loads', async () => {
  const folder = await productAfterRichtung('ohne-small');
  const start = join(folder, 'start');
  copyLogoRound(start);
  rmSync(join(start, 'logo-round-1-b-small.svg'));

  assert.deepEqual((await startStateOf(folder)).errors, ['start/logo-round-1-b-small.svg fehlt']);

  await adoptOption(folder, { step: 'logo', round: 1, id: 'b' });
  const state = await startStateOf(folder);
  assert.deepEqual(state.errors, []);
  assert.equal(state.logo.id, 'b');
  assert.ok(!('small' in state.logo));
  assert.match(state.logoSvgs.adopted, /^<svg /);
  assert.equal(state.logoSvgs['adopted:small'], undefined);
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
    for (const id of ['a', 'b', 'c']) {
      copyFileSync(fixture('logo-round-1-a.svg'), join(start, 'logo-round-1-' + id + '.svg'));
      copyFileSync(fixture('logo-round-1-a-small.svg'), join(start, 'logo-round-1-' + id + '-small.svg'));
    }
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
    assert.match(farben.text, /^- assets\/logo-small\.svg: <svg/m);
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
