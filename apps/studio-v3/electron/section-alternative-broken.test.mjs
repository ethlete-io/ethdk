import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { copySectionRound } from './fixtures/section-round.mjs';
import { startStateOf } from './product-state.mjs';
import { checkTrackerOf, turnCheckOf } from './turn-check.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-alternative-broken-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);

after(() => rmSync(project, { recursive: true, force: true }));

const brokenFile = 'pages/start/header-round-1/b.json';

const productWithBrokenAlternative = (name) => {
  const folder = join(project, name);
  const start = join(folder, 'pages', 'start');
  mkdirSync(start, { recursive: true });
  copyFileSync(fixture('page.json'), join(start, 'page.json'));
  copyFileSync(fixture('page-parts.json'), join(folder, 'parts.json'));
  copySectionRound('header-round-1', join(start, 'header-round-1'));
  writeFileSync(join(folder, brokenFile), '{ "name": "Halb geschrieben", ');
  askAbout(folder, ['header']);

  return folder;
};

test('a broken alternative file costs only itself: the others show and can be picked', async () => {
  const folder = productWithBrokenAlternative('pick');
  const state = await startStateOf(folder);
  const [round] = state.sectionRounds;

  assert.deepEqual(
    round.alternatives.map((alternative) => alternative.id),
    ['a', 'c'],
  );
  assert.equal(round.files, 3);
  assert.deepEqual(
    state.errors.filter((error) => error.startsWith(brokenFile)),
    state.quietErrors,
  );
  assert.equal(state.quietErrors.length, 1);

  await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'c' });
  const page = JSON.parse(readFileSync(join(folder, 'pages', 'start', 'page.json'), 'utf8'));
  const picked = JSON.parse(readFileSync(fixture('header-round-1/c.json'), 'utf8'));

  assert.equal(page.sections.find((section) => section.id === 'header').name, picked.section.name);
});

test('the refusal of a broken alternative goes to the agent only while the other alternatives show', async () => {
  const state = await startStateOf(productWithBrokenAlternative('quiet'));
  const tracker = checkTrackerOf();
  const turns = Array.from({ length: 5 }, () =>
    turnCheckOf({
      tracker,
      userTurn: 1,
      questionErrors: [],
      refusals: state.errors,
      quietRefusals: state.quietErrors,
      findings: [],
    }),
  );

  assert.match(turns[0].message, new RegExp(`${brokenFile} ist ungültig`));
  assert.deepEqual(
    turns.flatMap((turn) => turn.giveUp),
    [],
  );
});

test('a round with no readable alternative shows nothing and its refusal reaches the chat when the agent gives up', async () => {
  const folder = productWithBrokenAlternative('all-broken');
  for (const id of ['a', 'c']) writeFileSync(join(folder, 'pages', 'start', 'header-round-1', `${id}.json`), '{');
  const state = await startStateOf(folder);
  const tracker = checkTrackerOf();
  const turns = Array.from({ length: 5 }, () =>
    turnCheckOf({
      tracker,
      userTurn: 1,
      questionErrors: [],
      refusals: state.errors,
      quietRefusals: state.quietErrors,
      findings: [],
    }),
  );

  assert.deepEqual(state.sectionRounds, []);
  assert.deepEqual(state.quietErrors, []);
  assert.equal(turns.flatMap((turn) => turn.giveUp).length, 3);
});
