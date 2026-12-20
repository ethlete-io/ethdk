import { mkdir, readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { serialized } from './adopt.mjs';
import { writeAllAtomic } from './atomic-write.mjs';
import {
  composedFilesOf,
  composedPageJsonOf,
  ELEMENTS_DIR,
  elementEntriesOf,
  elementsIn,
  elementsOf,
} from './composed-page.mjs';
import { freePageOf, pageFilesOf, START_PAGE_ID } from './page.mjs';

/** The chat line when Studio keeps the picked page free; `reason` says why. */
export const extractRefusalOf = (reason) => `Die Seite bleibt eine freie Seite: ${reason}.`;

const CHANNEL_TOLERANCE = 8;
const PIXEL_SHARE = 0.0002;

/** How two BGRA bitmaps of the same frame differ: `same` while their sizes match and at most 0.02 % of the pixels differ by more than 8 in a channel. */
export function bitmapDiffOf(before, after) {
  if (before.width !== after.width || before.height !== after.height) {
    return { same: false, pixels: null, size: [before.width, before.height, after.width, after.height] };
  }
  let pixels = 0;
  for (let at = 0; at < before.bitmap.length; at += 4) {
    for (let channel = 0; channel < 4; channel++) {
      if (Math.abs(before.bitmap[at + channel] - after.bitmap[at + channel]) > CHANNEL_TOLERANCE) {
        pixels++;
        break;
      }
    }
  }

  return { same: pixels <= before.width * before.height * PIXEL_SHARE, pixels };
}

const read = (path) => readFile(path, 'utf8').catch(() => null);

const DEVICE_NAMES = { desktop: 'Desktop', phone: 'Mobil' };

/** Splits the free start page of `folder` into its elements, provided its look does not change: Studio stages the elements in `pages/start/extract/`, renders the page before and after in its desktop and phone frame (`look(before, after)` resolves `{ device, same }` per frame) and swaps them in only when every frame is the same; the original files stay as `free.html` and `free.css`. Resolves `{ state: 'extracted' | 'refused' | 'skipped', reason? }`. */
export async function extractElements(folder, { look }) {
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
    return await splitAndSwap({ folder, files, look, staging, pageText, html, css, refuse });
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

async function splitAndSwap({ folder, files, look, staging, pageText, html, css, refuse }) {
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
  const elements = await elementsIn(stagedElements);
  const composed = composedFilesOf({
    shell: await read(join(staging, 'page.html')),
    css: (await read(join(staging, 'page.css'))) ?? '',
    order: JSON.parse(await read(join(staging, 'page.json'))).order,
    elements,
  });
  let frames;
  try {
    frames = await look({ html, css }, composed);
  } catch (error) {
    return refuse(`der Vergleich vorher/nachher ging nicht (${error.message})`);
  }
  const changed = frames.filter((frame) => !frame.same);
  if (!frames.length || changed.length) {
    return refuse(
      `in Bausteinen sähe sie anders aus (${changed.map((frame) => DEVICE_NAMES[frame.device] ?? frame.device).join(', ') || 'kein Bild'})`,
    );
  }

  return serialized(folder, async () => {
    const now = [await read(pagePath), await read(join(folder, files.html)), await read(join(folder, files.css))];
    if (now[0] !== pageText || now[1] !== html || (now[2] ?? '') !== css) {
      await rm(staging, { recursive: true, force: true });

      return { state: 'skipped' };
    }
    const live = elementEntriesOf(join(folder, ELEMENTS_DIR), elements, START_PAGE_ID);
    for (const dir of new Set(live.map(([path]) => dirname(path)))) await mkdir(dir, { recursive: true });
    try {
      await writeAllAtomic([
        [join(folder, files.dir, 'free.html'), html],
        [join(folder, files.dir, 'free.css'), css],
        ...live,
        [pagePath, composedPageJsonOf(split.order, { pending: true })],
      ]);
      await writeAllAtomic([
        [join(folder, files.html), split.shell],
        [join(folder, files.css), split.css],
      ]);
      await writeAllAtomic([[pagePath, composedPageJsonOf(split.order)]]);
    } catch (error) {
      await writeAllAtomic([
        [join(folder, files.html), html],
        [join(folder, files.css), css],
        [pagePath, pageText],
      ]).catch(() => undefined);
      throw error;
    }
    await rm(staging, { recursive: true, force: true });

    return { state: 'extracted' };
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

      return { device: shot.device, same: !!match && bitmapDiffOf(shot, match).same, before: shot, after: match };
    });
  };
