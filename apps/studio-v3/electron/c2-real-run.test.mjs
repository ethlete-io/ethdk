import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pageOf, SECTION_LAYOUTS, sectionRoundOf } from './page.mjs';
import { adoptOption, startStateOf } from './studio-ipc.mjs';
import { explorerOf, sectionContextOf } from '../src/app/explorer-tree.ts';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-c2-real-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const page = pageOf(readFileSync(fixture('page.json'), 'utf8'));

after(() => rmSync(project, { recursive: true, force: true }));

const productWith = (name, files) => {
  const folder = join(project, name);
  const start = join(folder, 'pages', 'start');
  mkdirSync(start, { recursive: true });
  copyFileSync(fixture('page.json'), join(start, 'page.json'));
  for (const [from, to] of files) copyFileSync(fixture(from), join(start, to));

  return folder;
};

test('the replace round the agent wrote parses with other types and their own layouts', () => {
  const parsed = sectionRoundOf(readFileSync(fixture('c2-replace-round.json'), 'utf8'), {
    section: 'sorten',
    number: 1,
    page,
  });

  assert.equal(parsed.replace, true);
  assert.equal(parsed.type, 'products');
  assert.equal(parsed.alternatives.length, 3);
  assert.equal(parsed.alternatives.filter((alternative) => alternative.recommended).length, 1);
  for (const alternative of parsed.alternatives) {
    assert.notEqual(alternative.type, 'products');
    assert.ok(SECTION_LAYOUTS[alternative.type].includes(alternative.layout));
  }
});

test('the change round the agent wrote keeps the section type', () => {
  const parsed = sectionRoundOf(readFileSync(fixture('c2-change-round.json'), 'utf8'), {
    section: 'hero',
    number: 3,
    page,
  });

  assert.equal(parsed.replace, false);
  assert.ok(parsed.alternatives.length >= 2 && parsed.alternatives.length <= 3);
  for (const alternative of parsed.alternatives) assert.equal(alternative.type, 'hero');
});

test('adopting a real replace alternative changes the section kind and records the round', async () => {
  const folder = productWith('replace', [['c2-replace-round.json', 'sorten-round-1.json']]);
  const before = await startStateOf(folder);
  assert.deepEqual(before.errors, []);
  assert.equal(before.sectionRounds.length, 1);

  await adoptOption(folder, { step: 'startseite', section: 'sorten', round: 1, id: 'c' });
  const sorten = pageOf(readFileSync(join(folder, 'pages', 'start', 'page.json'), 'utf8')).sections.find(
    (section) => section.id === 'sorten',
  );

  assert.equal(sorten.type, 'hero');
  assert.equal(sorten.name, 'Einladung zum Shop');
  const after = await startStateOf(folder);
  const tree = explorerOf('startseite', after)
    .flatMap((group) => group.nodes)
    .flatMap((node) => node.sections)
    .map((node) => node.name);
  assert.ok(tree.includes('Einladung zum Shop'));
  assert.equal(
    sectionContextOf(
      after.page,
      after.page.sections.find((section) => section.id === 'sorten'),
    ),
    'Startseite › Einladung zum Shop',
  );
  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'pages', 'start', 'changes.json'), 'utf8')), {
    settledAt: { sorten: 1 },
  });
  assert.deepEqual((await startStateOf(folder)).sectionRounds, []);
});
