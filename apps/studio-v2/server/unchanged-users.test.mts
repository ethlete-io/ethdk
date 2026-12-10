import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shownUserPairsOf } from '../src/app/change/user-change-fold.mts';
import type { Pixels } from './picture-compare.mts';
import { foldedUsersOf } from './unchanged-users.mts';

const SIZE = 10;

const iconWithStroke = (halfSecondColumn: boolean): Pixels => {
  const data = new Uint8Array(SIZE * SIZE * 4).fill(255);
  for (let y = 0; y < SIZE; y++)
    for (const [x, value] of [
      [4, 0],
      [5, halfSecondColumn ? 128 : 0],
    ] as const)
      data.fill(value, (y * SIZE + x) * 4, (y * SIZE + x) * 4 + 3);

  return { width: SIZE, height: SIZE, data };
};

// Tom decided (B1505 Q3/Q4): a merged user that looks the same before and after shows in one line, not as a pair.
test('a stroke 2 -> 1.5 icon change folds the six users that look the same and keeps the one that changed', () => {
  const same = { before: iconWithStroke(false), after: iconWithStroke(false) };
  const users = [
    ...['mod-list', 'contact-channels', 'map-consent', 'footer', 'site-header', 'cart'].map((part) => ({
      part,
      crops: [same, same],
    })),
    { part: 'icon-row', crops: [same, { before: iconWithStroke(false), after: iconWithStroke(true) }] },
  ];

  const folded = foldedUsersOf(users);
  const shown = shownUserPairsOf(
    [{ part: 'foundations/icons', ownPart: true }, ...users.map(({ part }) => ({ part }))],
    folded,
  );

  assert.equal(folded.length, 6);
  assert.deepEqual(
    shown.map(({ part }) => part),
    ['foundations/icons', 'icon-row'],
  );
});

test('a user without a crop at some width never folds', () => {
  const same = { before: iconWithStroke(false), after: iconWithStroke(false) };

  assert.deepEqual(
    foldedUsersOf([{ part: 'site-header', crops: [same, { before: iconWithStroke(false), after: null }] }]),
    [],
  );
  assert.deepEqual(foldedUsersOf([{ part: 'site-header', crops: [] }]), []);
});
