import { join } from 'node:path';
import { shotOf } from './size-check.mjs';

const DEVICES = ['desktop', 'phone'];
const NEIGHBOUR = 80;
const MAX_HEIGHT = 2400;
const NOISE = 1;

const isSameRow = (before, after, beforeRow, afterRow) => {
  const bytes = after.width * 4;
  const [one, other] = [
    before.data.subarray(beforeRow * bytes, (beforeRow + 1) * bytes),
    after.data.subarray(afterRow * bytes, (afterRow + 1) * bytes),
  ];

  return one.equals(other) || one.every((value, at) => Math.abs(value - other[at]) <= NOISE);
};

/** The rows of `after` between those it shares with `before` at the top and at the bottom, `{ top, bottom }` with `bottom` left out; null when both pictures (`{ width, height, data }`, four bytes a pixel) are the same. */
export const changedRowsOf = (before, after) => {
  if (before.width !== after.width) return { top: 0, bottom: after.height };
  const shared = Math.min(before.height, after.height);
  let top = 0;
  while (top < shared && isSameRow(before, after, top, top)) top++;
  if (top === shared && before.height === after.height) return null;
  let below = 0;
  while (below < shared - top && isSameRow(before, after, before.height - 1 - below, after.height - 1 - below)) below++;

  return { top, bottom: after.height - below };
};

/** The rows to show of a changed page: the box of `section`, else of the first section the change touches, with a little of its neighbours. A new section is the one not in `known`, the ids of before. */
export const placeOf = ({ height, sections }, rows, section, known = null) => {
  const touched = sections.filter(
    (one) => one.y < Math.max(rows.bottom, rows.top + 1) && one.y + one.height > rows.top,
  );
  const box = known
    ? touched.find(({ id }) => !known.includes(id))
    : (touched.find(({ id }) => id === section) ?? touched[0]);
  const [from, to] = box ? [box.y, box.y + box.height] : [rows.top, rows.bottom];
  if (known)
    return { top: Math.max(0, Math.floor(from) - NEIGHBOUR), bottom: Math.min(height, Math.ceil(to) + NEIGHBOUR) };
  // A place taller than the picture starts where the change does.
  const start = to - from > MAX_HEIGHT - 2 * NEIGHBOUR ? Math.max(from, rows.top) : from;
  const top = Math.max(0, Math.floor(start) - NEIGHBOUR);

  return { top, bottom: Math.min(height, Math.ceil(to) + NEIGHBOUR, top + MAX_HEIGHT) };
};

const NAMED_BY_TEXT = ['cut', 'tiny', 'broken-image', 'not-drawn'];
const findingKeyOf = ({ kind, sectionId, element, text }) =>
  JSON.stringify([kind, sectionId, element, NAMED_BY_TEXT.includes(kind) ? text : null]);

/** The findings of `after` the page of before does not have already. */
const newFindingsOf = (before, after) => {
  const known = new Set(before.findings.map(findingKeyOf));

  return after.findings.filter((finding) => !known.has(findingKeyOf(finding)));
};

/** The picture of the page as it is on `device`, drawn once for each `pageNow`. */
const pageShotOf = ({ state, device, pageNow, renderBitmaps }) => {
  if (!pageNow.has(device)) {
    const drawn = shotOf({ state, id: 'jetzt', component: state.page.component, device, renderBitmaps });
    pageNow.set(device, drawn);
    drawn.catch(() => pageNow.delete(device));
  }

  return pageNow.get(device);
};

/** Draws the page as it is on each device into `pageNow`, ahead of `changeShotsOf`. */
export const drawPageNow = (input) => Promise.all(DEVICES.map((device) => pageShotOf({ ...input, device })));

/**
 * `shots`, the pictures of the changed place of each device where a page with `component` in place of its own looks different, and `findings`, what is broken there and was not before.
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
  for (const device of DEVICES) {
    const before = await pageShotOf({ state, device, pageNow, renderBitmaps });
    const after = await shotOf({ state, id, component, device, renderBitmaps });
    const rows = changedRowsOf(before, after);
    if (!rows) continue;
    findings.push(...newFindingsOf(before, after));
    const place = placeOf(after, rows, section, isNew ? before.sections.map((one) => one.id) : null);
    const { width } = after;
    for (let { top } = place, part = 1; top < place.bottom; top += MAX_HEIGHT, part++) {
      const height = Math.min(MAX_HEIGHT, place.bottom - top);
      const path = join(dir, `${id}-${device}${part > 1 ? `-${part}` : ''}.png`);
      await savePng(path, { width, height, bitmap: after.data.subarray(top * width * 4, (top + height) * width * 4) });
      shots.push({ device, width, height, path });
    }
  }

  return { shots, findings };
};
