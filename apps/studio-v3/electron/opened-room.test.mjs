import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { firstOriginOf, isLaidOut, laidOutOf, makeRoomFor } from '../src/canvas/sdk-use-place.ts';

const renderer = {
  setCssProperties: (element, styles) => {
    for (const [name, value] of Object.entries(styles)) element.style.setProperty(name, value);
  },
};
/** The part of the browser's matrix that Studio reads, jsdom has none. */
globalThis.DOMMatrix = class {
  constructor(text) {
    [this.e = 0, this.f = 0] = (text.match(/-?[\d.]+(?=px)/gu) ?? []).map(Number);
  }
};
const px = (element, name) => parseFloat(element.style.getPropertyValue(name)) || 0;
const boxOf = ({ left, top, width, height }) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

/** Uses that stand `across` or below each other, each with a pane that follows its use only on a scroll of the window. */
const drawingOf = (t, { across, count, title = 0, use, pane, entering = 0, hidden = -1, tall = 0, untitled }) => {
  const isTitled = () => !!title && !untitled?.();
  const row = title
    ? '<div data-use-row><p data-use-title></p><i></i></div>'
    : '<div data-use-cell><i><u></u></i></div>';
  const { window } = new JSDOM(`<main>${row.repeat(count)}</main>${'<aside></aside>'.repeat(count)}`);
  const { document } = window;
  for (const name of ['Event', 'getComputedStyle', 'Element', 'Text']) {
    const own = globalThis[name];
    globalThis[name] = window[name];
    t.after(() => (globalThis[name] = own));
  }
  const ownStyle = globalThis.getComputedStyle;
  const moving = (one) => (one === panes[0] ? entering : 0);
  globalThis.getComputedStyle = (one) =>
    panes.includes(one)
      ? {
          transform: `translate3d(${placed[panes.indexOf(one)].left}px, ${placed[panes.indexOf(one)].top + moving(one)}px, 0)`,
        }
      : ownStyle(one);
  const drawing = document.querySelector('main');
  const rows = [...drawing.children];
  const panes = [...document.querySelectorAll('aside')];
  const sizeOf = (one) => ({
    width: px(one, 'padding-left') + use.width + px(one, 'padding-right'),
    height:
      (isTitled() && title + px(one.firstElementChild, 'margin-bottom')) +
      px(one, 'padding-top') +
      Math.max(use.height, tall) +
      px(one, 'padding-bottom'),
  });
  const nowhere = boxOf({ left: 0, top: 0, width: 0, height: 0 });
  const rowBox = (at) => {
    if (at === hidden) return nowhere;
    const before = rows
      .slice(0, at)
      .filter((_, other) => other !== hidden)
      .map(sizeOf);
    const sum = (side) => before.reduce((all, size) => all + size[side] + 24, 0);

    return boxOf({ left: across ? sum('width') : 0, top: across ? 0 : sum('height'), ...sizeOf(rows[at]) });
  };
  const useBox = (at) => {
    if (at === hidden) return nowhere;
    const { left, top } = rowBox(at);
    const above = isTitled() && title + px(rows[at].firstElementChild, 'margin-bottom');

    return boxOf({
      left: left + px(rows[at], 'padding-left'),
      top: top + above + px(rows[at], 'padding-top'),
      ...use,
    });
  };
  const placed = [];
  const place = () =>
    panes.forEach((one, at) => {
      const { left, top } = useBox(at);
      placed[at] = boxOf({ ...pane, left: left + pane.left, top: top + pane.top });
      one.style.transform = `translate3d(${placed[at].left}px, ${placed[at].top}px, 0)`;
    });
  place();
  window.addEventListener('scroll', place);
  drawing.getBoundingClientRect = () => boxOf({ left: 0, top: 0, width: 1000, height: 1000 });
  Object.defineProperty(drawing, 'offsetWidth', { value: 1000 });
  rows.forEach((one, at) => {
    one.getBoundingClientRect = () => rowBox(at);
    one.getClientRects = () => (at === hidden ? [] : [rowBox(at)]);
    one.querySelector('i').getBoundingClientRect = () => useBox(at);
    const child = one.querySelector('u');
    if (child) child.getBoundingClientRect = () => boxOf({ ...useBox(at), height: tall });
    if (title) {
      const titleBox = () =>
        isTitled() ? boxOf({ left: rowBox(at).left, top: rowBox(at).top, width: use.width, height: title }) : nowhere;
      one.firstElementChild.getBoundingClientRect = titleBox;
      one.firstElementChild.getClientRects = () => (isTitled() ? [titleBox()] : []);
    }
  });
  panes.forEach(
    (one, at) => (one.getBoundingClientRect = () => boxOf({ ...placed[at], top: placed[at].top + moving(one) })),
  );
  const opened = panes.map((one, at) => ({ pane: one, origin: rows[at].querySelector('i') }));

  return {
    makeRoom: () => makeRoomFor(drawing, { opened, renderer }),
    rooms: () => rows.map((one) => [one.getAttribute('style'), one.firstElementChild.getAttribute('style')].join(' ')),
  };
};

const DRAWINGS = {
  'a joinery whose fields stand beside each other under wide panes': {
    across: true,
    count: 4,
    use: { width: 180, height: 50 },
    pane: { left: -46, top: -58, width: 272, height: 48 },
    side: /padding-left: 46px/u,
  },
  'a club whose titled buttons stand below each other with a list on the left': {
    across: false,
    count: 5,
    title: 20,
    use: { width: 90, height: 32 },
    pane: { left: -120, top: -10, width: 110, height: 200 },
    side: /padding-left: 120px/u,
  },
};

for (const [name, { side, ...options }] of Object.entries(DRAWINGS))
  test(`${name}: each use gets the room of its own pane at once, however many stand before it`, (t) => {
    const { makeRoom, rooms } = drawingOf(t, options);
    makeRoom();
    const first = rooms();
    assert.match(first[0], side);
    assert.deepEqual(first, Array(options.count).fill(first[0]));
    makeRoom();
    assert.deepEqual(rooms(), first);
  });

for (const [name, { side, ...options }] of Object.entries(DRAWINGS))
  test(`${name}: a pane read while it still moves in leaves its use the same room as the others`, (t) => {
    const { makeRoom, rooms } = drawingOf(t, { ...options, entering: 4 });
    makeRoom();
    const first = rooms();
    assert.match(first[0], side);
    assert.deepEqual(first, Array(options.count).fill(first[0]));
    makeRoom();
    assert.deepEqual(rooms(), first);
  });

for (const [name, { side, ...options }] of Object.entries(DRAWINGS))
  test(`${name}: a use that is not laid out gets no room, however often the others are measured`, (t) => {
    const { makeRoom, rooms } = drawingOf(t, { ...options, hidden: 1 });
    makeRoom();
    const [first, hidden, ...others] = rooms();
    assert.match(first, side);
    assert.deepEqual(others, Array(options.count - 2).fill(first));
    assert.doesNotMatch(hidden, /px/u);
    makeRoom();
    assert.deepEqual(rooms(), [first, hidden, ...others]);
  });

for (const [name, options] of Object.entries({
  'a joinery': {
    count: 1,
    title: 20,
    use: { width: 180, height: 50 },
    pane: { left: 0, top: -58, width: 120, height: 48 },
  },
  'a gate control': {
    count: 3,
    title: 26,
    use: { width: 90, height: 32 },
    pane: { left: 0, top: -90, width: 60, height: 80 },
  },
}))
  test(`${name}: the row holds the room above its use while its title is not laid out, and gives it back to the title`, (t) => {
    let isLeftOut = true;
    const { makeRoom, rooms } = drawingOf(t, { ...options, across: false, untitled: () => isLeftOut });
    const roomAbove = `padding-top: ${-options.pane.top}px`;
    makeRoom();
    const first = rooms();
    for (const room of first) assert.ok(room.includes(roomAbove), room);
    makeRoom();
    assert.deepEqual(rooms(), first);
    isLeftOut = false;
    makeRoom();
    const titled = rooms();
    for (const room of titled) {
      assert.doesNotMatch(room, /padding-top: [1-9]/u);
      assert.match(room, /margin-bottom: [1-9]/u);
    }
    makeRoom();
    assert.deepEqual(rooms(), titled);
  });

test('a workshop whose use holds a taller child: what opens above its lower edge takes no room back', (t) => {
  const { makeRoom, rooms } = drawingOf(t, {
    ...DRAWINGS['a joinery whose fields stand beside each other under wide panes'],
    pane: { left: 20, top: 56, width: 120, height: 40 },
    tall: 240,
  });
  makeRoom();
  for (const room of rooms()) assert.doesNotMatch(room, /margin-bottom/u);
});

test('a club whose use has no width but is laid out gets the room of its pane', (t) => {
  const { makeRoom, rooms } = drawingOf(t, {
    ...DRAWINGS['a joinery whose fields stand beside each other under wide panes'],
    use: { width: 0, height: 50 },
    pane: { left: 0, top: 0, width: 120, height: 40 },
  });
  makeRoom();
  for (const room of rooms()) assert.match(room, /padding-right: 120px/u);
});

test('an element is laid out by its box, not by its width', () => {
  assert.ok(isLaidOut({ getClientRects: () => [boxOf({ left: 0, top: 0, width: 0, height: 0 })] }));
  assert.ok(!isLaidOut({ getClientRects: () => [] }));
});

test('what opens from a pane comes from the origin of the outermost one, and one that holds its own origin ends there', (t) => {
  const { window } = new JSDOM('<button></button><aside><i></i></aside><nav><b></b></nav>');
  const own = globalThis.Element;
  globalThis.Element = window.Element;
  t.after(() => (globalThis.Element = own));
  const [button, outer, inner, inOuter, inInner] = ['button', 'aside', 'nav', 'i', 'b'].map((one) =>
    window.document.querySelector(one),
  );
  const nested = [
    { pane: outer, origin: button },
    { pane: inner, origin: inOuter },
  ];
  assert.equal(firstOriginOf(nested[1], nested), button);
  const held = [{ pane: outer, origin: inOuter }];
  assert.equal(firstOriginOf(held[0], held), inOuter);
  const crossed = [
    { pane: outer, origin: inInner },
    { pane: inner, origin: inOuter },
  ];
  assert.ok([inInner, inOuter].includes(firstOriginOf(crossed[0], crossed)));
});

test('a shop whose menu is open in a hidden row too: neither that menu nor its submenu counts', (t) => {
  const { window } = new JSDOM(
    '<main><button></button><button></button></main><aside><i></i></aside><nav></nav><aside><i></i></aside><nav></nav>',
  );
  const own = globalThis.Element;
  globalThis.Element = window.Element;
  t.after(() => (globalThis.Element = own));
  const all = (query) => [...window.document.querySelectorAll(query)];
  const [shown, hidden] = all('button');
  shown.getClientRects = () => [boxOf({ left: 0, top: 0, width: 80, height: 20 })];
  hidden.getClientRects = () => [];
  const [menu, hiddenMenu] = all('aside');
  const [submenu, hiddenSubmenu] = all('nav');
  const [entry, hiddenEntry] = all('i');
  // Invariant: the entry has a box, as in the window, where the menu of a hidden row is still laid out.
  hiddenEntry.getClientRects = () => [boxOf({ left: 0, top: 0, width: 80, height: 20 })];
  const open = [
    { pane: menu, origin: shown },
    { pane: submenu, origin: entry },
    { pane: hiddenMenu, origin: hidden },
    { pane: hiddenSubmenu, origin: hiddenEntry },
  ];
  assert.deepEqual(laidOutOf(open, window.document.querySelector('main')), [
    { pane: menu, origin: shown },
    { pane: submenu, origin: shown },
  ]);
});
