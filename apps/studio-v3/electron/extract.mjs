import { mkdir, readFile, rm } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { serialized } from './adopt.mjs';
import { writeAllAtomic } from './atomic-write.mjs';
import { JSDOM } from 'jsdom';
import {
  COMPONENTS_DIR,
  componentEntriesOf,
  componentsIn,
  composedFilesOf,
  composedPageJsonOf,
  ELEMENTS_DIR,
  elementEntriesOf,
  elementsIn,
  elementsOf,
  partsCssOf,
  PROP_TYPES,
  usesOf,
} from './composed-page.mjs';
import { extractPromptOf, extractRepairPromptOf } from './extract-prompt.mjs';
import { repeatGroupsOf } from './repeats.mjs';
import { freePageOf, pageFilesOf, START_PAGE_ID } from './page.mjs';

/** The chat line when Studio keeps the picked page free; `reason` says why. */
export const extractRefusalOf = (reason) => `Die Seite bleibt eine freie Seite: ${reason}.`;

/** The tools of the component turn. */
export const LIFT_TOOLS = 'Read,Write,Edit,Glob';

/** The `lift` session of `extractElements` over one spawned agent: `spawn(onEvent)` starts it and returns `{ send(text), stop() }`; `send` resolves at the turn's end and rejects on a failed turn, the agent's exit or after `timeoutMs`. */
export function liftSessionOf(spawn, { timeoutMs }) {
  let waiting = null;
  let gone = null;
  const settle = (error) => {
    const current = waiting;
    waiting = null;
    if (!current) return;
    clearTimeout(current.timer);
    if (error) current.reject(new Error(error));
    else current.resolve();
  };
  const agent = spawn((event) => {
    if (event.type === 'turn-end') settle(event.error ?? null);
    if (event.type === 'exit') {
      gone = event.error ?? 'Der Agent wurde beendet.';
      settle(gone);
    }
  });

  return {
    send: (text) =>
      new Promise((resolve, reject) => {
        if (gone) return reject(new Error(gone));
        const timer = setTimeout(() => settle('keine Antwort in der Zeit'), timeoutMs);
        waiting = { resolve, reject, timer };
        agent.send(text);
      }),
    stop: () => {
      settle('abgebrochen');
      agent.stop();
    },
  };
}

const CHANNEL_TOLERANCE = 8;
const PIXEL_SHARE = 0.0002;

/** How two BGRA bitmaps of the same frame differ: `same` while their sizes match and at most 0.02 % of the pixels differ by more than 8 in a channel. */
export function bitmapDiffOf(before, after) {
  if (before.width !== after.width || before.height !== after.height) {
    return { same: false, pixels: null, size: [before.width, before.height, after.width, after.height] };
  }
  let pixels = 0;
  let box = null;
  for (let at = 0; at < before.bitmap.length; at += 4) {
    for (let channel = 0; channel < 4; channel++) {
      if (Math.abs(before.bitmap[at + channel] - after.bitmap[at + channel]) > CHANNEL_TOLERANCE) {
        pixels++;
        const x = (at / 4) % before.width;
        const y = Math.floor(at / 4 / before.width);
        box = box
          ? {
              left: Math.min(box.left, x),
              top: Math.min(box.top, y),
              right: Math.max(box.right, x),
              bottom: Math.max(box.bottom, y),
            }
          : { left: x, top: y, right: x, bottom: y };
        break;
      }
    }
  }

  return { same: pixels <= before.width * before.height * PIXEL_SHARE, pixels, box };
}

const read = (path) => readFile(path, 'utf8').catch(() => null);

const DEVICE_NAMES = { desktop: 'Desktop', phone: 'Mobil' };

/** Splits the free start page of `folder` into its elements, provided its look does not change: Studio stages the elements in `pages/start/extract/`, renders the page before and after in its desktop and phone frame (`look(before, after)` resolves `{ device, same }` per frame) and swaps them in only when every frame is the same; the original files stay as `free.html` and `free.css`. With `lift` (a function that opens an agent session `{ send(text), stop() }`, `send` resolving at the turn's end) the structures the page repeats become components in one agent turn, with one repair turn. Resolves `{ state: 'extracted' | 'refused' | 'skipped', reason?, turnMs? }`. */
export async function extractElements(folder, { look, lift = null }) {
  const files = pageFilesOf(START_PAGE_ID);
  const pagePath = join(folder, files.page);
  const staging = join(folder, files.dir, 'extract');
  await restoreUnfinishedSwap(folder, files);
  const pageText = await read(pagePath);
  if (pageText === null || !isFreeJson(pageText)) return { state: 'skipped' };
  const html = await read(join(folder, files.html));
  const css = (await read(join(folder, files.css))) ?? '';
  const refuse = async (reason) => {
    await rm(staging, { recursive: true, force: true });

    return { state: 'refused', reason };
  };
  try {
    return await splitAndSwap({ folder, files, look, lift, staging, pageText, html, css, refuse });
  } catch (error) {
    return refuse(`Studio konnte sie nicht in Bausteine zerlegen (${error.message})`);
  }
}

const isFreeJson = (text) => {
  try {
    return JSON.parse(text).free === true;
  } catch {
    return false;
  }
};

const FREE_PAGE_JSON = `${JSON.stringify({ free: true }, null, 2)}\n`;

async function restoreUnfinishedSwap(folder, files) {
  const pagePath = join(folder, files.page);
  const text = await read(pagePath);
  let data;
  try {
    data = text === null ? null : JSON.parse(text);
  } catch {
    return;
  }
  if (data?.composed !== true || data.pending !== true) return;
  const free = [await read(join(folder, files.dir, 'free.html')), await read(join(folder, files.dir, 'free.css'))];
  if (free[0] === null) return;
  await writeAllAtomic([
    [join(folder, files.html), free[0]],
    [join(folder, files.css), free[1] ?? ''],
    [pagePath, FREE_PAGE_JSON],
  ]);
}

const COMPONENT_ID = /^[a-z0-9][a-z0-9-]*$/u;

const placeKeyOf = (section, path) => `${section}|${path.join('.')}`;

/** What keeps the staged components of a split page from standing in for its repeated structures `groups`: unknown or badly declared props, a use of an unknown component or prop, a repeated place that is no component use, a use where Studio found no repetition. Empty when they fit. */
export function componentFindingsOf({ groups, shell, elements, components }) {
  const lines = [];
  const elementIds = new Set(elements.map(({ id }) => id));
  const byId = new Map(components.map((component) => [component.id, component]));
  for (const component of components) {
    const where = `components/${component.id}`;
    if (!COMPONENT_ID.test(component.id) || elementIds.has(component.id)) {
      lines.push(`${where}: die id ist ungültig oder gehört schon einem Element`);
    }
    const props = Object.entries(component.props);
    for (const [name, type] of props) {
      if (!PROP_TYPES.has(type)) lines.push(`${where}.json: prop „${name}“ braucht "text", "asset" oder "flag"`);
    }
    const html = component.html.trim();
    if (!/^<[a-z]/u.test(html)) lines.push(`${where}.html muss mit dem Wurzel-Element beginnen`);
    if (html.includes('<studio-use')) lines.push(`${where}.html darf keinen anderen Baustein verwenden`);
    const refs = [
      ...[...html.matchAll(/<studio-prop\s+name="([^"]+)"/gu)].map(([, name]) => [name, ['text']]),
      ...[...html.matchAll(/studio-src="([^"]+)"/gu)].map(([, name]) => [name, ['asset']]),
      ...[...html.matchAll(/studio-if="([^"]+)"/gu)].map(([, name]) => [name, ['text', 'asset', 'flag']]),
    ];
    for (const [name, types] of refs) {
      if (!types.includes(component.props[name])) {
        lines.push(`${where}.html nutzt „${name}“, aber die json erklärt es nicht als ${types.join(' oder ')}`);
      }
    }
  }
  for (const element of elements) {
    for (const { part, props } of usesOf(element.html)) {
      const component = byId.get(part);
      if (!component) {
        lines.push(`elements/${element.id}: <studio-use part="${part}"> nennt keinen Baustein`);
        continue;
      }
      for (const [name, value] of Object.entries(props)) {
        const type = component.props[name];
        if (!type) lines.push(`elements/${element.id}: ${part} kennt keine prop „${name}“`);
        else if ((type === 'flag') !== (value === true)) {
          lines.push(
            `elements/${element.id}: ${part} „${name}“ ist ${type === 'flag' ? 'ein flag ohne Wert' : 'kein flag'}`,
          );
        }
      }
    }
  }
  if (lines.length) return lines;
  const { document } = new JSDOM(
    composedFilesOf({ shell, css: '', order: [], elements, components }, { mark: true }).html,
  ).window;
  const sectionOf = (id) =>
    [...document.querySelectorAll('[data-section]')].find(
      (section) =>
        section.getAttribute('data-section').trim() === id && !section.parentElement?.closest('[data-section]'),
    );
  const atPath = (section, path) => path.reduce((at, index) => at?.children[index] ?? null, section);
  const expected = new Set();
  for (const group of groups) {
    const missing = group.places.filter(({ section, path }) => {
      expected.add(placeKeyOf(section, path));

      return !atPath(sectionOf(section), path)?.hasAttribute('data-studio-use');
    });
    if (missing.length) {
      lines.push(
        `nicht jede Wiederholung ist ein Baustein: ${group.id} fehlt in ${[...new Set(missing.map(({ section }) => section))].join(', ')} (${missing.length} von ${group.places.length})`,
      );
    }
  }
  for (const root of document.querySelectorAll('[data-studio-use]')) {
    const section = root.closest('[data-section]');
    const path = [];
    for (let at = root; at && at !== section; at = at.parentElement)
      path.unshift([...at.parentElement.children].indexOf(at));
    if (!section || !expected.has(placeKeyOf(section.getAttribute('data-section').trim(), path))) {
      lines.push(`${root.getAttribute('data-studio-use')} sitzt an keiner Wiederholung, die Studio gefunden hat`);
    }
  }

  return lines;
}

async function stagedPartsOf(staging, css) {
  const shell = await read(join(staging, 'page.html'));
  const elements = await elementsIn(join(staging, ELEMENTS_DIR));
  const components = await componentsIn(join(staging, COMPONENTS_DIR));
  const marked = composedFilesOf({ shell, css: '', order: [], elements, components }, { mark: true }).html;
  const split = partsCssOf({ marked, css });
  const withCss = (part) => ({ ...part, css: split.byOwner.get(part.id) ?? '' });

  return {
    shell,
    css: split.css,
    order: split.order,
    elements: elements.map(withCss),
    components: components.map(withCss),
  };
}

const diffLinesOf = (changed) =>
  changed.map(({ device, diff }) => {
    const name = DEVICE_NAMES[device] ?? device;
    if (!diff?.box) return `${name}: das Bild hat eine andere Größe`;
    const { left, top, right, bottom } = diff.box;

    return `${name}: ${diff.pixels} Pixel weichen ab, im Bereich x ${left}-${right}, y ${top}-${bottom}`;
  });

async function splitAndSwap({ folder, files, look, lift, staging, pageText, html, css, refuse }) {
  const pagePath = join(folder, files.page);
  let split;
  try {
    freePageOf({ html, css });
    split = elementsOf({ html, css });
  } catch (error) {
    return refuse(`Studio konnte sie nicht in Bausteine zerlegen (${error.message})`);
  }
  const stagedElements = join(staging, ELEMENTS_DIR);
  const staged = [
    [join(staging, 'page.html'), split.shell],
    [join(staging, 'page.css'), split.css],
    [join(staging, 'page.json'), composedPageJsonOf(split.order)],
    ...elementEntriesOf(stagedElements, split.elements, START_PAGE_ID),
  ];
  await rm(staging, { recursive: true, force: true });
  for (const dir of new Set(staged.map(([path]) => dirname(path)))) await mkdir(dir, { recursive: true });
  await writeAllAtomic(staged);
  const groups = lift ? repeatGroupsOf(html) : [];
  const turns = groups.length ? lift() : null;
  const turnMs = [];
  const refuseTimed = async (reason) => ({ ...(await refuse(reason)), turnMs });
  const turn = async (text) => {
    const startedAt = Date.now();
    await turns.send(text);
    turnMs.push(Date.now() - startedAt);
  };
  let parts;
  try {
    if (turns) {
      await mkdir(join(staging, COMPONENTS_DIR), { recursive: true });
      await turn(extractPromptOf(groups, relative(folder, staging)));
    }
    for (let attempt = 0; ; attempt++) {
      parts = await stagedPartsOf(staging, css);
      let lines = groups.length ? componentFindingsOf({ groups, ...parts }) : [];
      if (!lines.length) {
        let frames;
        try {
          frames = await look({ html, css }, composedFilesOf(parts));
        } catch (error) {
          return refuseTimed(`der Vergleich vorher/nachher ging nicht (${error.message})`);
        }
        const changed = frames.filter((frame) => !frame.same);
        if (frames.length && !changed.length) break;
        if (!turns || attempt >= 1 || !frames.length) {
          return refuseTimed(
            `in Bausteinen sähe sie anders aus (${changed.map((frame) => DEVICE_NAMES[frame.device] ?? frame.device).join(', ') || 'kein Bild'})`,
          );
        }
        lines = [`die zusammengesetzte Seite sieht anders aus als die gewählte: ${diffLinesOf(changed).join('; ')}`];
      }
      if (!turns || attempt >= 1) return refuseTimed(lines[0]);
      await turn(extractRepairPromptOf(lines));
    }
  } catch (error) {
    return refuseTimed(`der Agent hat die Bausteine nicht fertig bekommen (${error.message})`);
  } finally {
    turns?.stop();
  }

  return serialized(folder, async () => {
    const now = [await read(pagePath), await read(join(folder, files.html)), await read(join(folder, files.css))];
    if (now[0] !== pageText || now[1] !== html || (now[2] ?? '') !== css) {
      await rm(staging, { recursive: true, force: true });

      return { state: 'skipped' };
    }
    const live = [
      ...elementEntriesOf(join(folder, ELEMENTS_DIR), parts.elements, START_PAGE_ID),
      ...componentEntriesOf(join(folder, COMPONENTS_DIR), parts.components),
    ];
    for (const dir of new Set(live.map(([path]) => dirname(path)))) await mkdir(dir, { recursive: true });
    try {
      await writeAllAtomic([
        [join(folder, files.dir, 'free.html'), html],
        [join(folder, files.dir, 'free.css'), css],
        ...live,
        [pagePath, composedPageJsonOf(parts.order, { pending: true })],
      ]);
      await writeAllAtomic([
        [join(folder, files.html), parts.shell],
        [join(folder, files.css), parts.css],
      ]);
      await writeAllAtomic([[pagePath, composedPageJsonOf(parts.order)]]);
    } catch (error) {
      await writeAllAtomic([
        [join(folder, files.html), html],
        [join(folder, files.css), css],
        [pagePath, pageText],
      ]).catch(() => undefined);
      throw error;
    }
    await rm(staging, { recursive: true, force: true });

    return { state: 'extracted', components: parts.components.length, turnMs };
  });
}

/** The `look` of `extractElements` on a round render: both pages as variants of one stand-in layout round, each frame's bitmaps compared with `bitmapDiffOf`. */
export const renderedLookOf =
  ({ renderBitmaps, stateOf }) =>
  async (before, after) => {
    const state = await stateOf();
    const variantOf = (id, freeFiles) => ({
      id,
      name: 'Startseite',
      why: '',
      recommended: false,
      layout: 'free',
      page: freePageOf(freeFiles),
    });
    const round = {
      number: 1,
      files: 2,
      note: '',
      replies: [],
      variants: [variantOf('vorher', before), variantOf('nachher', after)],
    };
    const shown = { ...state, layoutRounds: [round] };
    const shots = async (id) => (await renderBitmaps(shown, 1, id)).shots ?? [];
    const was = await shots('vorher');
    const now = await shots('nachher');

    return was.map((shot) => {
      const match = now.find((candidate) => candidate.device === shot.device);

      const diff = match ? bitmapDiffOf(shot, match) : null;

      return { device: shot.device, same: !!diff?.same, diff, before: shot, after: match };
    });
  };
