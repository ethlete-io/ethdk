import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pageVariantsLayoutOf } from '../src/app/canvas-layout.ts';
import { explorerOf } from '../src/app/explorer-tree.ts';
import { frameOf, layoutRoundOf, pageOf } from './page.mjs';
import { adoptOption } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';
import { freeRoundFixture, layoutRoundFilesOf } from './fixtures/layout-round.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-layout-draft-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const read = (name) => readFileSync(fixture(name), 'utf8');

after(() => rmSync(project, { recursive: true, force: true }));

const productWith = (name, files) => {
  const folder = join(project, name);
  const start = join(folder, 'pages', 'start');
  mkdirSync(start, { recursive: true });
  mkdirSync(join(folder, 'start'), { recursive: true });
  writeFileSync(join(folder, 'product.json'), JSON.stringify({ name }));
  for (const [from, to] of files) cpSync(fixture(from), join(start, to), { recursive: true });

  return folder;
};

test('a start layout round holds free pages as written, with the outermost data-section elements as sections', () => {
  const files = freeRoundFixture('tomflix-free-round');
  const { round, errors } = layoutRoundOf(files, 1);

  assert.deepEqual(errors, []);
  assert.deepEqual(
    round.variants.map((variant) => [variant.id, variant.name, variant.layout, variant.recommended]),
    [
      ['kopfleiste', 'Kopfleiste', 'free', false],
      ['pille', 'Schwebende Pille', 'free', true],
      ['seitenleiste', 'Seitenleiste', 'free', false],
    ],
  );
  assert.deepEqual(
    round.variants.map((variant) => variant.page.sections.map(({ id }) => id)),
    [
      ['kopf', 'buehne', 'regal', 'fuss'],
      ['pille', 'regale', 'fuss'],
      ['leiste', 'inhalt'],
    ],
  );
  for (const [index, variant] of round.variants.entries()) {
    assert.equal(variant.page.free.html, files[index].html);
    assert.equal(variant.page.free.css, files[index].css);
  }
});

test('a further page keeps the layout CSS of the start page', () => {
  const start = pageOf(JSON.stringify(JSON.parse(read('tomflix-layouts-same-areas/rechts.json')).page));
  const { round: further } = layoutRoundOf(
    layoutRoundFilesOf(
      ['eins', 'zwei'].map((id) => ({
        id,
        data: {
          name: id,
          why: 'Ein Satz.',
          recommended: id === 'eins',
          page: {
            name: 'Sammlung',
            sections: [{ id: 'liste', name: 'Liste', purpose: 'Zweck.', why: 'Ein Satz.', html: `<div>${id}</div>` }],
            replies: ['Ruhiger'],
          },
        },
      })),
    ),
    1,
    { frame: frameOf(start) },
  );

  for (const variant of further.variants) assert.equal(variant.page.layoutCss, start.layoutCss);
});

test('a broken variant costs only itself: the other variants of the round show', async () => {
  const folder = productWith('kaputt', [['tomflix-free-round', 'layouts-round-1']]);
  writeFileSync(
    join(folder, 'pages', 'start', 'layouts-round-1', 'kopfleiste.html'),
    '<header>ohne Abschnitt</header>',
  );
  rmSync(join(folder, 'pages', 'start', 'layouts-round-1', 'pille.html'));
  const state = await startStateOf(folder);

  assert.deepEqual(
    state.layoutRounds[0].variants.map((variant) => variant.id),
    ['seitenleiste'],
  );
  assert.deepEqual(state.errors, [
    'pages/start/layouts-round-1/pille.html ist ungültig: Die HTML-Datei fehlt oder ist leer',
    'pages/start/layouts-round-1/kopfleiste.json ist ungültig: kopfleiste.html: Kein Teil der Seite trägt data-section="<id>"',
  ]);
});

test('Studio shows the round of free pages with a data URL for each product asset they name', async () => {
  const folder = productWith('tomflix', [['tomflix-free-round', 'layouts-round-1']]);
  mkdirSync(join(folder, 'assets', 'images'), { recursive: true });
  writeFileSync(join(folder, 'assets', 'images', 'logo.png'), 'logo');
  writeFileSync(join(folder, 'assets', 'images', 'buehne.jpg'), 'buehne');
  const state = await startStateOf(folder);

  assert.equal(state.page, null);
  assert.deepEqual(state.errors, []);
  assert.deepEqual(
    state.layoutRounds.map((round) => round.number),
    [1],
  );
  assert.deepEqual(state.assetUrls, {
    'assets/images/logo.png': `data:image/png;base64,${Buffer.from('logo').toString('base64')}`,
    'assets/images/buehne.jpg': `data:image/jpeg;base64,${Buffer.from('buehne').toString('base64')}`,
  });
  assert.deepEqual(state.images, [], 'a free page adds no image placeholder');
  assert.equal(
    state.layoutRounds[0].variants[0].page.free.html,
    read('tomflix-free-round/kopfleiste.html'),
    'the stored html reaches the state byte for byte',
  );
  assert.ok(explorerOf('startseite', state));
});

test('a pick of an unknown variant writes no page', async () => {
  const folder = productWith('unbekannt', [['tomflix-free-round', 'layouts-round-1']]);
  await assert.rejects(adoptOption(folder, { step: 'startseite', round: 1, id: 'nichts' }), /nicht gefunden/u);
  assert.equal(existsSync(join(folder, 'pages', 'start', 'page.json')), false);
});

test('the variants of a round sit side by side, each as a desktop and a phone frame', () => {
  const { round } = layoutRoundOf(freeRoundFixture('tomflix-free-round'), 1);
  const layout = pageVariantsLayoutOf({
    rounds: [
      {
        number: 1,
        note: round.note,
        title: 'Startseite',
        plural: 'Seiten',
        replies: round.replies,
        options: round.variants.map((variant) => ({ ...variant, direction: null, page: variant.page })),
      },
    ],
  });
  const desktops = layout.frames.filter((frame) => frame.device === 'desktop');

  assert.equal(layout.frames.length, 6);
  assert.deepEqual(
    desktops.map((frame) => frame.label),
    ['Kopfleiste', 'Schwebende Pille', 'Seitenleiste'],
  );
  assert.equal(new Set(layout.frames.map((frame) => frame.y)).size, 1);
  for (let index = 1; index < layout.frames.length; index++) {
    const before = layout.frames[index - 1];
    assert.ok(layout.frames[index].x >= before.x + before.w, 'no frame overlaps the one on its left');
  }
  assert.ok(desktops.every((frame) => frame.variant && frame.round === 1));
});
