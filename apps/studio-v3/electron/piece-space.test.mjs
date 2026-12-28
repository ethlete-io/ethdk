import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { designTemplateTransform } from '../design-source-fence.mts';
import { orderWishOf } from '../src/app/piece-move.ts';
import { keptSpaceOf } from '../src/canvas/row-space.ts';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { writePieceOrder } from './piece-order.mjs';

const drawnRow = (order, holders) => {
  const has = (piece, isBefore) => holders.some((one) => one.piece === piece && one.isBefore === isBefore);

  return order
    .map((piece) => `${has(piece, true) ? '_' : ''}${'ABCD'[piece]}${has(piece, false) ? '_' : ''}`)
    .join('')
    .replace(/_+/gu, '_');
};
const holdersOf = (text) =>
  text
    .split(' ')
    .flatMap((one, piece) => [
      ...(one.startsWith('_') ? [{ piece, isBefore: true }] : []),
      ...(one.endsWith('_') ? [{ piece, isBefore: false }] : []),
    ]);

for (const [row, from, to, wanted] of [
  ['A_ B C', 0, 2, 'BC_A'],
  ['A _B C', 0, 2, 'BC_A'],
  ['A B C_', 0, 1, 'BAC_'],
  ['A B _C', 2, 0, 'C_AB'],
  ['A B_ C', 2, 0, 'C_AB'],
  ['A_ B C', 0, 1, '_BAC'],
  ['A _B C', 0, 1, '_BAC'],
  ['A_ B C', 2, 1, 'A_CB'],
  ['A _B C', 2, 1, 'A_CB'],
  ['A_ B C', 2, 0, 'CA_B'],
  ['A _B C', 1, 2, 'A_CB'],
  ['A _B_ C', 0, 2, 'B_C_A'],
  ['A _B_ C', 1, 0, 'BA_C'],
  ['_A B_', 0, 1, '_BA_'],
  ['_A B C', 2, 0, '_CAB'],
  ['A_ B', 0, 1, 'B_A'],
  ['A_ B_ C_', 0, 1, 'B_A_C_'],
  ['_A_ _B_ _C_', 2, 0, '_C_A_B_'],
  ['A B_ C D', 0, 3, 'B_CDA'],
])
  test(`${row}: piece ${from + 1} goes to ${to + 1} and the row stays open as ${wanted}`, () => {
    const holders = holdersOf(row);
    const count = row.split(' ').length;
    const { moves } = keptSpaceOf(holders, { from, to, count });
    const isAt = (one, other) => one.piece === other?.piece && one.isBefore === other.isBefore;
    const after = holders
      .filter((one) => !moves.some((move) => isAt(one, move.from)))
      .concat(moves.flatMap((move) => move.to ?? []));
    const order = holders.length && Array.from({ length: count }, (_, at) => at).filter((at) => at !== from);
    order.splice(to, 0, from);
    assert.equal(drawnRow(order, after), wanted);
    assert.deepEqual(keptSpaceOf(holders, { from, to: from, count }).moves, []);
  });

const productOf = async (t, html) => {
  const root = await mkdtemp(join(tmpdir(), 'piece-space-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const folder = join(root, '.ethlete', 'design', 'produkt');
  await writeSplitPage(folder, {
    'pages/start/page.html': html,
    'pages/start/page.css': '',
    'pages/start/page.component.ts': 'export class Seite {}',
  });

  return folder;
};
const FILE = 'pages/start/page.html';

const written = async (t, html, { from, to, moves, isClear = true }) => {
  const folder = await productOf(t, html);
  const path = join(folder, FILE);
  const source = await readFile(path, 'utf8');
  const { document } = new JSDOM(designTemplateTransform(source, path)).window;
  const pieces = [...document.querySelector('[data-row]').children];
  const { place, reason } = await writePieceOrder(folder, {
    pieces: pieces.map((one) => one.getAttribute('data-studio-at')),
    text: pieces[0].getAttribute('data-studio-text'),
    from,
    to,
    space: { open: [], held: [], moves, isClear },
    change: null,
  });
  const now = await readFile(path, 'utf8');
  if (reason) assert.equal(now, source, 'nothing is written');
  else {
    const drawn = new JSDOM(designTemplateTransform(now, path)).window.document.querySelector('[data-row]');
    assert.equal(drawn.children[to].getAttribute('data-studio-at'), place, 'the place names the moved piece');
  }

  return { reason, html: now };
};

const rowOf = (inside) =>
  `<section data-section="eins" data-name="Eins"><div data-row class="flex">\n${inside}\n</div></section>`;
const move = (from, side, to, toSide) => ({
  from: { piece: from, side },
  to: to === null ? null : { piece: to, side: toSide },
});

for (const [name, before, request, after] of [
  [
    'a shop, from one edge to the other with its sizes',
    '<b class="font-bold md:mr-auto p-2">Honig</b>\n<i>Kerzen</i>\n<u>Korb</u>',
    { from: 0, to: 2, moves: [move(0, 'right', 0, 'left')] },
    '<i>Kerzen</i>\n<u>Korb</u>\n<b class="font-bold md:ml-auto p-2">Honig</b>',
  ],
  [
    'a control room, down a column to a piece without a class',
    '<b class="mb-auto max-md:mb-0">Lage</b>\n<i id="x">Funk</i>\n<u>Dienst</u>',
    { from: 0, to: 1, moves: [move(0, 'bottom', 1, 'top')] },
    '<i class="mt-auto max-md:mt-0" id="x">Funk</i>\n<b>Lage</b>\n<u>Dienst</u>',
  ],
  [
    'a club, both sides of one piece where one is enough',
    '<b>Kader</b>\n<i class="p-2 mx-auto flex">Spiele</i>\n<u class="p-1">Karten</u>',
    { from: 1, to: 0, moves: [move(1, 'left', null)] },
    '<i class="p-2 mr-auto flex">Spiele</i>\n<b>Kader</b>\n<u class="p-1">Karten</u>',
  ],
  [
    'an own margin goes to the neighbour, the rest of the class stays',
    '<b>Eins</b>\n<i class="ml-auto  p-2">Zwei</i>\n<u class="p-1">Drei</u>',
    { from: 1, to: 2, moves: [move(1, 'left', 2, 'left')] },
    '<b>Eins</b>\n<u class="p-1 ml-auto">Drei</u>\n<i class="p-2">Zwei</i>',
  ],
])
  test(`${name}: the file takes the order and the free space`, async (t) => {
    const { reason, html } = await written(t, rowOf(before), request);
    assert.equal(reason, undefined);
    assert.equal(html, rowOf(after));
  });

const across = { from: 0, to: 1, moves: [move(0, 'right', 0, 'left')] };
const beside = { from: 0, to: 1, moves: [move(0, 'right', 1, 'left')] };
for (const [name, before, request, reason = /freie Platz .* nicht eindeutig/u] of [
  ['the margin stands in a rule of the css', '<b class="marke">1</b><i>2</i>', across],
  ['the class is bound', '<b class="mr-auto" [class]="x">1</b><i>2</i>', across],
  ['the margin is bound', '<b class="mr-auto" [class.mr-4]="x">1</b><i>2</i>', across],
  ['the margin stands in a style', '<b style="margin-right: auto">1</b><i>2</i>', across],
  ['it holds for a state only', '<b class="first:mr-auto">1</b><i>2</i>', across],
  ['it goes by the reading direction', '<b class="me-auto">1</b><i>2</i>', across],
  ['the other side has a margin', '<b class="ml-4 mr-auto">1</b><i>2</i>', across],
  ['the neighbour has a margin', '<b class="mr-auto">1</b><i class="mx-2">2</i>', beside],
  ['the neighbour is not always there', '<b class="mr-auto">1</b>@if (1 > 0) {<i>2</i>}', beside],
  [
    'another drawing means it differently',
    '<b class="mr-auto">1</b><i>2</i>',
    { ...across, isClear: false },
    /andere Richtung/u,
  ],
])
  test(`not clear: ${name}`, async (t) => {
    assert.match((await written(t, rowOf(before), request)).reason, reason);
  });

test('the agent hears where the row stays open', () => {
  const { lead } = orderWishOf({
    move: {
      pieces: ['a:1', 'a:2', 'a:3'],
      names: ['A', 'B', 'C'],
      from: 0,
      to: 2,
      space: { open: [0, 2, 3], held: [], moves: [], isClear: true },
    },
    reason: 'Unklar.',
  });
  assert.match(lead, /vor dem ersten Stück und zwischen Platz 2 und 3 und nach dem letzten Stück\.$/u);
});
