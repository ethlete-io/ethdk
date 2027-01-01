import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { writeHeaderRound, writeSplitHeaderPage } from './fixtures/split-header.mjs';
import { startStateOf } from './product-state.mjs';
import { checkTrackerOf, turnCheckOf } from './turn-check.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-alternative-broken-'));

after(() => rmSync(project, { recursive: true, force: true }));

const brokenFile = 'pages/start/header-round-1/b.json';

const alternativeFile = (folder, file) => join(folder, 'pages', 'start', 'header-round-1', file);

const productWithBrokenAlternative = async (name) => {
  const folder = join(project, name);
  await writeSplitHeaderPage(folder);
  await writeHeaderRound(folder, 1);
  writeFileSync(alternativeFile(folder, 'c.json'), JSON.stringify({ name: 'C', why: 'Weil.' }));
  writeFileSync(alternativeFile(folder, 'c.html'), '<p>Runde 1 c</p>');
  writeFileSync(alternativeFile(folder, 'c.css'), ':host { display: block; }');
  writeFileSync(join(folder, brokenFile), '{ "name": "Halb geschrieben", ');
  askAbout(folder, ['header']);

  return folder;
};

test('a broken alternative file costs only itself: the others show and can be picked', async () => {
  const folder = await productWithBrokenAlternative('pick');
  const state = await startStateOf(folder);
  const [round] = state.sectionRounds;

  assert.deepEqual(
    round.alternatives.filter((alternative) => !alternative.unreadable).map((alternative) => alternative.id),
    ['a', 'c'],
  );
  assert.equal(round.alternatives.length, 3);
  assert.deepEqual(
    state.errors.filter((error) => error.startsWith(brokenFile)),
    state.quietErrors,
  );
  assert.equal(state.quietErrors.length, 1);

  await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'c' });

  assert.match(readFileSync(join(folder, 'elements', 'header', 'header.html'), 'utf8'), /Runde 1 c/u);
});

test('the refusal of a broken alternative goes to the agent only while the other alternatives show', async () => {
  const state = await startStateOf(await productWithBrokenAlternative('quiet'));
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

test('a round with no readable alternative keeps its refusal loud and it reaches the chat when the agent gives up', async () => {
  const folder = await productWithBrokenAlternative('all-broken');
  for (const id of ['a', 'c']) writeFileSync(alternativeFile(folder, `${id}.json`), '{');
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

  assert.deepEqual(state.quietErrors, []);
  assert.equal(turns.flatMap((turn) => turn.giveUp).length, 3);
});
