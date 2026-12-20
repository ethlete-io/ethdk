import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pageVariantsLayoutOf } from '../src/app/canvas-layout.ts';
import { explorerOf } from '../src/app/explorer-tree.ts';
import { frameOf, layoutRoundOf, pageLayoutKeyOf, pageOf } from './page.mjs';
import { adoptOption } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';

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
  for (const [from, to] of files) copyFileSync(fixture(from), join(start, to));

  return folder;
};

test('a layout round holds whole pages, each named by its areas', () => {
  const round = layoutRoundOf(read('tomflix-layouts-round.json'), 1);

  assert.deepEqual(
    round.variants.map((variant) => [variant.id, variant.layout]),
    [
      ['seitenleiste', 'bottom + side'],
      ['pille', 'bottom + floating'],
      ['kopfleiste', 'bottom + top'],
    ],
  );
  for (const variant of round.variants) assert.equal(variant.page.sections.length, 7);
  assert.equal(pageLayoutKeyOf(pageOf(read('tomflix-start-page.json'))), 'main');
});

const mainOnlyVariant = (variant, id, css) => {
  const copy = structuredClone(variant);
  copy.id = id;
  copy.name = id;
  copy.recommended = id === 'eins';
  delete copy.page.layoutCss;
  copy.page.sections = copy.page.sections.slice(0, 1).map((section) => {
    delete section.area;
    section.css = css;

    return section;
  });

  return copy;
};

test('a start round with two variants that only use main is accepted', () => {
  const round = JSON.parse(read('tomflix-layouts-round.json'));
  const mainOnly = {
    ...round,
    variants: [
      mainOnlyVariant(round.variants[0], 'eins', '.kopf { display: grid; }'),
      mainOnlyVariant(round.variants[0], 'zwei', '.kopf { display: flex; gap: var(--space-4); }'),
    ],
  };
  const parsed = layoutRoundOf(JSON.stringify(mainOnly), 1);

  assert.deepEqual(
    parsed.variants.map((variant) => [variant.id, variant.layout]),
    [
      ['eins', 'main'],
      ['zwei', 'main'],
    ],
  );
});

test('a start round with the same areas but its own layout CSS per variant is accepted, each keeps its CSS', () => {
  const round = layoutRoundOf(read('tomflix-layouts-same-areas.json'), 1);

  assert.deepEqual(
    round.variants.map((variant) => variant.layout),
    ['bottom + side', 'bottom + side'],
  );
  assert.notEqual(round.variants[0].page.layoutCss, round.variants[1].page.layoutCss);
});

test('a further page keeps the layout CSS of the start page', () => {
  const start = pageOf(JSON.stringify(JSON.parse(read('tomflix-layouts-same-areas.json')).variants[1].page));
  const further = layoutRoundOf(
    JSON.stringify({
      name: 'Sammlung',
      replies: ['Ruhiger'],
      variants: ['eins', 'zwei'].map((id) => ({
        id,
        name: id,
        why: 'Ein Satz.',
        recommended: id === 'eins',
        page: {
          sections: [{ id: 'liste', name: 'Liste', purpose: 'Zweck.', why: 'Ein Satz.', html: `<div>${id}</div>` }],
          replies: ['Ruhiger'],
        },
      })),
    }),
    1,
    { frame: frameOf(start) },
  );

  for (const variant of further.variants) assert.equal(variant.page.layoutCss, start.layoutCss);
});

test('a round needs two or three variants and exactly one recommendation', () => {
  const round = JSON.parse(read('tomflix-layouts-round.json'));
  assert.throws(() => layoutRoundOf(JSON.stringify({ ...round, variants: round.variants.slice(0, 1) }), 1), /zwei/u);
  const twoRecommended = structuredClone(round);
  twoRecommended.variants[0].recommended = true;
  assert.throws(() => layoutRoundOf(JSON.stringify(twoRecommended), 1), /Genau eine Variante/u);
});

test('Studio shows the round, and a pick makes that page the start page', async () => {
  const folder = productWith('tomflix', [['tomflix-layouts-round.json', 'layouts-round-1.json']]);
  const state = await startStateOf(folder);

  assert.equal(state.page, null);
  assert.deepEqual(
    state.layoutRounds.map((round) => round.number),
    [1],
  );
  assert.deepEqual(state.errors, []);

  await adoptOption(folder, { step: 'startseite', round: 1, id: 'pille' });
  const picked = await startStateOf(folder);
  const kopf = picked.page.sections.find((section) => section.id === 'kopf');
  assert.equal(kopf.area, 'floating');
  assert.match(picked.page.layoutCss, /\.area-floating/);
  assert.equal(picked.page.sections.find((section) => section.id === 'fuss').area, 'bottom');
  assert.equal(explorerOf('startseite', picked)[2].nodes[0].result, 'Fertig');
  assert.deepEqual(picked.sectionRounds, []);
  assert.equal(picked.adoptedUpTo.startseite, 1);
  assert.deepEqual(
    JSON.parse(readFileSync(join(folder, 'pages', 'start', 'page.json'), 'utf8')),
    JSON.parse(read('tomflix-layouts-round.json')).variants[1].page,
  );
  await assert.rejects(adoptOption(folder, { step: 'startseite', round: 1, id: 'kopfleiste' }), /steht schon/u);
});

test('a pick of an unknown variant writes no page', async () => {
  const folder = productWith('unbekannt', [['tomflix-layouts-round.json', 'layouts-round-1.json']]);
  await assert.rejects(adoptOption(folder, { step: 'startseite', round: 1, id: 'nichts' }), /nicht gefunden/u);
  assert.equal(existsSync(join(folder, 'pages', 'start', 'page.json')), false);
});

test('the variants of a round sit side by side, each as a desktop and a phone frame', () => {
  const round = layoutRoundOf(read('tomflix-layouts-round.json'), 1);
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
    ['Seitenleiste', 'Schwebende Pille', 'Kopfleiste'],
  );
  assert.equal(new Set(layout.frames.map((frame) => frame.y)).size, 1);
  for (let index = 1; index < layout.frames.length; index++) {
    const before = layout.frames[index - 1];
    assert.ok(layout.frames[index].x >= before.x + before.w, 'no frame overlaps the one on its left');
  }
  assert.ok(desktops.every((frame) => frame.variant && frame.round === 1));
});
