import assert from 'node:assert/strict';
import { test } from 'node:test';
import { revealNextTab } from './reveal-own-part.mts';

const tabOf = (selected: boolean, disabled = false) => ({
  selected,
  clicks: 0,
  getAttribute(name: string) {
    if (name === 'aria-selected') return String(this.selected);
    if (name === 'aria-disabled') return disabled ? 'true' : null;

    return null;
  },
  click() {
    this.clicks++;
  },
});

const scopeOf = (tabs: ReturnType<typeof tabOf>[]) => ({ querySelectorAll: () => tabs });

test('series-about in the tab "Über die Reihe" while "Folgen" is selected: the other tab is selected', () => {
  const folgen = tabOf(true);
  const about = tabOf(false);

  assert.equal(revealNextTab(scopeOf([folgen, about])), true);
  assert.deepEqual([folgen.clicks, about.clicks], [0, 1]);
});

test('every tab is selected once, then nothing is left to reveal', () => {
  const tabs = [tabOf(true), tabOf(false), tabOf(false)];
  const scope = scopeOf(tabs);

  assert.deepEqual([revealNextTab(scope), revealNextTab(scope), revealNextTab(scope)], [true, true, false]);
  assert.deepEqual(
    tabs.map((tab) => tab.clicks),
    [0, 1, 1],
  );
});

test('a disabled tab is skipped and a page without tabs reveals nothing', () => {
  const disabled = tabOf(false, true);

  assert.equal(revealNextTab(scopeOf([tabOf(true), disabled])), false);
  assert.equal(disabled.clicks, 0);
  assert.equal(revealNextTab(scopeOf([])), false);
});
