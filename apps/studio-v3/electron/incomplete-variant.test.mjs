import assert from 'node:assert/strict';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startStateOf } from './product-state.mjs';
import { checkTrackerOf, turnCheckOf } from './turn-check.mjs';

const fixture = fileURLToPath(new URL('./fixtures/tomflix-free-round/', import.meta.url));

const stateWith = async (change) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-incomplete-variant-'));
  const round = join(folder, 'pages', 'start', 'layouts-round-1');
  await cp(fixture, round, { recursive: true });
  await change(round);
  const state = await startStateOf(folder);
  await rm(folder, { recursive: true, force: true });

  return state;
};

const roundOf = (state) => state.layoutRounds[0];

test('a variant with its HTML but without its CSS file is reported with a German reason, also to the agent', async () => {
  const state = await stateWith((round) => rm(join(round, 'pille.css')));

  const line = state.errors.find((text) => text.includes('pille.css'));
  assert.match(line, /pille\.css ist ungültig: Die CSS-Datei fehlt/u);
  assert.ok(state.quietErrors.includes(line));
  assert.ok(roundOf(state));

  const { message, giveUp } = turnCheckOf({
    tracker: checkTrackerOf(),
    userTurn: 1,
    questionErrors: [],
    refusals: state.errors,
    quietRefusals: state.quietErrors,
    findings: [],
  });
  assert.match(message, /pille\.css ist ungültig: Die CSS-Datei fehlt/u);
  assert.deepEqual(giveUp, []);
});

test('a variant with CSS but no HTML file, or an empty HTML file, is reported too; an empty CSS file is fine', async () => {
  const missing = await stateWith((round) => rm(join(round, 'pille.html')));
  assert.ok(missing.errors.some((text) => /pille\.html ist ungültig: Die HTML-Datei fehlt oder ist leer/u.test(text)));

  const empty = await stateWith((round) => writeFile(join(round, 'pille.html'), '  \n'));
  assert.ok(empty.errors.some((text) => /pille\.html ist ungültig/u.test(text)));
  assert.ok(empty.quietErrors.some((text) => text.includes('pille.html')));

  const emptyCss = await stateWith((round) => writeFile(join(round, 'pille.css'), ''));
  assert.deepEqual(emptyCss.errors, []);
});

test('a complete round reports nothing', async () => {
  const state = await stateWith(() => undefined);

  assert.deepEqual(
    state.errors.filter((text) => text.includes('fehlt')),
    [],
  );
});
