import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { explorerOf } from '../src/app/explorer-tree.ts';
import { canvasOf } from '../src/app/shell-canvas.ts';
import { sessionStepFor } from './agent-session.mjs';
import { startStateOf, stepOf } from './product-state.mjs';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const LOGO = 'foundations/logo/logo.json';
const FOUNDATIONS = ['colors/colors', 'typography/typography', 'spacing/spacing', 'icons/icons'].map(
  (file) => `foundations/${file}.json`,
);
const ROUND = 'start/round-1.json';
const DIRECTION = 'start/direction.json';
const OLD_COMMENT = {
  id: 'alt',
  step: 'richtung',
  round: 1,
  option: 'a',
  name: 'A',
  text: 'Ruhiger',
  x: 1,
  y: 1,
  sentAt: null,
};
const PAGE = 'pages/start/page.html';

const productWith = (t, files) => {
  const folder = join(mkdtempSync(join(tmpdir(), 'studio-v3-step-')), 'produkt');
  t.after(() => rmSync(dirname(folder), { recursive: true, force: true }));
  for (const file of ['start/questions.json', ...files]) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), file.endsWith('questions.json') ? '{"step":"logo","questions":[]}' : '{}');
  }

  return folder;
};

for (const [name, files, step] of [
  ['a picked logo and nothing else', [LOGO], 'startseite'],
  ['a picked direction and no page', [LOGO, ROUND, DIRECTION, ...FOUNDATIONS], 'startseite'],
  ['an open direction round and no page', [LOGO, ROUND], 'startseite'],
  ['a page with the files of the old start', [LOGO, ROUND, DIRECTION, ...FOUNDATIONS, PAGE], 'startseite'],
  ['an old direction and no logo', [ROUND, DIRECTION], 'logo'],
  ['only questions', [], 'logo'],
])
  test(`${name}: the step is ${step}`, async (t) => {
    assert.equal(await stepOf(productWith(t, files)), step);
  });

test('an old direction round costs a product no error', async (t) => {
  const folder = productWith(t, []);
  cpSync(join(fixtures, 'round-1.json'), join(folder, ROUND));
  writeFileSync(join(folder, 'start/questions.json'), '{"step":"richtung","questions":[]}');
  mkdirSync(join(folder, 'comments'));
  writeFileSync(join(folder, 'comments/alt.json'), JSON.stringify(OLD_COMMENT));

  assert.deepEqual((await startStateOf(folder)).errors, []);
});

test('before the first pick a message about a foundation goes to the start page', () => {
  assert.equal(sessionStepFor('startseite', 'farben', { isPagePicked: false }), 'startseite');
  assert.equal(sessionStepFor('startseite', 'logo', { isPagePicked: false }), 'logo');
  assert.equal(sessionStepFor('startseite', 'farben', { isPagePicked: true }), 'farben');
});

const stepsOf = (results) =>
  explorerOf('startseite', results).flatMap(({ nodes }) => nodes.map(({ step, state }) => `${step} ${state}`));

test('the explorer offers the foundations only once a page is picked', () => {
  const set = { name: 'x' };
  const standing = { logo: set, adopted: set, colors: set, typography: set, spacing: set, icons: set };

  assert.deepEqual(stepsOf({ ...standing, page: null }), ['logo done', 'startseite running']);
  assert.deepEqual(stepsOf({ ...standing, page: { sections: [] } }), [
    'logo done',
    'farben done',
    'schrift done',
    'abstaende done',
    'icons done',
    'startseite done',
  ]);
});

test('a round of first pages shows its frames before any page has a look', () => {
  const variants = [{ id: 'plant-1', name: 'Variante 1', page: null, inWork: true, drawing: 'Wird geplant' }];
  const { rounds } = canvasOf(
    {
      adopted: null,
      page: null,
      rounds: [],
      layoutRounds: [{ number: 1, note: '', replies: [], variants }],
      logoSvgs: {},
      iconSvgs: {},
    },
    { step: 'startseite', roundSection: null, roundComponent: null, askedAt: null },
  );

  assert.deepEqual(
    rounds.flatMap(({ options }) => options.map(({ drawing }) => drawing)),
    ['Wird geplant'],
  );
});
