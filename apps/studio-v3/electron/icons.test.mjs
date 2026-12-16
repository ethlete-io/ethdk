import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  adoptedIconsJsonOf,
  adoptedIconsOf,
  ICON_NAMES,
  ICON_SETS,
  iconFileOf,
  iconFilesOf,
  iconRoundOf,
  ICONS_DIR,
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
