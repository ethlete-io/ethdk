import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { partStyleOf } from '../src/app/free-section.ts';
import { writeSplitPartsPage } from './fixtures/split-parts-page.mjs';
import { adoptedIconsJsonOf, ICONS_DIR, iconFilesOf } from './icons.mjs';
import { partRecordsOf, partRoundOf, storedPartsOf } from './parts.mjs';
import { adoptOption } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-b1840-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const splitProduct = (name) => {
  const folder = join(project, name);
  writeSplitPartsPage(folder);

  return folder;
};
const { page } = await startStateOf(splitProduct('records'));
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

test('adopting the framed alternative stores radius, border and icon on the record and the page keeps them', async () => {
  const folder = splitProduct('frischling');
  mkdirSync(join(folder, 'parts', 'primary-button'), { recursive: true });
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

test('a part round with an icon the product does not draw is refused with the names it has', async () => {
  const folder = splitProduct('iconset');
  mkdirSync(join(folder, 'assets', 'icons'), { recursive: true });
  for (const { from, to } of iconFilesOf('lucide')) {
    copyFileSync(new URL(from, ICONS_DIR), join(folder, 'assets', 'icons', to));
  }
  mkdirSync(join(folder, 'foundations', 'icons'), { recursive: true });
  const adopted = adoptedIconsJsonOf({ number: 1, cardIcons: ['heart', 'bag', 'clock'] }, { id: 'a', set: 'lucide' });
  writeFileSync(join(folder, 'foundations', 'icons', 'icons.json'), JSON.stringify(adopted));
  mkdirSync(join(folder, 'parts', 'primary-button'), { recursive: true });
  const round = join(folder, 'parts', 'primary-button', 'round-1.json');

  writeFileSync(round, roundText({ ...FRAMED, icon: 'rakete' }));
  const refused = await startStateOf(folder);
  assert.deepEqual(refused.partRounds, []);
  assert.match(refused.errors.join('\n'), /"icon" "rakete" gibt es im Iconset nicht, erlaubt sind none, .*arrow/u);

  writeFileSync(join(folder, 'assets', 'icons', 'rakete.svg'), readFileSync(new URL('lucide/menu.svg', ICONS_DIR)));
  const drawn = await startStateOf(folder);
  assert.deepEqual(drawn.errors, []);
  assert.equal(drawn.partRounds[0].alternatives[1].appearance.icon, 'rakete');
});
