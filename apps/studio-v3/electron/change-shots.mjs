import { join } from 'node:path';
import { shotOf } from './size-check.mjs';

const DEVICES = ['desktop', 'phone'];
const NEIGHBOUR = 80;
const MAX_HEIGHT = 2400;
const NOISE = 1;
const PAGE_NOW = 'jetzt';
const PAGE_AGAIN = 'jetzt-nochmal';
const PAGE_HOVERED = 'jetzt-hover';
const MEMBER_GONE = 'Nicht zu setzen: ';
const EVERYTHING_HOVERED = { members: {}, parts: [], when: '*:hover' };

/** The name of the state in which the pointer is on all of a page at the same time. */
export const HOVER = 'Hover';

const isSameRow = (before, after, beforeRow, afterRow, [left, right] = [0, after.width]) => {
  const [one, other] = [
    before.data.subarray((beforeRow * before.width + left) * 4, (beforeRow * before.width + right) * 4),
    after.data.subarray((afterRow * after.width + left) * 4, (afterRow * after.width + right) * 4),
  ];

  return one.equals(other) || one.every((value, at) => Math.abs(value - other[at]) <= NOISE);
};

/** The rows of `after` between those it shares with `before` at the top and at the bottom, `{ top, bottom }` with `bottom` left out; null when both pictures (`{ width, height, data }`, four bytes a pixel) are the same. A row of `before` that `isIgnored` counts as shared. */
export const changedRowsOf = (before, after, isIgnored = () => false) => {
  if (before.width !== after.width) return { top: 0, bottom: after.height };
  const shared = Math.min(before.height, after.height);
  const isShared = (beforeRow, afterRow) => isSameRow(before, after, beforeRow, afterRow) || isIgnored(beforeRow);
  let top = 0;
  while (top < shared && isShared(top, top)) top++;
  if (top === shared && before.height === after.height) return null;
  let below = 0;
  while (below < shared - top && isShared(before.height - 1 - below, after.height - 1 - below)) below++;

  return { top, bottom: after.height - below };
};

/** The changed rows of `after`, without what already differs between `pages`, two pictures of the page as it is. */
const steadyRowsOf = (pages, after) => {
  const [one, again] = pages;
  const isUnsteady = (row) =>
    one.width === again.width && one.height === again.height && !isSameRow(one, again, row, row);
  const ranges = pages.map((page) => changedRowsOf(page, after, isUnsteady));
  if (ranges.includes(null)) return null;
  const top = Math.max(...ranges.map((rows) => rows.top));

  return { top, bottom: Math.max(top, Math.min(...ranges.map((rows) => rows.bottom))) };
};

/** The rows of section `id` in `after` and the first one that changed, `{ top, bottom, start }`; null while its own box looks the same. */
const changedSectionOf = (before, after, id) => {
  const [was, is] = [before, after].map(({ sections }) => sections.find((section) => section.id === id));
  if (!is) return null;
  const rows = { top: is.y, bottom: is.y + is.height };
  if (!was || Math.round(was.width) !== Math.round(is.width) || Math.round(was.x) !== Math.round(is.x)) {
    return { ...rows, start: is.y };
  }
  const columns = [Math.max(0, Math.ceil(is.x)), Math.min(before.width, after.width, Math.floor(is.x + is.width))];
  const [wasTop, isTop] = [was, is].map(({ y }) => Math.max(0, Math.ceil(y)));
  const shared = Math.min(Math.floor(was.y + was.height) - wasTop, Math.floor(is.y + is.height) - isTop);
  let row = 0;
  while (row < shared && isSameRow(before, after, wasTop + row, isTop + row, columns)) row++;
  if (row >= shared && Math.round(was.height) === Math.round(is.height)) return null;

  return { ...rows, start: isTop + row };
};

const newSectionOf = (before, after, rows) => {
  const added = after.sections.find(
    ({ id, y, height }) =>
      y < Math.max(rows.bottom, rows.top + 1) &&
      y + height > rows.top &&
      !before.sections.some((section) => section.id === id),
  );

  return added ? { top: added.y, bottom: added.y + added.height } : null;
};

/** The rows to show of a page `height` tall: `top` to `bottom` with a little of their neighbours. More than fits in one picture starts at `start`, unless they are shown `whole`. */
export const placeOf = (height, { top, bottom, start = top }, whole = false) => {
  const isTall = !whole && bottom - top > MAX_HEIGHT - 2 * NEIGHBOUR;
  const from = Math.max(0, Math.floor(isTall ? start : top) - NEIGHBOUR);
  const to = Math.min(height, Math.ceil(bottom) + NEIGHBOUR);

  return { top: from, bottom: whole ? to : Math.min(to, from + MAX_HEIGHT) };
};

/** The rows to show of a page `height` tall whose presses opened `opened`: one screen with the opened content in its middle. Content taller than that starts at its top. */
export const openedPlaceOf = (height, { top, bottom, screen }) => {
  const from = Math.round(Math.min((top + bottom - screen) / 2, top));
  const start = Math.max(0, Math.min(from, height - Math.round(screen)));

  return { top: start, bottom: Math.min(height, start + Math.round(screen)) };
};

const NAMED_BY_TEXT = ['cut', 'tiny', 'broken-image', 'not-drawn'];
const findingKeyOf = ({ kind, sectionId, element, text }) =>
  JSON.stringify([kind, sectionId, element, NAMED_BY_TEXT.includes(kind) ? text : null]);

/** The findings of `after` the page of before does not have already. */
const newFindingsOf = (before, after) => {
  const known = new Set(before.findings.map(findingKeyOf));

  return after.findings.filter((finding) => !known.has(findingKeyOf(finding)));
};

/** The picture of the page as it is on `device`, drawn once for each `pageNow` and `id`. */
const pageShotOf = ({ state, device, pageNow, renderBitmaps, id = PAGE_NOW, drawn: variant = null }) => {
  const key = `${id}:${device}`;
  if (!pageNow.has(key)) {
    const drawn = shotOf({ state, id, component: state.page.component, device, renderBitmaps, drawn: variant });
    pageNow.set(key, drawn);
    drawn.catch(() => pageNow.delete(key));
  }

  return pageNow.get(key);
};

/** Saves the rows `shown` of `after`, a tall range in several pictures, and returns them. */
const savedShotsOf = async ({ after, shown, id, device, dir, savePng }) => {
  const { width } = after;
  const pictures = shown.flatMap(({ top, bottom }) =>
    Array.from({ length: Math.ceil((bottom - top) / MAX_HEIGHT) }, (_, at) => ({
      top: top + at * MAX_HEIGHT,
      height: Math.min(MAX_HEIGHT, bottom - top - at * MAX_HEIGHT),
    })),
  );
  const shots = [];
  for (const [at, { top, height }] of pictures.entries()) {
    const path = join(dir, `${id}-${device}${at ? `-${at + 1}` : ''}.png`);
    await savePng(path, { width, height, bitmap: after.data.subarray(top * width * 4, (top + height) * width * 4) });
    shots.push({ device, width, height, path });
  }

  return shots;
};

/** Every changed place of `after`, top to bottom; places that overlap share one picture while they fit in it. */
const changedPlacesOf = (pages, after) => {
  const sections = after.sections.flatMap(({ id }) => {
    const found = pages.map((page) => changedSectionOf(page, after, id));

    return found.includes(null) ? [] : [found[0]];
  });
  const rows = sections.length ? null : steadyRowsOf(pages, after);
  const places = [];
  for (const one of [...sections, ...(rows ? [rows] : [])].sort((a, b) => a.top - b.top)) {
    const place = placeOf(after.height, one);
    const last = places.at(-1);
    if (last && place.top <= last.bottom && Math.max(last.bottom, place.bottom) - last.top <= MAX_HEIGHT)
      last.bottom = Math.max(last.bottom, place.bottom);
    else places.push(place);
  }

  return places;
};

/**
 * `shots`, the pictures of each changed place of a page variant, and `unchanged`, the devices where it looks as before.
 * `before` and `after` are `{ state, drawn }`, `drawn` the variant as `state` lists it. `drawId` has to differ for each
 * call with another content; `drawnBefore` keeps the pictures of `before` between calls.
 */
export const variantShotsOf = async ({ before, after, id, drawId, drawnBefore, dir, renderBitmaps, savePng }) => {
  const shots = [];
  const unchanged = [];
  for (const device of DEVICES) {
    const shotBefore = (at) => {
      const { state, drawn } = before;
      const input = { state: { ...state, page: drawn.page }, drawn, device, pageNow: drawnBefore, renderBitmaps };

      return pageShotOf({ ...input, id: `${id}-${at}` });
    };
    const was = await shotBefore(PAGE_NOW);
    const { state, drawn } = after;
    const is = await shotOf({ state, id: drawId, component: drawn.page.component, drawn, device, renderBitmaps });
    const places = changedRowsOf(was, is) ? changedPlacesOf([was, await shotBefore(PAGE_AGAIN)], is) : [];
    if (!places.length) {
      unchanged.push(device);
      continue;
    }
    const { opened } = is;
    const isShown = !opened || places.some(({ top, bottom }) => opened.top >= top && opened.bottom <= bottom);
    const shown = [...places, ...(isShown ? [] : [openedPlaceOf(is.height, opened)])];
    shots.push(...(await savedShotsOf({ after: is, shown, id, device, dir, savePng })));
  }

  return { shots, unchanged };
};

export const showsAtRest = ({ members, parts, press, when }) =>
  !Object.keys(members).length && !parts.length && !press && !when;

/**
 * `shots`, a picture of each of the `drawings` of the page with `component` where it differs from the page at rest, named by its `state`,
 * and `findings`, what is broken only there. `drawId` has to differ for each call with another content.
 */
export const openedShotsOf = async ({
  state,
  id,
  drawId,
  component: shown,
  drawn = null,
  drawings,
  dir,
  renderBitmaps,
  savePng,
}) => {
  const shots = [];
  const findings = [];
  const undrawn = new Map();
  const states = drawings.filter(({ condition, error }) => !error && !showsAtRest(condition));
  if (!states.length) return { shots, findings, undrawn: [] };
  for (const device of DEVICES) {
    const drawnAs = (name, own) =>
      shotOf({ state, id: `${drawId}-${name}`, component: own, drawn, device, renderBitmaps });
    const rest = await drawnAs('zu', { ...shown, condition: undefined });
    for (const { id: stateId, name, condition } of states) {
      if (undrawn.has(stateId)) continue;
      const leave = (reason) => undrawn.set(stateId, { id: stateId, name, reason });
      let after;
      try {
        after = await drawnAs(`auf-${stateId}`, { ...shown, condition });
      } catch (error) {
        leave(error.message);
        continue;
      }
      const added = newFindingsOf(rest, after);
      const broken = added.find(({ kind }) => kind === 'not-drawn');
      if (broken) {
        leave(broken.text ?? 'wird nicht fertig gezeichnet');
        continue;
      }
      findings.push(...added);
      const rows = after.opened ? null : changedRowsOf(rest, after);
      if (!after.opened && !rows) continue;
      const place = after.opened ? openedPlaceOf(after.height, after.opened) : placeOf(after.height, rows);
      const saved = await savedShotsOf({ after, shown: [place], id: `${id}-auf-${stateId}`, device, dir, savePng });
      shots.push(...saved.map((shot) => ({ ...shot, state: name })));
    }
  }

  return { shots, findings, undrawn: [...undrawn.values()] };
};

/**
 * Which of the `drawings` of the page as it is throw with `component` in its place, as `{ id, name, reason }`. One that
 * throws on the page itself is left out, and so is one that presses or sets what `component` no longer has. `drawId` has to differ
 * for each call with another content; `pageNow` as in `changeShotsOf`.
 */
export const undrawnStatesOf = async ({ state, drawId, component, drawings, pageNow, renderBitmaps }) => {
  const [device] = DEVICES;
  const thrownIn = (shot) =>
    shot.then(
      ({ findings }) =>
        findings.find(({ kind, text }) => kind === 'not-drawn' && text && !text.startsWith(MEMBER_GONE))?.text ?? null,
      () => null,
    );
  const undrawn = [];
  for (const { id, name, condition, error } of drawings) {
    if (error || showsAtRest(condition)) continue;
    const own = { ...component, condition };
    const reason = await thrownIn(
      shotOf({ state, id: `${drawId}-steht-${id}`, component: own, device, renderBitmaps }),
    );
    if (!reason) continue;
    const page = { ...state.page, component: { ...state.page.component, condition } };
    const now = pageShotOf({ state: { ...state, page }, device, pageNow, renderBitmaps, id: `${PAGE_NOW}-${id}` });
    if (!(await thrownIn(now))) undrawn.push({ id, name, reason });
  }

  return undrawn;
};

/** The ranges of rows in `rows` where two pictures of the same size differ; those that share their neighbours are one. */
const changedRangesOf = (before, after, { top, bottom }) => {
  const ranges = [];
  for (let row = Math.max(0, Math.floor(top)); row < Math.min(after.height, bottom); row++) {
    if (isSameRow(before, after, row, row)) continue;
    const last = ranges.at(-1);
    if (last && row - last.bottom <= 2 * NEIGHBOUR) last.bottom = row + 1;
    else ranges.push({ top: row, bottom: row + 1 });
  }

  return ranges;
};

/**
 * `shots`, the places of the page with `component` that look different under the pointer, all at the same time, named by the state `HOVER`.
 * With `pageNow` (see `changeShotsOf`) only those that differ from the page as it is under the pointer.
 */
export const hoverShotsOf = async ({
  state,
  id,
  drawId,
  component: shown,
  drawn = null,
  pageNow = null,
  dir,
  renderBitmaps,
  savePng,
}) => {
  const [device] = DEVICES;
  const drawnAs = (name, component, more = { drawn }) =>
    shotOf({ state, id: `${drawId}-${name}`, component, device, renderBitmaps, ...more });
  const under = await drawnAs('hover', { ...shown, condition: EVERYTHING_HOVERED });
  let rows = { top: 0, bottom: under.height };
  if (pageNow) {
    const key = `${PAGE_HOVERED}:${device}`;
    if (!pageNow.has(key)) {
      const now = shotOf({
        state,
        id: PAGE_HOVERED,
        component: { ...state.page.component, condition: EVERYTHING_HOVERED },
        device,
        renderBitmaps,
      });
      pageNow.set(key, now);
      now.catch(() => pageNow.delete(key));
    }
    rows = changedRowsOf(await pageNow.get(key), under);
    if (!rows) return { shots: [] };
  }
  const rest = await drawnAs('ohne-hover', { ...shown, condition: undefined });
  const moved = changedRowsOf(rest, under);
  if (!moved) return { shots: [] };
  const isSameSize = rest.width === under.width && rest.height === under.height;
  const places = (isSameSize ? changedRangesOf(rest, under, rows) : [moved]).map((range) =>
    placeOf(under.height, range, true),
  );
  const saved = await savedShotsOf({ after: under, shown: places, id: `${id}-hover`, device, dir, savePng });

  return { shots: saved.map((shot) => ({ ...shot, state: HOVER })) };
};

/** Draws the page as it is on each device into `pageNow`, ahead of `changeShotsOf`. */
export const drawPageNow = (input) => Promise.all(DEVICES.map((device) => pageShotOf({ ...input, device })));

/**
 * `shots`, the pictures of the changed place of each device where a page with `component` in place of its own looks different, `findings`, what is broken there and was not before, `unchanged`, the devices where it looks the same, and `places`, the changed rows of every other device, empty while each of them is in the section itself.
 * The place is `section` when its own box changed, else the rows that changed: these need a second picture of the page as it is, to leave out what it does not draw the same way twice.
 * What a `press` of `component` opened is shown instead, wherever it stands on the page; a new section stays and gets it as a further picture when it lies outside.
 * `pageNow` keeps the pictures of the page as it is between the alternatives of one round. A new section (`isNew`) is shown whole, in several pictures when it is tall.
 */
export const changeShotsOf = async ({
  state,
  id,
  section,
  isNew = false,
  component,
  pageNow,
  dir,
  renderBitmaps,
  savePng,
}) => {
  const shots = [];
  const findings = [];
  const unchanged = [];
  const places = {};
  let isElsewhere = false;
  for (const device of DEVICES) {
    const before = await pageShotOf({ state, device, pageNow, renderBitmaps });
    const after = await shotOf({ state, id, component, device, renderBitmaps });
    const rows = changedRowsOf(before, after);
    const changedSection =
      rows && (isNew ? newSectionOf(before, after, rows) : changedSectionOf(before, after, section));
    const changed =
      changedSection ??
      (rows &&
        steadyRowsOf([before, await pageShotOf({ state, device, pageNow, renderBitmaps, id: PAGE_AGAIN })], after));
    if (!changed) {
      findings.push(...after.findings.filter(({ kind }) => ['press-missing', 'still-drawing'].includes(kind)));
      unchanged.push(device);
      continue;
    }
    findings.push(...newFindingsOf(before, after));
    places[device] = { top: changed.top, bottom: changed.bottom };
    isElsewhere ||= !changedSection;
    const place = placeOf(after.height, changed, isNew);
    const { opened } = after;
    const isInPlace = opened && isNew && opened.top >= place.top && opened.bottom <= place.bottom;
    const shown = [
      ...(opened && !isNew ? [] : [place]),
      ...(opened && !isInPlace ? [openedPlaceOf(after.height, opened)] : []),
    ];
    shots.push(...(await savedShotsOf({ after, shown, id, device, dir, savePng })));
  }

  return { shots, findings, unchanged, places: isElsewhere ? places : {} };
};
