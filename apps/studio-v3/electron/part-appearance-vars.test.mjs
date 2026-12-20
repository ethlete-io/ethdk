import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { freeTreeOf, partStyleOf, withPartIconsOf } from '../src/app/free-section.ts';
import { pageOf } from './page.mjs';
import { partRecordsOf, partRoundOf, storedPartsOf } from './parts.mjs';
import { adoptOption } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-b1840-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const page = pageOf(readFileSync(fixture('page.json'), 'utf8'));
const primary = partRecordsOf(storedPartsOf(readFileSync(fixture('page-parts.json'), 'utf8')), page).find(
  (record) => record.id === 'primary-button',
);

after(() => rmSync(project, { recursive: true, force: true }));

const SQUARE = { variant: 'filled', size: 'md', '--et-button-border-radius': '0' };
const FRAMED = {
  variant: 'outline',
  size: 'md',
  '--et-button-border-radius': '0',
  '--et-button-border-width': '2px',
  icon: 'none',
};
const roundText = (second) =>
  JSON.stringify({
    replies: ['Noch eckiger'],
    alternatives: [
      { id: 'a', name: 'Eckig', why: 'Scharfe Ecken.', recommended: true, appearance: SQUARE },
      { id: 'b', name: 'Eckig mit Rand', why: 'Rand ohne Pfeil.', appearance: second },
    ],
  });
const roundOf = (text) => partRoundOf(text, { partId: 'primary-button', number: 1, record: primary });

test('the agent prompt tells the agent a part round may change corners, border and icon', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');

  for (const name of ['--et-button-border-radius', '--et-button-border-width', '--et-card-border-radius']) {
    assert.ok(prompt.includes(`"${name}"`), name);
  }
  assert.ok(prompt.includes('"icon"'));
  assert.ok(!prompt.includes('no other key or value is allowed'));
});

test('a part round keeps radius, border and icon of its alternatives', () => {
  const round = roundOf(roundText(FRAMED));

  assert.deepEqual(round.alternatives[0].appearance, SQUARE);
  assert.deepEqual(round.alternatives[1].appearance, FRAMED);
});

test('an unknown --et-* name, a bad length or a bad icon refuses the round', () => {
  const refused = (appearance, message) =>
    assert.throws(() => roundOf(roundText({ variant: 'filled', size: 'md', ...appearance })), message);

  refused({ '--et-button-nope': '0' }, /"--et-button-nope" gibt es für button nicht/);
  refused({ '--et-card-border-radius': '0' }, /gibt es für button nicht/);
  refused({ '--et-button-border-radius': 'rund' }, /braucht eine Länge/);
  refused({ '--et-button-border-radius': 'calc(1px)' }, /braucht eine Länge/);
  refused({ icon: '<svg>' }, /"icon" ist "none"/);
});

test('a card round takes the card radius', () => {
  const card = partRecordsOf({ parts: { card: { kind: 'card', appearance: { variant: 'outlined' } } } }, page)[0];
  const text = JSON.stringify({
    replies: ['Runder'],
    alternatives: [
      {
        id: 'a',
        name: 'Eckig',
        why: 'x',
        recommended: true,
        appearance: { variant: 'outlined', '--et-card-border-radius': '0' },
      },
      { id: 'b', name: 'Rund', why: 'y', appearance: { variant: 'filled', '--et-card-border-radius': '2rem' } },
    ],
  });

  assert.equal(
    partRoundOf(text, { partId: 'card', number: 1, record: card }).alternatives[0].appearance[
      '--et-card-border-radius'
    ],
    '0',
  );
});

test('the SDK variables of an appearance become the host style', () => {
  assert.deepEqual(partStyleOf(FRAMED), { '--et-button-border-radius': '0', '--et-button-border-width': '2px' });
  assert.deepEqual(partStyleOf({ variant: 'filled', size: 'md' }), {});
});

test('the icon appearance drops or swaps the icons inside the part, nowhere else', () => {
  const nodes = freeTreeOf(
    '<section><studio-icon name="star"></studio-icon><studio-part ref="go">Los <studio-icon name="arrow-right"></studio-icon></studio-part><studio-part ref="other">Mehr <studio-icon name="arrow-right"></studio-icon></studio-part></section>',
  );
  const names = (tree) =>
    JSON.stringify(tree)
      .match(/"name":"[a-z-]+"/g)
      ?.map((entry) => entry.slice(8, -1)) ?? [];

  assert.deepEqual(names(withPartIconsOf(nodes, (ref) => (ref === 'go' ? 'none' : undefined))), [
    'star',
    'arrow-right',
  ]);
  assert.deepEqual(names(withPartIconsOf(nodes, (ref) => (ref === 'go' ? 'check' : undefined))), [
    'star',
    'check',
    'arrow-right',
  ]);
  assert.deepEqual(names(withPartIconsOf(nodes, () => undefined)), ['star', 'arrow-right', 'arrow-right']);
});

test('adopting the framed alternative stores radius, border and icon on the record and the page keeps them', async () => {
  const folder = join(project, 'frischling');
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  mkdirSync(join(folder, 'parts', 'primary-button'), { recursive: true });
  copyFileSync(fixture('page.json'), join(folder, 'pages', 'start', 'page.json'));
  copyFileSync(fixture('page-parts.json'), join(folder, 'parts.json'));
  writeFileSync(join(folder, 'parts', 'primary-button', 'round-1.json'), roundText(FRAMED));
  const before = await startStateOf(folder);
  assert.deepEqual(before.errors, []);
  assert.equal(before.partRounds[0].alternatives[1].appearance['--et-button-border-width'], '2px');

  await adoptOption(folder, { step: 'startseite', partId: 'primary-button', round: 1, id: 'b' });

  const after = await startStateOf(folder);
  assert.deepEqual(after.errors, []);
  assert.deepEqual(after.parts.find((part) => part.id === 'primary-button').appearance, FRAMED);
  assert.deepEqual(
    JSON.parse(readFileSync(join(folder, 'parts.json'), 'utf8')).parts['primary-button'].appearance,
    FRAMED,
  );
});
