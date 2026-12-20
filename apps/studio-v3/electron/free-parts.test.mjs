import assert from 'node:assert/strict';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { boardOf, partNameOf } from '../src/app/explorer-tree.ts';
import { innermostPartOf, pinPlaceOf, pinTargetOf } from '../src/app/canvas-layout.ts';
import { partRecordsOf, partsWithAlternativeOf } from './parts.mjs';
import { startStateOf } from './product-state.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-free-parts-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);

after(() => rmSync(project, { recursive: true, force: true }));

const freeProduct = (name) => {
  const folder = join(project, name);
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  copyFileSync(fixture('free-page.json'), join(folder, 'pages', 'start', 'page.json'));
  cpSync(fixture('free-data'), join(folder, 'data'), { recursive: true });
  copyFileSync(fixture('free-parts.json'), join(folder, 'parts.json'));

  return folder;
};

const usesOf = (entry) => entry.pages[0].sections.map((use) => [use.section, use.count, use.countLabel]);

test('a part shared by two free sections is one board entry with its name and one use per rendered occurrence', async () => {
  const state = await startStateOf(freeProduct('board'));
  assert.deepEqual(state.errors, []);
  const entries = boardOf({ parts: state.parts, partRounds: [], page: state.page, base: 'sdk' });

  assert.equal(entries.filter((entry) => entry.id === 'match-card').length, 1);
  const matchCard = entries.find((entry) => entry.id === 'match-card');
  assert.equal(matchCard.name, 'Spielkarte');
  assert.equal(matchCard.pages[0].total, 7);
  assert.deepEqual(usesOf(matchCard), [
    ['Spiele heute', 4, ' 4×'],
    ['Wettbewerbe', 3, ' 3×'],
  ]);
  const card = entries.find((entry) => entry.id === 'card');
  assert.equal(card.name, 'Wettbewerbskarte');
  assert.deepEqual(usesOf(card), [
    ['Nächstes Turnier', 1, ''],
    ['Wettbewerbe', 2, ' 2×'],
  ]);
  assert.deepEqual(
    entries.map((entry) => entry.name),
    [
      'Hauptbutton',
      'Kopfbutton',
      'Spielkarte',
      'Wettbewerbskarte',
      'Zweitbutton',
      'Spielreihe',
      'News-Reihe',
      'Turnierbild',
    ],
  );
});

test('a part without a stored name keeps the name from its kind', () => {
  assert.equal(partNameOf({ kind: 'card', usedBy: [] }), 'Karte');
  assert.equal(partNameOf({ kind: 'card', name: 'Spielkarte', usedBy: [] }), 'Spielkarte');
});

test('adopting a part round keeps the name the record carries', async () => {
  const state = await startStateOf(freeProduct('adopt'));
  const text = partsWithAlternativeOf(
    JSON.stringify({
      parts: { 'match-card': { name: 'Spielkarte', kind: 'card', appearance: { variant: 'filled' } } },
    }),
    {
      partId: 'match-card',
      alternative: { appearance: { variant: 'elevated' } },
      newest: 1,
      page: state.page,
    },
  );

  assert.deepEqual(JSON.parse(text).parts['match-card'], {
    id: 'match-card',
    name: 'Spielkarte',
    kind: 'card',
    appearance: { variant: 'elevated' },
    inherited: false,
    planned: [],
  });
});

test('a pin on a match card inside a competition card opens a part comment, beside it a section comment', () => {
  const competition = { partId: 'card', rect: { left: 0, right: 600, top: 0, bottom: 400 } };
  const match = { partId: 'match-card', rect: { left: 20, right: 580, top: 120, bottom: 170 } };
  const inMatch = innermostPartOf([competition, match], { x: 300, y: 140 });
  const inSection = innermostPartOf([competition, match], { x: 300, y: 500 });

  assert.equal(inMatch, 'match-card');
  assert.equal(inSection, null);
  const onPart = pinPlaceOf({ frame: { w: 1280, round: null }, partId: inMatch, sectionId: 'pokale' });
  const onSection = pinPlaceOf({ frame: { w: 1280, round: null }, partId: inSection, sectionId: 'pokale' });
  assert.deepEqual(pinTargetOf(onPart), { kind: 'part', id: 'match-card' });
  assert.deepEqual(pinTargetOf(onSection), { kind: 'section', id: 'pokale' });
});

test('a board entry carries the first free section that uses the part as its preview, no entry for a stored part no section uses', async () => {
  const state = await startStateOf(freeProduct('preview'));
  const entries = boardOf({ parts: state.parts, partRounds: [], page: state.page, base: 'sdk' });
  const first = state.page.sections.find((section) => section.id === 'spiele');

  const matchCard = entries.find((entry) => entry.id === 'match-card');
  assert.deepEqual(matchCard.preview, { sectionId: 'spiele', html: first.html, css: first.css });
  assert.equal(entries.find((entry) => entry.id === 'card').preview.sectionId, 'turnier');
  assert.equal(entries.find((entry) => entry.id === 'header-button').preview.sectionId, 'kopf');

  const unused = {
    parts: { spare: { name: 'Reserve', kind: 'button', appearance: { variant: 'filled', size: 'md' } } },
  };
  assert.deepEqual(
    boardOf({ parts: partRecordsOf(unused, state.page), partRounds: [], page: state.page, base: null }),
    [],
  );
});
