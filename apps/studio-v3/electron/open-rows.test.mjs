import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import {
  foldOpenRows,
  initialOpenRows,
  markOpenRows,
  nextOpenRows,
  openValuesOf,
  reconcileOpenRows,
} from '../src/app/open-rows.ts';
import { outlineRowsOf } from '../src/app/page-outline.ts';
import { outlineOf } from '../src/canvas/page-outline-dom.ts';

const row = (value, children = [], label = value) => ({ value, label, children });

const fixtureRows = (fixture, sections) => {
  const file = new URL(`./fixtures/split-pages/${fixture}/pages/start/layouts-round-1/seite.html`, import.meta.url);
  const { window } = new JSDOM(readFileSync(file, 'utf8'));
  const names = [
    'Element',
    'Node',
    'SVGElement',
    'SVGSVGElement',
    'HTMLCanvasElement',
    'HTMLInputElement',
    'HTMLSelectElement',
    'HTMLTextAreaElement',
    'getComputedStyle',
  ];
  const globals = names.map((name) => [name, globalThis[name]]);
  for (const name of names) globalThis[name] = window[name];
  window.Element.prototype.checkVisibility = () => true;
  window.Element.prototype.getBoundingClientRect = () => ({ width: 100, height: 100 });
  try {
    return sections.map((id) => {
      const section = window.document.querySelector(`[data-section="${id}"]`);
      assert.ok(section);
      const value = `${fixture}/${id}`;
      const label = section.dataset.name;

      return row(value, outlineRowsOf(outlineOf(section, label), { parent: value, names: new Map() }), label);
    });
  } finally {
    for (const [name, value] of globals) {
      if (value === undefined) delete globalThis[name];
      else globalThis[name] = value;
    }
    window.close();
  }
};

const fixtures = [
  { fixture: 'tischlerei', sections: ['kopf', 'fragen'] },
  { fixture: 'lagerleitstand', sections: ['werkzeuge', 'kennzahlen'] },
].map(({ fixture, sections }) => ({ fixture, rows: fixtureRows(fixture, sections) }));

for (const { fixture, rows } of fixtures) {
  const [first, second] = rows;
  const branch = first.children.find(({ children }) => children.length);
  const otherBranch = second.children.find(({ children }) => children.length);
  const [leaf] = branch.children;
  const [otherLeaf] = otherBranch.children;
  const firstWay = [first.value, branch.value];
  const open = (state) => openValuesOf(state, rows);
  const mark = (state, value) => markOpenRows(state, { rows, value });
  const fold = (state, opened) => foldOpenRows(state, { rows, shown: open(state), opened });

  test(`${fixture} starts with root rows and follows successive marks`, () => {
    const start = initialOpenRows();
    assert.deepEqual(open(start), []);
    const marked = mark(start, leaf.value);
    assert.deepEqual(open(marked), firstWay);
    assert.deepEqual(mark(marked, leaf.value), marked);
    const moved = mark(marked, otherLeaf.value);
    assert.deepEqual(open(moved), [second.value, otherBranch.value]);
    assert.deepEqual(open(mark(moved, null)), []);
  });

  test(`${fixture} reveals the represented parent when the mark has no row`, () => {
    const start = mark(initialOpenRows(), leaf.value);
    const closed = fold(start, [first.value]);
    const represented = mark(closed, branch.value);
    assert.deepEqual(open(represented), [first.value]);
    assert.ok(represented.closedByHand.has(branch.value));
  });

  test(`${fixture} keeps an automatic row after a hand closes and reopens it`, () => {
    const marked = mark(initialOpenRows(), leaf.value);
    const closed = fold(marked, [first.value]);
    const reopened = fold(closed, [...firstWay, second.value]);
    assert.deepEqual(open(mark(reopened, null)), [branch.value, second.value]);
    assert.deepEqual(open(marked), firstWay);
  });

  test(`${fixture} keeps a hand-close until a mark needs the branch again`, () => {
    const marked = mark(initialOpenRows(), leaf.value);
    const closed = fold(marked, [branch.value]);
    assert.deepEqual(open(closed), [branch.value]);
    assert.deepEqual(open(reconcileOpenRows(closed, rows)), [branch.value]);
    const moved = mark(closed, otherLeaf.value);
    assert.ok(moved.closedByHand.has(first.value));
    assert.deepEqual(open(mark(moved, leaf.value)), firstWay);
    assert.deepEqual(open(mark(closed, leaf.value)), firstWay);
    assert.deepEqual(open(mark(mark(closed, leaf.value), null)), []);
  });

  test(`${fixture} drops vanished rows and retains hand choices shared by both row sets`, () => {
    const marked = mark(initialOpenRows(), leaf.value);
    const changed = [
      {
        ...first,
        children: first.children.map((child) =>
          child === branch ? { ...branch, children: branch.children.slice(1) } : child,
        ),
      },
      second,
    ];
    assert.deepEqual(openValuesOf(reconcileOpenRows(marked, changed), changed), []);
    const folded = fold(marked, [first.value, second.value, leaf.value, 'missing']);
    const updated = reconcileOpenRows(folded, [{ ...first, children: [] }, second]);
    assert.deepEqual([...updated.closedByHand], []);
    assert.deepEqual([...updated.openedByHand], [second.value]);
    assert.deepEqual(updated.markWay, []);
    assert.deepEqual(open(reconcileOpenRows(updated, rows)), [second.value]);
    assert.deepEqual(open(mark(marked, 'missing')), []);
  });
}

for (const { fixture, rows } of fixtures) {
  const [first, second] = rows;
  const branch = first.children.find(({ children }) => children.length);
  const at = (value, more = {}) => ({ scope: 'a', rows, value, ...more });
  const follow = (steps) =>
    steps.reduce((previous, source) => ({ source, value: nextOpenRows(source, previous) }), undefined);
  const openAt = ({ source, value }) => openValuesOf(value, source.rows);

  test(`${fixture} follows what stands on the canvas`, () => {
    const leaf = branch.children[0].value;
    const way = [first.value, branch.value];
    assert.deepEqual(openAt(follow([at(first.value)])), []);
    assert.deepEqual(openAt(follow([at(leaf)])), way);
    const bare = rows.map((one) => ({ ...one, children: [] }));
    assert.deepEqual(openAt(follow([at(leaf, { rows: bare }), at(leaf)])), way, 'the rows come after the mark');

    const marked = follow([at(leaf)]);
    const closed = foldOpenRows(marked.value, { rows, shown: way, opened: [branch.value, second.value] });
    const redrawn = at(leaf, { rows: structuredClone(rows) });
    assert.deepEqual(openValuesOf(nextOpenRows(redrawn, { ...marked, value: closed }), rows), [
      branch.value,
      second.value,
    ]);
    const other = nextOpenRows(at(null, { scope: 'b' }), { ...marked, value: closed });
    assert.deepEqual(openValuesOf(other, rows), []);
  });
}

test('a different scope starts fresh even when a value is reused', () => {
  const [{ rows: before }, { rows: after }] = fixtures;
  const shared = row('shared', [row('leaf')]);
  const state = foldOpenRows(initialOpenRows(), { rows: [shared, ...before], shown: [], opened: [shared.value] });
  assert.deepEqual(openValuesOf(state, [shared, ...before]), [shared.value]);
  assert.deepEqual(openValuesOf(initialOpenRows(), [shared, ...after]), []);
});

test('a long list opens only the branch and the ancestors needed to reveal the mark', () => {
  const children = Array.from({ length: 1_000 }, (_, i) => row(`row-${i}`, [row(`leaf-${i}`)]));
  const rows = [row('root', children)];
  const target = children.at(-1);
  const start = initialOpenRows();
  assert.deepEqual(openValuesOf(start, rows), []);
  assert.deepEqual(openValuesOf(foldOpenRows(start, { rows, shown: [], opened: ['root'] }), rows), ['root']);
  assert.deepEqual(openValuesOf(markOpenRows(start, { rows, value: target.children[0].value }), rows), [
    'root',
    target.value,
  ]);
});

test('a component standing alone has rows of its own, and the page comes back as a hand left it', () => {
  const page = [row('section', [row('title')]), row('other', [row('text')])];
  const kasten = [row('entries', [row('entry')])];
  const brett = [row('words', [row('word')])];
  const step = (previous, source) => {
    const next = { scope: 'a', value: null, ...source };

    return { source: next, value: nextOpenRows(next, previous) };
  };
  const byHand = ({ source, value }, opened) => ({
    source,
    value: foldOpenRows(value, { rows: source.rows, shown: openValuesOf(value, source.rows), opened }),
  });
  const openOf = ({ source, value }) => openValuesOf(value, source.rows);

  const left = byHand(step(undefined, { rows: page }), ['section']);
  const drawing = step(left, { component: 'kasten', rows: [] });
  const drawn = step(drawing, { component: 'kasten', rows: kasten });
  assert.deepEqual(openOf(drawn), []);
  const opened = byHand(drawn, ['entries']);
  assert.deepEqual(openOf(step(opened, { component: 'kasten', rows: kasten })), ['entries']);
  const inner = step(opened, { component: 'brett', rows: brett, value: 'word' });
  assert.deepEqual(openOf(inner), ['words']);
  assert.deepEqual(openOf(step(inner, { rows: page })), ['section']);
});
