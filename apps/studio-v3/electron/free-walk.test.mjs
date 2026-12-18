import assert from 'node:assert/strict';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { explorerOf } from '../src/app/explorer-tree.ts';
import { pageOf, sectionRoundOf } from './page.mjs';
import { adoptOption, keepSection, startStateOf } from './studio-ipc.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-free-walk-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const page = pageOf(readFileSync(fixture('free-page.json'), 'utf8'));
const round = JSON.parse(readFileSync(fixture('free-kopf-round-1.json'), 'utf8'));

after(() => rmSync(project, { recursive: true, force: true }));

const productWithPage = (name) => {
  const folder = join(project, name);
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  copyFileSync(fixture('free-page.json'), join(folder, 'pages', 'start', 'page.json'));
  cpSync(fixture('free-data'), join(folder, 'data'), { recursive: true });
  copyFileSync(fixture('free-parts.json'), join(folder, 'parts.json'));
  copyFileSync(fixture('free-kopf-round-1.json'), join(folder, 'pages', 'start', 'kopf-round-1.json'));

  return folder;
};

const treeOf = (state) =>
  explorerOf('startseite', state)[2].nodes[0].sections.map((section) => [section.name, section.state]);

test('a free round carries whole section bodies and needs one recommendation', () => {
  const parsed = sectionRoundOf(JSON.stringify(round), { section: 'kopf', number: 1, page });

  assert.equal(parsed.type, undefined);
  assert.deepEqual(
    parsed.alternatives.map((alternative) => [alternative.id, alternative.section.name, alternative.recommended]),
    [
      ['a', 'Kopf mit Suche', true],
      ['b', 'Geteilter Kopf', false],
    ],
  );
  const [a, b] = round.alternatives;
  const of = (alternatives) => () =>
    sectionRoundOf(JSON.stringify({ alternatives }), { section: 'kopf', number: 1, page });
  assert.throws(of([a]), /zwei oder drei/);
  assert.throws(
    of([a, { ...b, section: { ...b.section, html: '<script></script>' } }]),
    /Alternative 2 \("b"\): <script>/,
  );
});

test('adopt then "Passt" on a free page: the tree and the current section move to the next named section', async () => {
  const folder = productWithPage('walk');
  assert.deepEqual(treeOf(await startStateOf(folder)), [
    ['Schwebender Kopf', 'running'],
    ['Spiele heute', 'open'],
    ['Nächstes Turnier', 'open'],
    ['Wettbewerbe', 'open'],
    ['News', 'open'],
  ]);

  await adoptOption(folder, { step: 'startseite', section: 'kopf', round: 1, id: 'b' });
  const adopted = await startStateOf(folder);
  const written = JSON.parse(readFileSync(join(folder, 'pages', 'start', 'page.json'), 'utf8')).sections[0];
  assert.deepEqual(written, { id: 'kopf', ...round.alternatives[1].section, why: round.alternatives[1].why });
  assert.deepEqual(adopted.errors, []);
  assert.deepEqual(adopted.walk, { done: { kopf: 'adopted' }, current: 'spiele' });
  assert.deepEqual(treeOf(adopted), [
    ['Geteilter Kopf', 'done'],
    ['Spiele heute', 'running'],
    ['Nächstes Turnier', 'open'],
    ['Wettbewerbe', 'open'],
    ['News', 'open'],
  ]);

  await keepSection(folder, 'spiele');
  const kept = await startStateOf(folder);
  assert.equal(kept.walk.current, 'turnier');
  assert.deepEqual(treeOf(kept)[2], ['Nächstes Turnier', 'running']);
});
