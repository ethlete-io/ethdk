import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  ADOPTED_SVGS,
  adoptedIconsJsonOf,
  adoptedIconsOf,
  DRAWN_SET,
  drawnFolderOf,
  drawnIconErrorOf,
  ICON_NAMES,
  ICON_SETS,
  iconFileOf,
  iconFilesOf,
  iconRoundOf,
  ICONS_DIR,
  iconSvgsOf,
  iconsRoundNumberOf,
} from './icons.mjs';
import { laterStepOf } from './questions.mjs';

const fixture = readFileSync(new URL('./fixtures/icons-round-1.json', import.meta.url), 'utf8');
const withSets = (sets) => JSON.stringify({ ...JSON.parse(fixture), sets });

test('a real icon round keeps its sets, card icons and one recommendation', () => {
  const round = iconRoundOf(fixture, 1);
  const raw = JSON.parse(fixture);

  assert.deepEqual(
    round.sets.map((choice) => choice.set),
    raw.sets.map((choice) => choice.set),
  );
  assert.deepEqual(round.cardIcons, raw.cardIcons);
  assert.equal(round.sets.filter((choice) => choice.recommended).length, 1);
  assert.ok(round.sets.every((choice) => choice.name && choice.licence));
});

test('an icon round without exactly one recommendation, with a repeated or unknown set is refused', () => {
  const sets = JSON.parse(fixture).sets;

  assert.throws(() => iconRoundOf(withSets(sets.map((choice) => ({ ...choice, recommended: false }))), 1));
  assert.throws(() => iconRoundOf(withSets(sets.map((choice) => ({ ...choice, recommended: true }))), 1));
  assert.throws(() => iconRoundOf(withSets(sets.map((choice) => ({ ...choice, set: sets[0].set }))), 1));
  assert.throws(() => iconRoundOf(withSets([{ ...sets[0], set: 'feather' }, sets[1]]), 1));
  assert.throws(() => iconRoundOf(withSets([sets[0]]), 1));
  assert.throws(() =>
    iconRoundOf(JSON.stringify({ ...JSON.parse(fixture), cardIcons: ['leaf', 'rocket', 'star'] }), 1),
  );
});

test('icon round file names give their number and never match another round', () => {
  assert.equal(iconsRoundNumberOf('icons-round-2.json'), 2);
  assert.equal(iconsRoundNumberOf('spacing-round-1.json'), null);
  assert.equal(iconsRoundNumberOf('round-1.json'), null);
});

test('adopting a set copies every icon and its licence, and reads back as the same set', () => {
  const round = iconRoundOf(fixture, 1);
  const choice = round.sets.find((candidate) => candidate.recommended);
  const files = iconFilesOf(choice.set);

  assert.deepEqual(
    files.map((file) => file.to),
    [...ICON_NAMES.map((name) => `${name}.svg`), `LICENSE-${choice.set}.txt`],
  );
  assert.ok(files.every((file) => existsSync(new URL(file.from, ICONS_DIR))));

  const adopted = adoptedIconsOf(JSON.stringify(adoptedIconsJsonOf(round, choice)));
  assert.equal(adopted.set, choice.set);
  assert.equal(adopted.round, 1);
  assert.deepEqual(adopted.cardIcons, round.cardIcons);
});

test('every bundled set holds every icon', () => {
  for (const set of ICON_SETS) {
    for (const name of ICON_NAMES)
      assert.ok(existsSync(new URL(iconFileOf(set.id, name), ICONS_DIR)), `${set.id}/${name}`);
  }
});

test('the icons step comes after the spacing step', () => {
  assert.equal(laterStepOf('abstaende', 'icons'), 'icons');
  assert.equal(laterStepOf('icons', 'abstaende'), 'icons');
});

const DRAWN = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor">${body}</svg>`;
const drawnChoice = { id: 'eigen', set: DRAWN_SET, name: 'Eigene Linie', style: 'Kontur 1,5 px', why: 'Passt.' };

test('an adopted shipped set keeps the icons and card icons its file declares', () => {
  const round = iconRoundOf(fixture, 1);
  const declared = {
    ...adoptedIconsJsonOf(round, round.sets[0], ['arrow-right', 'wrench', 'anchor', 'ruler']),
    cardIcons: ['wrench', 'anchor', 'ruler'],
  };
  const adopted = adoptedIconsOf(JSON.stringify(declared));

  assert.deepEqual(adopted.icons, declared.icons);
  assert.deepEqual(adopted.cardIcons, declared.cardIcons);
  assert.throws(() => adoptedIconsOf(JSON.stringify({ ...declared, cardIcons: ['wrench', 'anchor', 'rocket'] })));
});

test('a round may offer a drawn set beside a shipped set, and it reads back after the adopt', () => {
  const raw = JSON.parse(fixture);
  const round = iconRoundOf(JSON.stringify({ ...raw, sets: [raw.sets[0], { ...drawnChoice, recommended: false }] }), 2);
  const drawn = round.sets.find((choice) => choice.set === DRAWN_SET);

  assert.equal(drawn.name, 'Eigene Linie');
  assert.notEqual(drawn.svgKey, round.sets[0].svgKey);
  assert.throws(() => iconRoundOf(JSON.stringify({ ...raw, sets: [raw.sets[0], { ...drawnChoice, name: '' }] }), 2));

  const adopted = adoptedIconsOf(JSON.stringify(adoptedIconsJsonOf(round, drawn, ['play', 'arrow-right'])));
  assert.equal(adopted.set, DRAWN_SET);
  assert.equal(adopted.svgKey, ADOPTED_SVGS);
  assert.deepEqual(adopted.icons, ['play', 'arrow-right']);
});

test('a drawn icon must paint with currentColor, carry a viewBox and hold only shapes', () => {
  assert.equal(drawnIconErrorOf(DRAWN('<path d="M5 12h14"/>')), null);
  for (const set of ICON_SETS) {
    for (const name of ICON_NAMES)
      assert.equal(drawnIconErrorOf(readFileSync(new URL(iconFileOf(set.id, name), ICONS_DIR), 'utf8')), null);
  }
  assert.match(drawnIconErrorOf(DRAWN('<path fill="#e50914" d="M5 12h14"/>')), /currentColor/);
  assert.match(drawnIconErrorOf('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1"/></svg>'), /viewBox/);
  assert.ok(drawnIconErrorOf(DRAWN('<image href="x.png"/>')));
  assert.ok(drawnIconErrorOf(DRAWN('<path style="fill:red" d="M0 0"/>')));
  assert.ok(drawnIconErrorOf(DRAWN('<g/>')));
});

test('the canvas gets every icon of each set of a round in one order, and what a variant drew, never a refused file', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'icons-'));
  try {
    const raw = JSON.parse(fixture);
    const round = iconRoundOf(
      JSON.stringify({ ...raw, sets: [raw.sets[0], { ...drawnChoice, recommended: false }] }),
      1,
    );
    const drawnDir = join(folder, drawnFolderOf(1, 'eigen'));
    mkdirSync(drawnDir, { recursive: true });
    for (const name of ICON_NAMES.filter((name) => name !== 'play' && name !== 'bag'))
      writeFileSync(join(drawnDir, `${name}.svg`), DRAWN('<path d="M5 12h14"/>'));
    writeFileSync(join(drawnDir, 'play.svg'), DRAWN('<path fill="red" d="M5 5l14 7-14 7z"/>'));
    const assets = join(folder, 'assets', 'icons');
    mkdirSync(assets, { recursive: true });
    writeFileSync(
      join(assets, 'arrow-right.svg'),
      readFileSync(new URL(iconFileOf('lucide', 'arrow-right'), ICONS_DIR)),
    );
    writeFileSync(join(assets, 'ticket.svg'), DRAWN('<rect x="3" y="6" width="18" height="12"/>'));
    const adopted = adoptedIconsOf(JSON.stringify(adoptedIconsJsonOf(round, round.sets[0])));
    const errors = [];

    const svgs = await iconSvgsOf(folder, [round], adopted, errors);

    const drawn = round.sets[1].svgKey;
    assert.deepEqual(
      Object.keys(svgs[drawn]),
      ICON_NAMES.filter((name) => name !== 'play' && name !== 'bag'),
    );
    assert.deepEqual(Object.keys(svgs[round.sets[0].svgKey]), [...ICON_NAMES, 'ticket']);
    assert.ok(svgs[adopted.svgKey].ticket);
    assert.ok(svgs[adopted.svgKey]['arrow-right']);
    assert.equal(errors.length, 2);
    assert.match(errors[0], /icons-round-1\/eigen\/play\.svg .*currentColor/);
    assert.match(errors[1], /icons-round-1\/eigen\/ fehlt: bag\.svg, play\.svg/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
