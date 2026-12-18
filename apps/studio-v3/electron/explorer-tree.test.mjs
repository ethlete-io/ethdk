import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { explorerOf, selectedNodeOf } from '../src/app/explorer-tree.ts';
import { adoptOption, startStateOf, stepOf } from './studio-ipc.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-explorer-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);

after(() => rmSync(project, { recursive: true, force: true }));

const productWith = async (name, adopted) => {
  const folder = join(project, name);
  mkdirSync(join(folder, 'start'), { recursive: true });
  writeFileSync(join(folder, 'product.json'), JSON.stringify({ name }));
  writeFileSync(join(folder, 'start', 'questions.json'), '{ "step": "richtung", "questions": [] }');
  for (const [file, step] of adopted) {
    copyFileSync(fixture(file), join(folder, 'start', file));
    await adoptOption(folder, { step, round: 1, id: 'a' });
  }

  return folder;
};

const treeOf = async (folder) => explorerOf(await stepOf(folder), await startStateOf(folder));

const statesOf = (groups) =>
  Object.fromEntries(groups.flatMap((group) => group.nodes.map((node) => [node.step, node.state])));

test('mid-setup: Richtung and Farben are done, Schrift runs, the rest waits', async () => {
  const folder = await productWith('mitte', [
    ['round-1.json', 'richtung'],
    ['colors-round-1.json', 'farben'],
  ]);
  copyFileSync(fixture('typography-round-1.json'), join(folder, 'start', 'typography-round-1.json'));

  const groups = await treeOf(folder);

  assert.deepEqual(
    groups.map((group) => group.name),
    [null, 'Foundations', 'Seiten'],
  );
  assert.deepEqual(statesOf(groups), {
    richtung: 'done',
    farben: 'done',
    schrift: 'running',
    abstaende: 'open',
    icons: 'open',
    logo: 'open',
    startseite: 'open',
  });
  const farben = groups[1].nodes[0];
  assert.equal(farben.result, (await startStateOf(folder)).colors.name);
});

test('during Start and Fragen the Richtung node runs and nothing is done', async () => {
  const folder = join(project, 'neu');
  mkdirSync(join(folder, 'start'), { recursive: true });
  writeFileSync(join(folder, 'product.json'), '{ "name": "Neu" }');
  writeFileSync(join(folder, 'start', 'questions.json'), '{ "step": "fragen", "questions": [] }');

  const groups = await treeOf(folder);

  assert.equal(statesOf(groups).richtung, 'running');
  assert.ok(groups[1].nodes.every((node) => node.state === 'open'));
  assert.equal(selectedNodeOf(groups, 'fragen'), 'richtung');
});

test('a reopen restores a done or running node and falls back to the running one otherwise', async () => {
  const groups = await treeOf(join(project, 'mitte'));

  assert.equal(selectedNodeOf(groups, 'farben'), 'farben');
  assert.equal(selectedNodeOf(groups, 'schrift'), 'schrift');
  assert.equal(selectedNodeOf(groups, 'logo'), 'schrift');
  assert.equal(selectedNodeOf(groups, null), 'schrift');
});

test('after Logo the Startseite node under Seiten runs', async () => {
  const folder = await productWith('fertig', [
    ['round-1.json', 'richtung'],
    ['colors-round-1.json', 'farben'],
    ['typography-round-1.json', 'schrift'],
    ['spacing-round-1.json', 'abstaende'],
    ['icons-round-1.json', 'icons'],
  ]);
  for (const id of ['a', 'b', 'c']) {
    copyFileSync(fixture('logo-round-1-a.svg'), join(folder, 'start', `logo-round-1-${id}.svg`));
  }
  copyFileSync(fixture('logo-round-1.json'), join(folder, 'start', 'logo-round-1.json'));
  await adoptOption(folder, { step: 'logo', round: 1, id: 'a' });

  const groups = await treeOf(folder);

  assert.equal(await stepOf(folder), 'startseite');
  assert.deepEqual(
    groups.map((group) => group.name),
    [null, 'Foundations', 'Seiten'],
  );
  assert.deepEqual(groups[2].nodes, [
    { step: 'startseite', name: 'Startseite', state: 'running', result: null, sections: [] },
  ]);
  assert.ok(
    groups
      .slice(0, 2)
      .flatMap((group) => group.nodes)
      .every((node) => node.state === 'done'),
  );
  assert.equal(selectedNodeOf(groups, null), 'startseite');
  assert.equal(selectedNodeOf(groups, 'abstaende'), 'abstaende');
});

test('the written start page draft fills the Startseite node', async () => {
  const folder = join(project, 'fertig');
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  copyFileSync(fixture('page.json'), join(folder, 'pages', 'start', 'page.json'));
  copyFileSync(fixture('page-parts.json'), join(folder, 'parts.json'));

  const state = await startStateOf(folder);
  const groups = explorerOf(await stepOf(folder), state);

  assert.deepEqual(state.errors, []);
  assert.equal(state.page.sections[0].id, 'header');
  assert.deepEqual(
    { ...groups[2].nodes[0], sections: groups[2].nodes[0].sections.map((section) => section.state) },
    {
      step: 'startseite',
      pageId: 'start',
      name: 'Startseite',
      state: 'done',
      result: 'Entwurf',
      sections: ['running', 'open', 'open', 'open', 'open', 'open', 'open'],
    },
  );
  assert.equal(selectedNodeOf(groups, null), 'startseite');
});
