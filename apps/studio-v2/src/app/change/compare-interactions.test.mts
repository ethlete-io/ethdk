import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type ComparedInteraction, type ComparedTarget, changedInteractionsOf } from './compare-interactions.mts';

const STATES = ['hover', 'focus-visible', 'active'] as const;
type State = (typeof STATES)[number];

const oldChangedInteractionsOf = ({
  targetsOf,
  differenceOf,
}: {
  targetsOf: (state: State) => readonly ComparedTarget[];
  differenceOf: (side: 'before' | 'after', interaction: ComparedInteraction<State>) => string;
}) => {
  const changed: ComparedInteraction<State>[] = [];

  for (const state of STATES) {
    const targets = new Map(targetsOf(state).map((target) => [target.path.join('.'), target]));
    const seen = new Set<string>();

    for (const target of targets.values()) {
      const interaction = { ...target, state };
      const old = differenceOf('before', interaction);
      const next = differenceOf('after', interaction);
      const pair = JSON.stringify([old, next]);

      if (old === next || seen.has(pair)) continue;
      seen.add(pair);
      changed.push(interaction);
    }
  }

  return changed;
};

const bookingPage = () => {
  const days = Array.from({ length: 35 }, (_, day) => ({
    path: [2, 1, Math.floor(day / 7), day % 7],
    label: `${day + 1}`,
  }));
  const slots = Array.from({ length: 36 }, (_, slot) => ({ path: [2, 2, slot], label: `${9 + slot / 4} Uhr` }));
  const buttons = [
    { path: [0, 0], label: 'Termin buchen' },
    { path: [3, 0], label: 'Anfragen' },
  ];
  const kinds = new Map<string, string>([
    ...days.map(({ path }) => [path.join('.'), 'day'] as const),
    ...slots.map(({ path }) => [path.join('.'), 'slot'] as const),
    ...buttons.map(({ path }) => [path.join('.'), `button ${path.join('.')}`] as const),
  ]);
  const snapshots = { count: 0 };
  const run = (oldLoop: boolean, changedKind: string) => {
    const options = {
      targetsOf: () => [...buttons, ...days, ...slots],
      signatureOf: ({ path }: ComparedTarget) => kinds.get(path.join('.')) ?? path.join('.'),
      differenceOf: (side: 'before' | 'after', { path }: ComparedInteraction<State>) => {
        snapshots.count++;
        const kind = kinds.get(path.join('.'));

        return JSON.stringify([path, side === 'after' && kind === changedKind ? 'brand' : 'neutral']);
      },
    };

    snapshots.count = 0;
    const changed = oldLoop ? oldChangedInteractionsOf(options) : changedInteractionsOf({ states: STATES, ...options });

    return { changed, snapshots: snapshots.count };
  };

  return { run, targets: buttons.length + days.length + slots.length };
};

test('a page of repeated calendar days and slots takes one snapshot pair per distinct target and state', () => {
  const page = bookingPage();
  const { snapshots } = page.run(false, 'day');

  assert.ok(page.targets > 70);
  assert.ok(snapshots <= 2 * 4 * STATES.length, `${snapshots} snapshots for ${page.targets} targets`);
});

test('dropping repeated targets keeps the first changed interaction of every state', () => {
  const page = bookingPage();

  for (const kind of ['day', 'slot', 'button 3.0', 'none']) {
    const firstOf = (changed: ComparedInteraction<State>[]) =>
      STATES.map((state) => changed.find((interaction) => interaction.state === state) ?? null);

    assert.deepEqual(firstOf(page.run(false, kind).changed), firstOf(page.run(true, kind).changed), kind);
  }
});
