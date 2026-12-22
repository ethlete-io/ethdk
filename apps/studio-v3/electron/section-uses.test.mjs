import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { useLabelOf } from '../src/app/explorer-tree.ts';
import { writeSplitSections } from './fixtures/split-parts-page.mjs';
import { startStateOf } from './product-state.mjs';

const root = mkdtempSync(join(tmpdir(), 'studio-v3-uses-'));
after(() => rmSync(root, { recursive: true, force: true }));

const write = (folder, path, text) => {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), text);
};
const image = (asset) =>
  `<studio-media kind="image" asset="${asset}" purpose="Bild" aspect="1:1" label="${asset}"></studio-media>`;
const listOf = (set, field) =>
  `<studio-repeat set="${set}"><p><studio-field name="${field}"></studio-field></p></studio-repeat>`;
const setOf = (name, field, rows) =>
  JSON.stringify({ name, fields: { [field]: name }, rows: rows.map((value) => ({ [field]: value })) });
const section = (id, name, inner) => ({ id, name, html: `<section>${inner}</section>`, css: '' });

const summaryOf = (uses) => uses.map((use) => [useLabelOf(use), use.sectionId]);

const usesIn = async (folder) => {
  const state = await startStateOf(folder);
  assert.deepEqual(state.errors, []);

  return {
    images: Object.fromEntries(state.images.map((entry) => [entry.id, summaryOf(entry.uses)])),
    sets: Object.fromEntries(state.dataSets.map((entry) => [entry.id, summaryOf(entry.uses)])),
  };
};

test('a film portal: images and data sets name the sections of the split start and further page', async () => {
  const folder = join(root, 'filme');
  write(folder, 'data/titel.json', setOf('Titel', 'titel', ['A', 'B']));
  write(folder, 'components/plakat/plakat.json', JSON.stringify({ name: 'Plakat', tag: 'figure' }));
  write(folder, 'components/plakat/plakat.html', `${image('plakat')}${listOf('titel', 'titel')}`);
  const placed = '<figure studio-component-plakat></figure>';
  writeSplitSections(folder, [
    section('neu', 'Neu', `${placed}${image('held')}${image('held')}`),
    section('tipp', 'Tipp', placed),
  ]);
  writeSplitSections(
    folder,
    [section('reihe', 'Reihe', image('held')), section('mehr', 'Reihe', listOf('titel', 'titel'))],
    { page: 'sammlung', name: 'Sammlung' },
  );

  const { images, sets } = await usesIn(folder);

  assert.deepEqual(images, {
    plakat: [
      ['Startseite · Neu', 'neu'],
      ['Startseite · Tipp', 'tipp'],
    ],
    held: [
      ['Startseite · Neu', 'neu'],
      ['Sammlung · Reihe', 'reihe'],
    ],
  });
  assert.deepEqual(sets.titel, [
    ['Startseite · Neu', 'neu'],
    ['Startseite · Tipp', 'tipp'],
    ['Sammlung · Reihe 2', 'mehr'],
  ]);
  const state = await startStateOf(folder);
  assert.equal(state.images.find(({ id }) => id === 'held').uses[0].count, 2);
});

test('a plant shop: a row image counts for its section, the rest of the page for the page', async () => {
  const folder = join(root, 'garten');
  write(
    folder,
    'data/pflanzen.json',
    JSON.stringify({
      name: 'Pflanzen',
      fields: { art: 'Art', foto: 'Foto' },
      images: ['foto'],
      rows: [{ art: 'Farn', foto: 'farn' }],
    }),
  );
  writeSplitSections(folder, [section('kopf', 'Kopf', image('logo'))]);
  writeSplitSections(
    folder,
    [
      section(
        'beet',
        'Im Beet',
        '<studio-repeat set="pflanzen"><studio-media kind="image" field="foto" purpose="Foto" aspect="1:1"></studio-media><b><studio-field name="art"></studio-field></b></studio-repeat>',
      ),
    ],
    { page: 'sortiment', name: 'Sortiment' },
  );
  const content = join(folder, 'pages/sortiment/content.html');
  writeFileSync(content, `${readFileSync(content, 'utf8')}\n${image('fuss')}`);

  const { images, sets } = await usesIn(folder);

  assert.deepEqual(images.farn, [['Sortiment · Im Beet', 'beet']]);
  assert.deepEqual(images.logo, [['Startseite · Kopf', 'kopf']]);
  assert.deepEqual(images.fuss, [['Seite Sortiment', '']]);
  assert.deepEqual(sets.pflanzen, [['Sortiment · Im Beet', 'beet']]);
});
