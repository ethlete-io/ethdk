import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Browser, Locator, Page } from 'playwright';
import type { RebuildVerdictEntry } from '../src/app/part-cases.types.ts';
import { type Pixels, pixelsOfPng, pixelsWithin, pngOfPixels, samePixels } from './picture-compare.mts';
import { foldedUsersOf, type UserCrops } from './unchanged-users.mts';
import type { ProductWidth } from './product-widths.mts';
import { directionSelectorOf, emptyDirectionSource, sketchDirOf, writeFileMaking } from './sketch-actions.mts';
import { DIRECTION_ENTRY } from './sketch-store.mts';
import {
  designRootHashOf,
  isPrivateStudio,
  type RunningStudio,
  runningStudioOf,
  setPrivateStudioUrl,
  studioFileOf,
} from './running-studio.mts';
import { lanesOf, PAIR_PARAM } from '../src/app/rebuild-pair-filter.mts';
import { isLoadFailure } from '../src/app/switch-failures.mts';
import { switchFailuresOf } from './sketch-clipped.mts';
import { timeStep } from './step-times.mts';
import { flatAutoSurfaceProblemsIn } from './auto-surface-paint.mts';
import { buildsOnSdk } from '../agent/part-lookup.mjs';
import { foundationOf } from '../src/app/foundations.mts';

const MAX_VIEWPORT_HEIGHT = 16000;
const PICTURE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const preparePictureFolder = (designRoot: string) => {
  const root = join(tmpdir(), 'studio-v2-pictures');
  const folder = join(root, designRootHashOf(designRoot));
  mkdirSync(folder, { recursive: true });
  const now = new Date();
  utimesSync(folder, now, now);

  const cutoff = now.getTime() - PICTURE_MAX_AGE_MS;
  for (const name of readdirSync(root)) {
    const path = join(root, name);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (stat?.isDirectory() && stat.mtimeMs < cutoff) rmSync(path, { recursive: true, force: true });
  }
  return folder;
};

/** Records the URL of the Studio server that shows this design root, so the agent script can picture its cells. */
export const recordStudioUrl = (designRoot: string, address: AddressInfo | string | null) => {
  if (!address || typeof address === 'string') return;
  const url = studioUrlOf(address);
  if (isPrivateStudio()) setPrivateStudioUrl(url);
  else writeFileMaking(studioFileOf(designRoot), JSON.stringify({ url, pid: process.pid }));
};

/** The URL Node's fetch and Chromium both reach a server listening on `address` at. */
export const studioUrlOf = (address: AddressInfo) => {
  const host = ['::', '0.0.0.0'].includes(address.address)
    ? '127.0.0.1'
    : address.family === 'IPv6'
      ? `[${address.address}]`
      : address.address;
  return `http://${host}:${address.port}`;
};

/** Forgets the Studio URL of this design root when it still belongs to this process. */
export const forgetStudioUrl = (designRoot: string) => {
  if (isPrivateStudio()) return setPrivateStudioUrl(null);
  const running = runningStudioOf(designRoot);
  if (running?.pid === process.pid) rmSync(studioFileOf(designRoot), { force: true });
};

export type CellPicture = {
  direction: string;
  width: ProductWidth | null;
  file: string;
  overflow: string[];
  switchCase?: string;
  unforced?: string;
  board?: string;
  tiles?: string[];
};
export const MAX_TILE_HEIGHT = 1400;
export const TILE_OVERLAP = 40;
export const READABLE_HEIGHT = 1568;
export const MIN_READABLE_SCALE = 0.85;

/** The top and height of each stacked tile of a picture `height` tall: none when the downscale to READABLE_HEIGHT keeps text within 15% of its size. */
export const tileRowsOf = (height: number): { top: number; height: number }[] => {
  if (READABLE_HEIGHT / height >= MIN_READABLE_SCALE) return [];

  const rows: { top: number; height: number }[] = [];
  for (let top = 0; top < height; top += MAX_TILE_HEIGHT - TILE_OVERLAP) {
    const tile = Math.min(MAX_TILE_HEIGHT, height - top);
    rows.push({ top, height: tile });
    if (top + tile >= height) break;
  }

  return rows;
};

const tilesOf = (file: string): string[] => {
  try {
    const picture = pixelsOfPng(readFileSync(file));

    return tileRowsOf(picture.height).map((row, index) => {
      const tile = file.replace(/\.png$/u, `-part-${index + 1}.png`);
      writeFileSync(
        tile,
        pngOfPixels(pixelsWithin(picture, { x: 0, y: row.top, width: picture.width, height: row.height })),
      );

      return tile;
    });
  } catch {
    return [];
  }
};

const withTiles = (pictures: CellPicture[]): CellPicture[] =>
  pictures.map((picture) => {
    const tiles = tilesOf(picture.file);

    return tiles.length ? { ...picture, tiles } : picture;
  });

export type UnshownCell = { direction: string; width: ProductWidth | null; reason: string; cause?: boolean };

export const unshownTextOf = ({ direction, width, reason, cause }: UnshownCell) => {
  const cell = width ? `${direction} at ${width.name} ${width.width} x ${width.height}` : direction;
  const tail = cause
    ? ''
    : ' This is a Studio tool error, not a finding in the part: run ready again, and report it as a Studio defect if it repeats.';
  return `No picture of cell ${cell}: ${reason}.${tail}`;
};
export type CellProblem = { direction: string; problem: string };
type CellPictures = {
  pictures: CellPicture[];
  unshown: UnshownCell[];
  problems: CellProblem[];
  missing: string | null;
  failed: boolean;
};

const missingPictures = (reason: string, failed: boolean): CellPictures => ({
  pictures: [],
  unshown: [],
  problems: [],
  missing: reason,
  failed,
});

const unreachableStudioOf = async ({ url }: RunningStudio) =>
  fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000), redirect: 'error' }).then(
    (response) => (response.ok ? null : `${url} returned HTTP ${response.status}`),
    (error: unknown) =>
      `${url} does not answer: ${firstLineOf(error instanceof Error && error.cause ? error.cause : error)}`,
  );

/**
 * A ready sketch hides its last round, so the worked direction is found in the page review or as the "nachher" cell
 * of the change cases. Never search the whole page: user pairs carry `data-direction` keys too. A foundation has no
 * container width, so its cell is never a user preview of the round. The hidden 320 px check cell sits behind
 * Studio's sidebar, so it is pictured only when the round shows no cell of that width, as for a standalone component,
 * and any check cell is lifted above the sidebar first.
 */
const directionCellOf = async (
  page: Page,
  direction: string,
  width: ProductWidth | null,
  wait: number,
  foundation: boolean,
  caseWidth: number | null = null,
) => {
  const key = `[data-direction="${direction}"]${width ? `[data-width="${width.name}"]` : ''}:not([data-width-check])`;
  const round = page.locator(
    `section[data-round] et-direction-cell${key}:not([data-change-before])${foundation ? ':not([data-width])' : ''}`,
  );
  const elsewhere = [
    ...(width
      ? [
          page.locator(
            `section[data-round] et-direction-cell[data-direction="${direction}"][data-width="w${width.width}"][data-width-check]`,
          ),
        ]
      : []),
    page.locator(`section[data-page-review] et-direction-grid et-direction-cell${key}`),
    page.locator(`section[data-change-ready] et-change-cases et-direction-cell:nth-of-type(2)${key}`),
    ...(foundation
      ? [page.locator(`section[data-change-ready] et-change-cases > et-direction-cell[data-change-unchanged]${key}`)]
      : []),
  ];
  const folded = page.locator('section[data-round] details[data-unchosen]:not([open]) > summary');
  await elsewhere
    .reduce((any, place) => any.or(place), round.or(folded))
    .first()
    .waitFor({ timeout: wait })
    .catch(() => undefined);
  if (!(await round.count())) for (const place of elsewhere) if (await place.count()) return revealed(place.first());
  if (caseWidth && !width && !foundation) {
    for (const candidate of (await round.all()).reverse()) {
      const frame = candidate.locator('[data-sk-frame]');
      if (!(await frame.count())) continue;
      if ((await frame.first().evaluate((element) => element.clientWidth)) === caseWidth) return candidate;
    }
  }
  return (await round.count()) ? revealed(round.last()) : round.last();
};

const RENDER_POLL = 1000;
const FAILURE_GRACE = 5000;
const INVISIBLE_GRACE = 1000;

export const renderedOrFailed = async (
  shown: Pick<Locator, 'waitFor'>,
  failed: () => Promise<boolean>,
  timeout: number,
  grace = FAILURE_GRACE,
  invisible: () => Promise<boolean> = async () => false,
  invisibleGrace = INVISIBLE_GRACE,
) => {
  const end = Date.now() + timeout;

  for (let graceEnd = Infinity; ;) {
    const stop = Math.min(end, graceEnd);
    const appeared = await shown.waitFor({ timeout: Math.max(1, Math.min(RENDER_POLL, stop - Date.now())) }).then(
      () => true,
      () => false,
    );

    if (appeared) return true;
    if (Date.now() >= stop) return false;
    if (graceEnd !== Infinity) continue;
    if (await failed()) graceEnd = Date.now() + grace;
    else if (await invisible()) graceEnd = Date.now() + invisibleGrace;
  }
};

const unshownStateOf = async (cell: Locator) => {
  if (!(await cell.count())) return 'Studio shows no cell of this direction in the view';

  return cell
    .first()
    .evaluate((element) => {
      const frame = element.querySelector('[data-sk-frame]');
      if (!frame) return 'the cell shows no frame';
      const root = frame.querySelector('[data-direction-root]');
      const drawn = [...(root?.children ?? [])].find((child) => child.localName !== 'style');
      if (!drawn) return 'the frame of the cell stays empty';
      const view = element.ownerDocument.defaultView;
      let hider = '';
      for (let node: Element | null = drawn; node && !hider; node = node.parentElement) {
        const style = view?.getComputedStyle(node);
        const name = [node.localName, ...[...node.classList].slice(0, 2)].join('.');
        if (node.localName === 'details' && !(node as unknown as { open: boolean }).open) hider = `a closed ${name}`;
        else if (style?.display === 'none') hider = `${name} with display: none`;
        else if (style?.visibility === 'hidden') hider = `${name} with visibility: hidden`;
      }
      const box = drawn.getBoundingClientRect();

      return `the cell draws <${drawn.localName}>, but it stays invisible at ${Math.round(box.width)} x ${Math.round(box.height)} px${hider ? `, hidden by ${hider}` : ''}`;
    })
    .catch(() => 'the cell left the view while Studio waited for it');
};

const SIDEBAR_CLEARANCE = 480;
const DESIGN_URL_ROOT = '/.ethlete/design/';

const revealed = async (cell: Locator) => {
  await cell.evaluate((element, clearance) => {
    if (!element.hasAttribute('data-width-check')) return;
    const { style } = element as unknown as {
      style: { opacity: string; zIndex: string; left: string; pointerEvents: string };
    };
    style.opacity = '1';
    style.pointerEvents = 'auto';
    style.zIndex = '2147483647';
    style.left = `${clearance}px`;
  }, SIDEBAR_CLEARANCE);
  return cell;
};

const FOUNDATION_EXAMPLE = 'et-foundation-example';

const MAX_SWITCH_CASES = 16;
const RECORD_SWITCH_MIN = 7;
const MAX_RECORD_KINDS = 4;

type SwitchCase = {
  key: string;
  index: number;
  home: number;
  label: string;
  records: boolean;
  select?: boolean;
  homeLabel?: string;
};

/**
 * Every switch value the cell does not show now, one case each, so a value a round adds gets pictured once. A switch
 * of seven values or more lists sample records; `records` marks its cases, of which only one per drawn structure counts.
 */
const buttonCasesOf = (cell: Locator): Promise<SwitchCase[]> =>
  cell.evaluate((element, recordMin) => {
    type Button = { textContent: string | null; getAttribute: (name: string) => string | null };
    type Group = { getAttribute: (name: string) => string | null; querySelectorAll: (selector: string) => Button[] };
    const groups = (element as unknown as { querySelectorAll: (selector: string) => Group[] }).querySelectorAll(
      '[data-switches] [data-switch]:not(:has([data-switch-select]))',
    );

    return [...groups].flatMap((group) => {
      const key = group.getAttribute('data-switch') ?? '';
      const buttons = [...group.querySelectorAll('button')];
      const home = buttons.findIndex((button) => button.getAttribute('aria-pressed') === 'true');

      return buttons.flatMap((button, index) =>
        index === home
          ? []
          : [
              {
                key,
                index,
                home,
                label: (button.textContent ?? '').replace(/\s+/gu, ' ').trim(),
                records: buttons.length >= recordMin,
              },
            ],
      );
    });
  }, RECORD_SWITCH_MIN);

const selectTriggerOf = (cell: Locator, key: string) =>
  cell.locator(`[data-switches] [data-switch="${key.replaceAll('"', '\\"')}"] [data-switch-select] [role="combobox"]`);

const selectKeysOf = (cell: Locator): Promise<string[]> =>
  cell.evaluate((element) => {
    type Group = { getAttribute: (name: string) => string | null };
    const groups = (element as unknown as { querySelectorAll: (selector: string) => Group[] }).querySelectorAll(
      '[data-switches] [data-switch]:has([data-switch-select])',
    );

    return [...groups].map((group) => group.getAttribute('data-switch') ?? '');
  });

const OPTIONS = '[role="option"]:visible';
const MAX_SELECT_STEPS = 150;
const SCROLL_STEP = 0.8;
const UNENDING_LIST_VALUES = 24;

type OptionWindow = { options: { label: string; selected: boolean }[]; atEnd: boolean };

const scrollOptionsBy = (page: Page, fraction: number | 'top'): Promise<OptionWindow> =>
  page.evaluate((move) => {
    type Item = { textContent: string | null; getAttribute: (name: string) => string | null };
    type Scroller = { scrollTop: number; scrollHeight: number; clientHeight: number; parentElement: Scroller | null };
    type Doc = {
      querySelectorAll: (selector: string) => Iterable<Item & Scroller>;
      defaultView: { getComputedStyle: (node: Scroller) => { overflowY: string } };
    };
    const doc = (globalThis as unknown as { document: Doc }).document;
    const first = [...doc.querySelectorAll('[role="option"]')].find((option) =>
      (option as unknown as { checkVisibility: () => boolean }).checkVisibility(),
    );
    let scroller: Scroller | null = first?.parentElement ?? null;
    while (scroller) {
      const { overflowY } = doc.defaultView.getComputedStyle(scroller);
      if ((overflowY === 'auto' || overflowY === 'scroll') && scroller.scrollHeight > scroller.clientHeight) break;
      scroller = scroller.parentElement;
    }
    if (scroller) {
      scroller.scrollTop = move === 'top' ? 0 : scroller.scrollTop + scroller.clientHeight * move;
    }
    return new Promise<OptionWindow>((done) =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          done({
            options: [...doc.querySelectorAll('[role="option"]')]
              .filter((option) => (option as unknown as { checkVisibility: () => boolean }).checkVisibility())
              .map((option) => ({
                label: (option.textContent ?? '').replace(/\s+/gu, ' ').trim(),
                selected: option.getAttribute('aria-selected') === 'true',
              })),
            atEnd: !scroller || scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1,
          }),
        ),
      ),
    );
  }, fraction);

/** Walks an open select panel from its top to its end, so a virtualized list yields every value, not its first window. */
const walkedOptionsOf = async (page: Page) => {
  const labels: string[] = [];
  let home = '';
  let view = await scrollOptionsBy(page, 'top');
  for (let step = 0; ; step++) {
    for (const { label, selected } of view.options) {
      if (!labels.includes(label)) labels.push(label);
      if (selected) home = label;
    }
    if (view.atEnd) return { labels, home, complete: true };
    if (step >= MAX_SELECT_STEPS) return { labels, home, complete: false };
    view = await scrollOptionsBy(page, SCROLL_STEP);
  }
};

const closeSelect = async (page: Page, trigger: Locator) => {
  const options = page.locator(OPTIONS);
  await page.keyboard.press('Escape');
  const closed = await options
    .first()
    .waitFor({ state: 'hidden', timeout: 1500 })
    .then(
      () => true,
      () => false,
    );
  if (!closed) {
    await trigger.click({ timeout: 5000 });
    await options.first().waitFor({ state: 'hidden', timeout: 5000 });
  }
};

const selectCasesOf = async (
  page: Page,
  cell: Locator,
  key: string,
  recordMin: number,
): Promise<{ cases: SwitchCase[]; unreached: string | null }> => {
  await selectTriggerOf(cell, key).click({ timeout: 5000 });
  await page.locator(OPTIONS).first().waitFor({ timeout: 5000 });
  const walked = await walkedOptionsOf(page);
  const { home, complete } = walked;
  const labels = complete ? walked.labels : walked.labels.slice(0, UNENDING_LIST_VALUES);
  await closeSelect(page, selectTriggerOf(cell, key));
  const homeIndex = labels.indexOf(home);

  return {
    cases: labels.flatMap((label, index) =>
      index === homeIndex
        ? []
        : [{ key, index, home: homeIndex, label, homeLabel: home, records: labels.length >= recordMin, select: true }],
    ),
    unreached: complete
      ? null
      : `the ${key} list did not end within ${MAX_SELECT_STEPS} scroll steps, the values after "${labels.at(-1)}" were not pictured`,
  };
};

const switchCasesOf = async (page: Page, cell: Locator) => {
  const cases = await buttonCasesOf(cell).catch((): SwitchCase[] => []);
  const unreached: string[] = [];
  for (const key of await selectKeysOf(cell).catch(() => [])) {
    const found = await selectCasesOf(page, cell, key, RECORD_SWITCH_MIN);
    cases.push(...found.cases);
    if (found.unreached) unreached.push(found.unreached);
  }

  return { cases, unreached };
};

const drawnStructureOf = (cell: Locator) =>
  cell.evaluate((element) => {
    type Node = {
      tagName: string;
      innerText?: string;
      children: Iterable<Node>;
      getAttribute: (name: string) => string | null;
    };
    const root = (element as unknown as { querySelector: (selector: string) => Node | null }).querySelector(
      '[data-direction-root]',
    );
    const walk = (node: Node): string =>
      `${node.tagName}.${node.getAttribute('class') ?? ''}(${[...node.children].map(walk).join(',')})`;
    const textShape = (root?.innerText ?? '').replace(/\p{L}[\p{L}\s]*/gu, 'a').replace(/\d+/gu, '0');

    return root ? `${walk(root)} ${textShape}` : '';
  });

const switchButtonOf = (cell: Locator, key: string, index: number) =>
  cell.locator(`[data-switches] [data-switch="${key.replaceAll('"', '\\"')}"] button`).nth(index);

const clickSwitchValue = async (page: Page, cell: Locator, { key, index, label, select }: SwitchCase) =>
  select ? pickOption(page, selectTriggerOf(cell, key), key, label) : switchButtonOf(cell, key, index).click();

const pickOption = async (page: Page, trigger: Locator, key: string, label: string) => {
  await trigger.click();
  const options = page.locator(OPTIONS);
  await options.first().waitFor({ timeout: 5000 });
  let view = await scrollOptionsBy(page, 'top');
  for (let step = 0; step <= MAX_SELECT_STEPS; step++) {
    const at = view.options.findIndex((option) => option.label === label);
    if (at >= 0) {
      await options.nth(at).click();
      break;
    }
    if (view.atEnd) throw new Error(`the ${key} list has no value "${label}"`);
    view = await scrollOptionsBy(page, SCROLL_STEP);
  }
  await options.first().waitFor({ state: 'hidden', timeout: 5000 });
};

const pickSwitchValue = async (page: Page, cell: Locator, value: SwitchCase) => {
  await clickSwitchValue(page, cell, value);
  await page.mouse.move(-1, -1);
};

const fileNameOf = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/gu, '');

const settled = (page: Page) =>
  page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');

const IMAGE_WAIT = 15000;

const imagesLoaded = (cell: Locator) =>
  cell
    .evaluate(
      (element, wait) =>
        new Promise<void>((done) => {
          type Image = { complete: boolean; naturalWidth: number };
          const images = [
            ...(element as unknown as { querySelectorAll: (selector: string) => Image[] }).querySelectorAll('img'),
          ];
          const started = Date.now();
          const poll = () =>
            images.every((image) => image.complete && image.naturalWidth > 0) || Date.now() - started > wait
              ? done()
              : setTimeout(poll, 50);
          poll();
        }),
      IMAGE_WAIT,
    )
    .catch(() => undefined);

const STATE_SWITCH = 'interaction';

const forceAppliedOf = (cell: Locator, state: string) =>
  cell.evaluate((element, value) => {
    type Root = { getAttribute: (name: string) => string | null; querySelector: (selector: string) => unknown };
    const root = (element as unknown as { querySelector: (selector: string) => Root | null }).querySelector(
      '[data-direction-root]',
    );
    const marker = `[data-et-force~="${value}"]`;

    return !!root && (root.getAttribute('data-et-force')?.split(' ').includes(value) || !!root.querySelector(marker));
  }, state);

const casePictureName = (value: SwitchCase, record: SwitchCase | null) =>
  `${value.key}=${value.label}${record ? ` + ${record.key}=${record.label}` : ''}`;

/**
 * Pictures what a round adds to a cell: each record kind a sample-record switch lists, and each value of another
 * switch on the first record kind where that value changes the picture (the start record when it changes none), so a
 * value that only applies to some records lands on one that shows it. Every switch is left on its start value.
 */
const switchCasePicturesOf = async ({
  page,
  cell,
  shown,
  folder,
  stem,
}: {
  page: Page;
  cell: Locator;
  shown: Locator;
  folder: string;
  stem: string;
}) => {
  const { cases, unreached: walked } = await switchCasesOf(page, cell);
  const unreached = [...walked];
  const found: { file: string; switchCase: string; unforced?: string }[] = [];
  const start = await paintedShotOf(shown);
  const press = async (value: SwitchCase) => {
    await pickSwitchValue(page, cell, value);
    await settled(page);
  };
  const restore = async (value: SwitchCase) => {
    if (value.home < 0) return;
    await pickSwitchValue(page, cell, { ...value, index: value.home, label: value.homeLabel ?? value.label });
    await settled(page);
  };
  const picture = async (name: string, value: SwitchCase | null) => {
    await page.evaluate('document.fonts.ready');
    const file = join(folder, `${stem}-${found.length + 1}-${fileNameOf(name).slice(0, 60)}.png`);
    const taken = await paintedShotOf(shown, { path: file });
    const unapplied =
      value?.key === STATE_SWITCH && value.label !== 'rest' && taken.equals(start)
        ? !(await forceAppliedOf(cell, value.label))
        : false;
    found.push({
      file,
      switchCase: name,
      ...(unapplied && value ? { unforced: `${value.key}=${value.label}` } : {}),
    });
  };
  const structures = new Set([await drawnStructureOf(cell)]);
  const kinds: SwitchCase[] = [];
  const skipped: SwitchCase[] = [];
  const records = cases.filter((value) => value.records);
  const kindLimit = records.length <= MAX_SWITCH_CASES - (cases.length - records.length) ? Infinity : MAX_RECORD_KINDS;

  for (const record of records) {
    if (found.length >= MAX_SWITCH_CASES) {
      skipped.push(record);
      continue;
    }
    await press(record);
    const structure = await drawnStructureOf(cell);
    const isNew = !structures.has(structure);
    const unseen = isNew && structures.size <= kindLimit;
    if (isNew && !unseen) skipped.push(record);
    structures.add(structure);
    if (unseen) {
      kinds.push(record);
      await picture(casePictureName(record, null), record);
    }
    await restore(record);
  }
  const limited: string[] = [];
  const skippedKeys = [...new Set(skipped.map(({ key }) => key))];
  for (const key of skippedKeys) {
    const labels = skipped.filter((value) => value.key === key).map(({ label }) => label);
    const total = records.filter((value) => value.key === key).length + 1;
    limited.push(
      `${labels.length} of ${total} ${key} values not pictured: they draw more different pictures than the ${MAX_SWITCH_CASES} a cell gets, so only ${MAX_RECORD_KINDS} drawn kinds are pictured; not pictured: ${labels.slice(0, 6).join(', ')}${labels.length > 6 ? ', ...' : ''}; pick one in Studio's ${key} switch to see it`,
    );
  }
  for (const value of cases.filter(({ records }) => !records)) {
    if (found.length >= MAX_SWITCH_CASES) break;
    let pictured = false;
    for (const record of [null, ...kinds]) {
      if (record) await press(record);
      const base = await paintedShotOf(shown);
      await press(value);
      const changed = !base.equals(await paintedShotOf(shown));
      if (changed) {
        await picture(casePictureName(value, record), value);
        pictured = true;
      }
      await restore(value);
      if (record) await restore(record);
      if (pictured) break;
    }
    if (!pictured) {
      await press(value);
      await picture(casePictureName(value, null), value);
      await restore(value);
    }
  }

  return { found, unreached, limited };
};

const AXIS_GRID_MARK = 'data-picturing-axes';
const AXIS_SELECT = '[data-axis-select="rows"] [role="combobox"]';
const AXIS_LABEL = 'Achse';
const AXIS_NON_INPUTS = ['Breite', 'Thema'];
const AXIS_ROUTE = '**/api/axes';
const DRAWN = '[data-sk-frame] [data-direction-root] > :not(style)';

type AxisPicture = { file: string; switchCase: string; widthName: string | null };

/**
 * Pictures the values of each input an axis grid can fan out, as the grid draws them, under the record budget of
 * switchCasePicturesOf: an axis grid cell has no switches, its values are reached only by picking the input as the axis.
 * The pick is held back from Studio's server, so it never lands in sketch.json, and the start axis is picked again.
 * The route stays until the page closes: the page can post the last pick after the click returned, and an unroute lets
 * that post through.
 */
const axisCasePicturesOf = async ({
  page,
  cell,
  folder,
  stem,
  wait,
  budget,
}: {
  page: Page;
  cell: Locator;
  folder: string;
  stem: string;
  wait: number;
  budget: number;
}) => {
  const found: AxisPicture[] = [];
  const unreached: string[] = [];
  const limited: string[] = [];
  const marked = await cell.evaluate((element, mark) => {
    const grid = element.closest('et-axis-grid');
    grid?.setAttribute(mark, '');
    return !!grid;
  }, AXIS_GRID_MARK);
  if (!marked) return { found, unreached, limited };

  const grid = page.locator(`et-axis-grid[${AXIS_GRID_MARK}]`);
  const trigger = grid.locator(AXIS_SELECT);
  const options = page.locator(OPTIONS);
  let home: string | null = null;
  let input = '';
  await page.route(AXIS_ROUTE, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  try {
    if (!(await trigger.count())) return { found, unreached, limited };
    await trigger.click({ timeout: 5000 });
    await options.first().waitFor({ timeout: 5000 });
    const walked = await walkedOptionsOf(page);
    await closeSelect(page, trigger);
    home = walked.home;
    const structures = new Set([await drawnStructureOf(cell)]);

    for (input of walked.labels.filter((label) => label !== walked.home && !AXIS_NON_INPUTS.includes(label))) {
      await pickOption(page, trigger, AXIS_LABEL, input);
      await page.mouse.move(-1, -1);
      const cells = grid.locator('[data-grid-row] et-direction-cell');
      await cells
        .first()
        .waitFor({ timeout: wait })
        .catch(() => undefined);
      const labels = (await grid.locator('[data-grid-col]').allTextContents()).map((label) =>
        label.replace(/\s+/gu, ' ').trim(),
      );
      const count = await cells.count();
      const records = count >= RECORD_SWITCH_MIN;
      const kindLimit = count <= budget - found.length ? Infinity : MAX_RECORD_KINDS;
      const skipped: string[] = [];

      for (let index = 0; index < count; index++) {
        const label = labels[index] ?? String(index + 1);
        if (found.length >= budget) {
          skipped.push(label);
          continue;
        }
        const valueCell = cells.nth(index);
        await valueCell
          .locator(DRAWN)
          .first()
          .waitFor({ timeout: wait })
          .catch(() => undefined);
        await imagesLoaded(valueCell);
        await page.evaluate('document.fonts.ready');
        await settled(page);
        const structure = await drawnStructureOf(valueCell);
        const isNew = !structures.has(structure);
        const unseen = isNew && structures.size <= kindLimit;
        if (records && isNew && !unseen) skipped.push(label);
        structures.add(structure);
        if (records && !unseen) continue;
        const crop = valueCell.locator('[data-part-crop]');
        const shown = (await crop.count()) ? crop.first() : valueCell.locator('[data-sk-frame]');
        const switchCase = `${input}=${label}`;
        const file = join(folder, `${stem}-axis-${found.length + 1}-${fileNameOf(switchCase).slice(0, 60)}.png`);
        await paintedShotOf(shown, { path: file });
        found.push({ file, switchCase, widthName: await valueCell.getAttribute('data-width') });
      }
      if (skipped.length) {
        limited.push(
          `${skipped.length} of ${count} ${input} values not pictured: they draw more different pictures than the ${MAX_SWITCH_CASES} a cell gets, so only ${MAX_RECORD_KINDS} drawn kinds are pictured; not pictured: ${skipped.slice(0, 6).join(', ')}${skipped.length > 6 ? ', ...' : ''}; pick ${input} in Studio's ${AXIS_LABEL} select to see it`,
        );
      }
    }
  } catch (error) {
    unreached.push(
      `the ${input ? `${input} values` : 'inputs'} of the axis grid were not pictured: picking them in the ${AXIS_LABEL} select failed (${firstLineOf(error)})`,
    );
  } finally {
    if (home && input) await pickOption(page, trigger, AXIS_LABEL, home).catch(() => undefined);
    await grid.evaluate((element, mark) => element.removeAttribute(mark), AXIS_GRID_MARK).catch(() => undefined);
    await cell
      .locator(DRAWN)
      .first()
      .waitFor({ timeout: wait })
      .catch(() => undefined);
  }

  return { found, unreached, limited };
};

const UNCAPPED_SCREEN_STYLE =
  '[data-cell-screen]{max-height:none!important;overflow-y:visible!important}' +
  'header:has([data-sketch-title]){position:static!important}';

const PINNED_FRAME_STYLE =
  '[data-sk-frame][data-picture-width]{width:var(--picture-width)!important;container-type:inline-size}';

/** Frames a cell that has no width of its own at `width`, as the case view does, so every picture of a sheet is as wide. */
const pinFrame = async (page: Page, frame: Locator, width: number) => {
  await page.addStyleTag({ content: PINNED_FRAME_STYLE });
  await frame.evaluate((element, px) => {
    const { style } = element as unknown as { style: { setProperty: (name: string, value: string) => void } };
    style.setProperty('--picture-width', `${px}px`);
    element.setAttribute('data-picture-width', '');
  }, width);
  await settled(page);
};

const BOARD_SECTIONS = 'et-foundation-board section:has(> h3)';
const EXAMPLE_SECTIONS = `${FOUNDATION_EXAMPLE} [data-foundation-example]`;

const boardPicturesOf = async ({
  cell,
  pictured,
  folder,
  stem,
}: {
  cell: Locator;
  pictured: Locator;
  folder: string;
  stem: string;
}) => {
  const found: { file: string; board: string }[] = [];
  const sections = [
    ...(await cell.locator(BOARD_SECTIONS).filter({ visible: true }).all()),
    ...(await cell.locator(EXAMPLE_SECTIONS).filter({ visible: true }).all()),
  ];
  for (const section of sections) {
    const inside = await section.evaluate(
      (element, shown) => element === shown || (shown?.contains(element) ?? false),
      await pictured.elementHandle(),
    );
    if (inside) continue;
    const heading = (
      await timeStep('board heading', () =>
        section.evaluate((element) => element.querySelector(':scope > h3')?.textContent ?? ''),
      )
    )
      .replace(/\s+/gu, ' ')
      .trim();
    const board = heading || 'Beispiel';
    const file = join(folder, `${stem}-board-${found.length + 1}-${fileNameOf(board).slice(0, 40)}.png`);
    await section.scrollIntoViewIfNeeded();
    await paintedShotOf(section, { path: file });
    found.push({ file, board });
  }
  return found;
};

const sketchTargetOf = (sketchDir: string) => {
  const file = join(sketchDir, 'sketch.json');
  if (!existsSync(file)) return undefined;
  return (JSON.parse(readFileSync(file, 'utf8')) as { target?: string }).target;
};

const OVERFLOW_NAMES = 3;
const PROBLEMS_PER_KIND = 5;
const PROBLEM_TEXT_MAX = 400;

type LoggedMessage = { level: 'error' | 'warn'; text: string; stack: string; direction: string | null };

type ErrorHost = { closest?: (selector: string) => { getAttribute: (name: string) => string | null } | null };

type ConsoleWindow = {
  __etCellLog?: LoggedMessage[];
  addEventListener: (
    type: string,
    listener: (event: { error?: unknown; message?: string; reason?: unknown }) => void,
  ) => void;
};

/** Keeps every console error and warning of the page with the stack that logged it, so each finds its direction. */
const logConsole = () => {
  const target = globalThis as unknown as ConsoleWindow;
  const log: LoggedMessage[] = (target.__etCellLog = []);
  const textOf = (value: unknown) => {
    if (value instanceof Error) return value.message;
    if (typeof value === 'string') return value;
    try {
      return JSON.stringify(value) ?? String(value);
    } catch {
      return String(value);
    }
  };
  const directionOf = (value: unknown) => {
    const host = (value instanceof Error ? (value as { data?: { element?: ErrorHost } }).data?.element : null) ?? null;
    return typeof host?.closest === 'function'
      ? (host.closest('[data-direction]')?.getAttribute('data-direction') ?? null)
      : null;
  };
  const push = (level: LoggedMessage['level'], values: unknown[]) => {
    const stacks = [
      new Error().stack ?? '',
      ...values.map((value) => (value instanceof Error ? (value.stack ?? '') : '')),
    ];
    const direction = values.map(directionOf).find((key) => key !== null) ?? null;
    log.push({ level, text: values.map(textOf).join(' '), stack: stacks.join('\n'), direction });
  };

  Error.stackTraceLimit = 100;
  for (const level of ['error', 'warn'] as const) {
    const original = console[level].bind(console);
    console[level] = (...values: unknown[]) => {
      push(level, values);
      original(...values);
    };
  }
  target.addEventListener('error', (event) => push('error', [event.error ?? event.message]));
  target.addEventListener('unhandledrejection', (event) => push('error', [event.reason]));
};

const ANGULAR_WARNING = /\bNG0\d{3}\b/u;
const shortProblemOf = (text: string) => {
  const flat = text.replace(/\s+/gu, ' ').trim();
  return flat.length > PROBLEM_TEXT_MAX ? `${flat.slice(0, PROBLEM_TEXT_MAX)} …` : flat;
};

const consoleProblemsOf = (log: LoggedMessage[], directionPath: string, key: string) => {
  const paths = [directionPath, encodeURI(directionPath)];
  return log
    .filter(({ level, text }) => level === 'error' || ANGULAR_WARNING.test(text))
    .filter(
      ({ text, stack, direction }) =>
        direction === key || paths.some((path) => stack.includes(path) || text.includes(path)),
    )
    .map(({ level, text }) => `Browser-Konsole (${level === 'error' ? 'Fehler' : 'Warnung'}): ${shortProblemOf(text)}`);
};

type DrawnNode = {
  localName: string;
  innerText?: string;
  complete?: boolean;
  naturalWidth?: number;
  getAttribute: (name: string) => string | null;
  querySelector: (selector: string) => DrawnNode | null;
  querySelectorAll: (selector: string) => Iterable<DrawnNode>;
};

/** The broken images and the visible "undefined", "NaN", "[object Object]" or bare "null" a cell's drawing shows. */
const drawnProblemsOf = (frame: Locator) =>
  frame.evaluate((element, most) => {
    const root = (element as unknown as DrawnNode).querySelector('[data-direction-root]');
    if (!root) return [];
    const broken = /\bundefined\b|\bNaN\b|\[object Object\]|^null$|:\s*null$/u;
    const brokenImages = new Set<DrawnNode>();
    const images = [...root.querySelectorAll('img')].flatMap((image) => {
      const source = image.getAttribute('src') ?? '';
      const named = `<img alt="${image.getAttribute('alt') ?? ''}">`;
      const problem =
        !source.trim() || broken.test(source)
          ? `kaputtes Bild ${named}: src ist „${source}“`
          : image.complete && !image.naturalWidth
            ? `kaputtes Bild ${named}: ${source} lädt nicht`
            : null;
      if (problem) brokenImages.add(image);
      return problem ? [problem] : [];
    });
    const lines = (root.innerText ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => broken.test(line))
      .map((line) => `sichtbarer Text „${line}“`);
    const attributes = [...root.querySelectorAll('[alt], [title], [aria-label], [placeholder]')].flatMap((node) =>
      ['alt', 'title', 'aria-label', 'placeholder'].flatMap((name) => {
        if (name === 'alt' && brokenImages.has(node)) return [];
        const value = node.getAttribute(name)?.trim() ?? '';
        return value && broken.test(value) ? [`${name}="${value}" an <${node.localName}>`] : [];
      }),
    );
    return [images, lines, attributes].flatMap((kind) => {
      const unique = [...new Set(kind)];
      return unique.length > most ? [...unique.slice(0, most), `und ${unique.length - most} weitere`] : unique;
    });
  }, PROBLEMS_PER_KIND);

type Box = { left: number; right: number; width: number };
type Node = {
  localName: string;
  classList: Iterable<string>;
  children: Iterable<Node>;
  offsetWidth?: number;
  getBoundingClientRect: () => Box;
  querySelector: (selector: string) => Node | null;
  ownerDocument: {
    defaultView: {
      getComputedStyle: (node: Node) => { overflowX: string; transform: string; rotate: string; scale: string };
    } | null;
  };
};

const overflowOf = (frame: Locator) =>
  frame.evaluate((element, most) => {
    const frameNode = element as unknown as Node;
    const root = frameNode.querySelector('[data-direction-root]');
    const view = frameNode.ownerDocument.defaultView;
    if (!root || !view) return [];
    const bounds = frameNode.getBoundingClientRect();
    const scale = frameNode.offsetWidth ? bounds.width / frameNode.offsetWidth : 1;
    const named: string[] = [];
    const walk = (node: Node) => {
      for (const child of node.children) {
        if (named.length >= most) return;
        const style = view.getComputedStyle(child);
        const drawn = child.getBoundingClientRect();
        const own = style.transform !== 'none' || style.rotate !== 'none' || style.scale !== 'none';
        const width = own && child.offsetWidth !== undefined ? child.offsetWidth * scale : drawn.width;
        const left = drawn.left + (drawn.width - width) / 2;
        const box = { left, right: left + width, width };
        if (box.width > 0 && (box.right > bounds.right + 0.5 || box.left < bounds.left - 0.5))
          named.push(
            `${[child.localName, ...[...child.classList].slice(0, 2)].join('.')} is ${Math.round(box.width)}px wide`,
          );
        else if (style.overflowX === 'visible') walk(child);
      }
    };
    walk(root);
    return named;
  }, OVERFLOW_NAMES);

/**
 * Renders each direction's cell in the running Studio for `studioDesignRoot` (the design root itself, or for an SDK
 * sketch the design root of the project Studio runs for) and saves it as a PNG. With `widths` (a pages sketch) it
 * pictures the direction's cell of each width and names the outermost elements wider than that frame. A foundation's
 * picture is its board: the drawing, or the example grid when the cell shows only that (icons), plus one picture
 * (`board`) per board section or example its cell shows beside it.
 * `openPrivate` supplies Studio when the running one cannot render. `missing` says why Studio could not render.
 * `wait` bounds the milliseconds Studio may take to show a cell, and again the milliseconds a shown cell may take to
 * draw. With `caseWidth`, a cell without a width of its own is pictured in a frame of that width.
 */
export const cellPicturesOf = async (
  designRoot: string,
  product: string,
  sketch: string,
  directions: string[],
  studioDesignRoot = designRoot,
  widths: ProductWidth[] = [],
  wait = 60000,
  caseWidth: number | null = null,
  openPrivate?: () => Promise<RunningStudio>,
): Promise<CellPictures> => {
  if (openPrivate && !directions.length) {
    const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
    return missingPictures(`No directions to check in ${file}`, true);
  }
  const render = ({ url }: RunningStudio) =>
    renderCellPictures(url, designRoot, product, sketch, directions, widths, wait, caseWidth, !!openPrivate);
  const running = runningStudioOf(studioDesignRoot);
  const unavailable = running && (await unreachableStudioOf(running));
  const live = running
    ? unavailable
      ? missingPictures(unavailable, true)
      : await render(running)
    : missingPictures('Studio v2 does not run for this project', false);
  if (!openPrivate || !live.missing) return live;

  try {
    return await render(await openPrivate());
  } catch (error) {
    return {
      ...live,
      missing: `${live.missing}. ${error instanceof Error ? error.message : String(error)}`,
      failed: true,
    };
  }
};

const renderCellPictures = async (
  url: string,
  designRoot: string,
  product: string,
  sketch: string,
  directions: string[],
  widths: ProductWidth[],
  wait: number,
  caseWidth: number | null,
  requireDrawing: boolean,
): Promise<CellPictures> => {
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const target = sketchTargetOf(sketchDir);
  const foundation = !!target?.startsWith('foundations/');
  const drawsNothing = foundationOf(target)?.drawsNothing;
  let browser: Browser | undefined;
  const pictures: CellPicture[] = [];
  const unshown: UnshownCell[] = [];
  const unchecked: string[] = [];
  const problems: CellProblem[] = [];
  const drawnProblems = new Map<string, Set<string>>();
  const casesPictured = new Set<string>();
  let at = 'the sketch page';
  const failedRequests: string[] = [];
  const cells = directions.flatMap((direction): { direction: string; width: ProductWidth | null }[] =>
    widths.length ? widths.map((width) => ({ direction, width })) : [{ direction, width: null }],
  );

  try {
    browser = await timeStep('launch browser', async () => {
      const { chromium } = await import('playwright');
      return chromium.launch();
    });
    const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, locale: 'de-DE' });
    await page.addInitScript(logConsole);
    const openedAt = Date.now();
    page.on('response', (response) => {
      if (response.status() >= 400) failedRequests.push(`Vite antwortet ${response.status()} für ${response.url()}`);
    });
    await timeStep(`open ${sketch} in Studio`, () =>
      page.goto(`${url}/#${encodeURIComponent(`${product}/${sketch}`)}`),
    );
    await page.addStyleTag({ content: UNCAPPED_SCREEN_STYLE });
    const folder = preparePictureFolder(designRoot);

    for (const { direction, width } of cells) {
      const deadline = Date.now() + wait;
      const cellName = `${direction}${width ? ` ${width.name}` : ''}`;
      at = `cell ${cellName}`;
      const cell = await timeStep(
        `find cell ${cellName}`,
        () => directionCellOf(page, direction, width, wait, foundation, caseWidth),
        wait,
      );
      const frame = cell.locator('[data-sk-frame]');
      const failure = cell.locator('[data-direction-failed]:not([data-direction-progress])');
      const drawn = frame.locator('[data-direction-root] > :not(style), [role="alert"], p:not([data-cell-loading])');
      const example = cell.locator(FOUNDATION_EXAMPLE);
      const rendered = (
        foundation ? drawn.filter({ visible: true }).or(example.locator('[data-foundation-example]')) : drawn
      ).first();
      const folded = page.locator('section[data-round] details[data-unchosen]:not([open]) > summary').filter({
        hasText: new RegExp(`^(?:[a-z], )*${direction}(?:, [a-z])* nicht gewählt$`, 'u'),
      });
      const entry = join(sketchDir, direction, DIRECTION_ENTRY);
      const selector = directionSelectorOf(product, sketch, direction);
      const blankHost = drawsNothing ? ':not(style)' : selector;
      const blank = cell.filter({ has: page.locator(`[data-sk-frame] [data-direction-root] > ${blankHost}:empty`) });
      const absent =
        drawsNothing ||
        (existsSync(entry) &&
          readFileSync(entry, 'utf8') === emptyDirectionSource(selector, undefined, buildsOnSdk(designRoot, product)))
          ? folded.or(blank)
          : folded;

      const left = (await cell.count()) ? wait : Math.max(1, deadline - Date.now());
      const failedToLoad = async () =>
        (await failure.count()) > 0 ||
        failedRequests.some((request) => request.includes(`/sketches/${sketch}/${direction}/`)) ||
        switchFailuresOf(designRoot, product, sketch, direction, openedAt).some(isLoadFailure);
      const drawnInvisible = async () => !foundation && (await drawn.count()) > 0 && !(await drawn.first().isVisible());
      const waitStarted = Date.now();
      const shows = await timeStep(
        `compile and render cell ${cellName}`,
        () => renderedOrFailed(rendered.or(absent).first(), failedToLoad, left, undefined, drawnInvisible),
        left,
      ).then(
        (result) => result,
        () => false,
      );
      if (!shows) {
        const loading = await frame.locator('p[data-cell-loading]').count();
        const failed = await failedToLoad();
        const invisible = !failed && (await drawnInvisible());
        const failedAfter = failed || invisible ? Math.round((Date.now() - waitStarted) / 1000) : null;
        const reason = failed
          ? 'the cell shows a load failure'
          : invisible
            ? 'the direction has no visible drawing'
            : loading
              ? 'the cell did not finish loading'
              : 'the cell did not show';
        const log = await page.evaluate(() => (globalThis as unknown as ConsoleWindow).__etCellLog ?? []);
        const shown = (
          (await failure
            .first()
            .textContent({ timeout: 1000 })
            .catch(() => null)) ?? ''
        )
          .replace(/\s+/gu, ' ')
          .trim();
        const errors = [
          ...(shown ? [`Studio shows „${shown}“`] : []),
          ...consoleProblemsOf(log, `${join(sketchDir, direction)}/`, direction),
          ...failedRequests.filter((request) => request.includes(DESIGN_URL_ROOT)),
          ...switchFailuresOf(designRoot, product, sketch, direction, openedAt).filter(isLoadFailure),
        ];
        const state = errors.length ? errors.join('; ') : loading ? '' : await unshownStateOf(cell);
        const cause = state ? `: ${state}` : '';
        const detail = `${reason} ${failedAfter !== null ? `after ${failedAfter} s` : `within ${wait / 1000} s`}${cause}`;
        unchecked.push(`${entry} (cell ${cellName}): ${detail}`);
        unshown.push({
          direction,
          width,
          reason: detail,
          ...(errors.length ? { cause: true } : {}),
        });
        continue;
      }
      await page.evaluate('document.fonts.ready');
      await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
      if (!(await rendered.isVisible())) {
        const expected = drawsNothing && (await blank.isVisible());
        if (!expected && !(await absent.first().isVisible()))
          unchecked.push(`${entry} (cell ${cellName}): the direction has no visible drawing`);
        unshown.push(
          expected
            ? { direction, width, reason: 'this foundation defines values and draws nothing', cause: true }
            : { direction, width, reason: 'the direction has no visible drawing' },
        );
        continue;
      }

      await cell
        .and(page.locator('[data-layout-measured]'))
        .waitFor({ timeout: 5000 })
        .catch(() => undefined);
      await imagesLoaded(cell);
      const crop = cell.locator('[data-part-crop]');
      if (caseWidth && !width && !foundation && !(await crop.count())) await pinFrame(page, frame, caseWidth);
      const board = foundation && !(await frame.isVisible()) ? example.first() : frame;
      const shown = (await crop.count()) ? crop.first() : board;
      const hidden = await shown.evaluate((element) => {
        for (let node = element.parentElement; node; node = node.parentElement) {
          const overflowY = element.ownerDocument.defaultView?.getComputedStyle(node).overflowY;
          if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
            return node.scrollHeight - node.clientHeight;
          }
        }
        return 0;
      });
      if (hidden > 0) {
        const { height } = page.viewportSize() ?? { height: 0 };
        await page.setViewportSize({ width: 2400, height: Math.min(MAX_VIEWPORT_HEIGHT, height + hidden) });
        await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
      }
      const file = join(folder, `${product}-${sketch}-${direction}${width ? `-${width.name}` : ''}.png`);
      await timeStep(`picture ${cellName}`, () => paintedShotOf(shown, { path: file }), 15000);
      const written = new Date();
      utimesSync(folder, written, written);
      pictures.push({ direction, width, file, overflow: width ? await overflowOf(frame) : [] });
      if (!casesPictured.has(direction)) {
        casesPictured.add(direction);
        const cases = await switchCasePicturesOf({
          page,
          cell,
          shown,
          folder,
          stem: `${product}-${sketch}-${direction}`,
        });
        pictures.push(...cases.found.map((casePicture) => ({ direction, width, overflow: [], ...casePicture })));
        for (const reason of cases.unreached) unshown.push({ direction, width, reason });
        for (const reason of cases.limited) unshown.push({ direction, width, reason, cause: true });
        if (!(await cell.locator('[data-switches] [data-switch]').count())) {
          const axes = await axisCasePicturesOf({
            page,
            cell,
            folder,
            stem: `${product}-${sketch}-${direction}`,
            wait,
            budget: MAX_SWITCH_CASES - cases.found.length,
          });
          pictures.push(
            ...axes.found.map(({ file, switchCase, widthName }) => ({
              direction,
              width: widths.find(({ name }) => name === widthName) ?? width,
              overflow: [],
              file,
              switchCase,
            })),
          );
          for (const reason of axes.unreached) unshown.push({ direction, width, reason });
          for (const reason of axes.limited) unshown.push({ direction, width, reason, cause: true });
        }
        if (foundation) {
          await imagesLoaded(cell);
          const boards = await boardPicturesOf({
            cell,
            pictured: shown,
            folder,
            stem: `${product}-${sketch}-${direction}`,
          });
          pictures.push(...boards.map((boardPicture) => ({ direction, width, overflow: [], ...boardPicture })));
        }
      }
      const seen = drawnProblems.get(direction) ?? new Set();
      if (await failure.count()) {
        const note = ((await failure.first().textContent()) ?? '').replace(/\s+/gu, ' ').trim();
        seen.add(`Studio kann die Zelle ${cellName} nicht rendern, sie zeigt „${note}“`);
      }
      for (const problem of await drawnProblemsOf(frame)) seen.add(problem);
      for (const problem of await flatAutoSurfaceProblemsIn(frame)) seen.add(problem);
      drawnProblems.set(direction, seen);
    }
    const log = await page.evaluate(() => (globalThis as unknown as ConsoleWindow).__etCellLog ?? []);
    problems.push(
      ...directions.flatMap((direction) => {
        const directionPath = `${join(sketchDir, direction)}/`;
        const found = new Set([
          ...consoleProblemsOf(log, directionPath, direction),
          ...failedRequests.filter(
            (request) => request.includes(directionPath) || request.includes(encodeURI(directionPath)),
          ),
          ...(drawnProblems.get(direction) ?? []),
        ]);
        return [...found].map((problem) => ({ direction, problem }));
      }),
    );
  } catch (error) {
    const source =
      error instanceof Error
        ? error.stack
            ?.split('\n')
            .find((line) => line.includes('cell-picture.mts:'))
            ?.trim()
        : undefined;
    return {
      pictures: withTiles(pictures),
      unshown,
      problems,
      missing: `Studio could not render ${at} (${firstLineOf(error)})${source ? ` ${source}` : ''}`,
      failed: true,
    };
  } finally {
    await browser?.close();
  }

  const uncheckedCells = requireDrawing && unchecked.length ? unchecked.join('\n') : null;
  return { pictures: withTiles(pictures), unshown, problems, missing: uncheckedCells, failed: !!uncheckedCells };
};

const FOCUS_ROOM = 4;
const SIDES = [
  { key: 'before', label: 'vorher' },
  { key: 'after', label: 'nachher' },
] as const;

const firstLineOf = (error: unknown) => (error instanceof Error ? error.message.split('\n')[0] : String(error));
const unknownFor = (ids: string[], reason: string) =>
  Object.fromEntries(ids.map((id): [string, RebuildVerdictEntry] => [id, { verdict: 'unknown', reason }]));

const UNFORCED = 'Zustand im Nachher nicht erzwingbar';

const frameOf = async (
  row: Locator,
  side: (typeof SIDES)[number],
): Promise<{ frame: Locator } | { reason: string }> => {
  const frame = row.locator(`[data-rebuild-side="${side.key}"] [data-sk-frame]`);
  if (
    !(await frame.waitFor({ timeout: 30000 }).then(
      () => true,
      () => false,
    ))
  )
    return { reason: `Kein Render ${side.label}.` };

  await frame
    .locator('[data-direction-root] > :not(style), :scope > p:not([data-cell-loading])')
    .first()
    .waitFor({ timeout: 30000 });
  const failure = frame.locator(':scope > p:not([data-cell-loading])');
  if (await failure.count())
    return { reason: `Render ${side.label} fehlgeschlagen: ${(await failure.first().textContent())?.trim() ?? ''}` };

  await frame.scrollIntoViewIfNeeded();
  return (await frame.boundingBox()) ? { frame } : { reason: `Render ${side.label} ist nicht sichtbar.` };
};

type StyleRule = { constructor: { name: string }; selectorText?: string; cssRules?: Iterable<StyleRule> };

const forcedOf = (frame: Locator) =>
  frame.evaluate((element) => {
    const root = element.querySelector('[data-direction-root]');
    const interaction = root?.getAttribute('data-et-force');
    if (!root || !interaction || interaction === 'rest') return true;

    const marker = `data-et-force~="${interaction}"`;
    const selectors: string[] = [];
    const collect = (rules: Iterable<StyleRule>, inFrame: boolean) => {
      for (const rule of rules) {
        if (rule.constructor.name === 'CSSScopeRule' && !inFrame) continue;
        if (rule.selectorText?.includes(marker)) selectors.push(rule.selectorText);
        if (rule.cssRules) collect(rule.cssRules, inFrame);
      }
    };
    for (const sheet of element.ownerDocument.styleSheets as Iterable<{
      cssRules: Iterable<StyleRule>;
      ownerNode: Parameters<typeof element.contains>[0];
    }>) {
      try {
        collect(sheet.cssRules, !!sheet.ownerNode && element.contains(sheet.ownerNode));
      } catch {
        continue;
      }
    }

    return selectors.some((selector) => {
      try {
        return root.querySelector(selector) !== null;
      } catch {
        return false;
      }
    });
  });

const pairVerdictOf = async (page: Page, id: string): Promise<RebuildVerdictEntry> => {
  const row = page.locator(`[data-rebuild-case="${id.replaceAll('"', '\\"')}"]`);
  const frames: Locator[] = [];

  const found = await Promise.all(SIDES.map((side) => frameOf(row, side)));
  for (const side of found) {
    if (!('frame' in side)) return { verdict: 'unknown', reason: side.reason };
    frames.push(side.frame);
  }

  const [before, after] = frames;
  if (!before || !after) return { verdict: 'unknown', reason: 'Kein Render.' };
  if (!(await forcedOf(after))) return { verdict: 'unknown', reason: UNFORCED };

  const boxes = await Promise.all(frames.map((frame) => frame.boundingBox()));
  const width = Math.ceil(Math.max(...boxes.map((box) => box?.width ?? 0)));
  const height = Math.ceil(Math.max(...boxes.map((box) => box?.height ?? 0)));
  for (const frame of frames)
    await frame.evaluate(
      (element, size) => {
        element.style.boxSizing = 'border-box';
        element.style.width = `${size.width}px`;
        element.style.height = `${size.height}px`;
      },
      { width, height },
    );
  await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');

  const pictures: Pixels[] = [];
  for (const frame of frames) {
    await frame.scrollIntoViewIfNeeded();
    const box = await frame.boundingBox();
    if (!box) return { verdict: 'unknown', reason: 'Render ist nicht sichtbar.' };
    const scroll = await page.evaluate<{ x: number; y: number }>('({ x: scrollX, y: scrollY })');
    const png = await page.screenshot({
      clip: {
        x: Math.round(box.x + scroll.x) - FOCUS_ROOM,
        y: Math.round(box.y + scroll.y) - FOCUS_ROOM,
        width: width + 2 * FOCUS_ROOM,
        height: height + 2 * FOCUS_ROOM,
      },
      animations: 'disabled',
      caret: 'hide',
    });
    pictures.push(pixelsOfPng(png));
  }

  const [beforePixels, afterPixels] = pictures;

  return beforePixels && afterPixels && samePixels(beforePixels, afterPixels)
    ? { verdict: 'unchanged', reason: null }
    : { verdict: 'changed', reason: null };
};

const PAIR_LANES = 4;
const PAIRS_PER_LANE = 8;

const openRebuildPage = async (browser: Browser, url: string, revision: number, pairCount: number) => {
  const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, locale: 'de-DE' });
  await page.goto(url);
  await page.locator(`[data-rebuild-pairs][data-revision="${revision}"]`).waitFor({ timeout: 60000 });
  await page
    .waitForFunction(
      `document.querySelectorAll('[data-rebuild-side] [data-sk-frame]').length >= ${pairCount * 2}`,
      undefined,
      { timeout: 120000 },
    )
    .catch(() => undefined);
  await page.evaluate('document.fonts.ready');

  return page;
};

/**
 * Renders every before/after pair of a published rebuild in the running Studio for `studioDesignRoot` (the consumer's
 * design root) and compares their pixels. Each case is unchanged, changed or unknown with the reason it could not be
 * compared.
 */
export const rebuildVerdictsOf = async (
  studioDesignRoot: string,
  address: { owner: string; part: string; consumer: string },
  revision: number,
  ids: string[],
): Promise<Record<string, RebuildVerdictEntry>> => {
  const running = runningStudioOf(studioDesignRoot);
  if (!running) return unknownFor(ids, 'Studio v2 läuft für dieses Projekt nicht.');

  const { chromium } = await import('playwright');
  const browser = await timeStep('launch browser', () => chromium.launch());
  const compared: Record<string, RebuildVerdictEntry> = {};
  const verdicts: Record<string, RebuildVerdictEntry> = {};

  try {
    const chunks = lanesOf(ids, Math.min(PAIR_LANES, Math.ceil(ids.length / PAIRS_PER_LANE)));
    const urlOf = (chunk: string[]) => {
      const query = new URLSearchParams({ consumer: address.consumer });
      for (const id of chunk) query.append(PAIR_PARAM, id);

      return `${running.url}/?${query}#${encodeURIComponent(`${address.owner}:${address.part}`)}`;
    };
    const verdictOf = (page: Page, id: string) =>
      pairVerdictOf(page, id)
        .catch(() => pairVerdictOf(page, id))
        .catch((error: unknown) => ({
          verdict: 'unknown' as const,
          reason: `Vergleich fehlgeschlagen (${firstLineOf(error)})`,
        }));

    await Promise.all(
      chunks.map(async (chunk, lane) => {
        const page = await timeStep(`open rebuild page ${lane + 1}`, () =>
          openRebuildPage(browser, urlOf(chunk), revision, chunk.length),
        );
        for (const id of chunk) compared[id] = await timeStep(`compare ${id}`, () => verdictOf(page, id));
      }),
    );
    for (const id of ids) verdicts[id] = compared[id] as RebuildVerdictEntry;
  } catch (error) {
    return { ...unknownFor(ids, `Studio konnte den Neuaufbau nicht zeigen (${firstLineOf(error)})`), ...verdicts };
  } finally {
    await browser.close();
  }

  return verdicts;
};

type Area = { x: number; y: number; width: number; height: number };

type CropBox = { x: number; y: number; width: number; height: number };

const SAME_CSS_SIZE = 0.01;

const paintedAreaOf = ({ x, y, width, height }: CropBox): Area => ({
  x: Math.round(x),
  y: Math.round(y),
  width: Math.round(x + width) - Math.round(x),
  height: Math.round(y + height) - Math.round(y),
});

/**
 * The area to picture for `box`: Chromium paints a box at its rounded edges, so a box at a fractional offset covers one
 * pixel more or less than its twin. Two boxes with the same CSS size get the smaller of their painted sizes.
 */
const areaAt = (box: CropBox, mate: CropBox | null): Area => {
  const own = paintedAreaOf(box);
  if (!mate || Math.abs(mate.width - box.width) > SAME_CSS_SIZE || Math.abs(mate.height - box.height) > SAME_CSS_SIZE)
    return own;
  const other = paintedAreaOf(mate);

  return { ...own, width: Math.min(own.width, other.width), height: Math.min(own.height, other.height) };
};

type ShotOptions = { path?: string; timeout?: number };

/**
 * An element picture cut at the edges Chromium paints: Playwright's own element shot starts one pixel above a box whose
 * top is fractional from .5 up and shows that row as the page behind it.
 */
const paintedShotOf = async (element: Locator, options: ShotOptions = {}): Promise<Buffer> => {
  const page = element.page();
  const view = page.viewportSize();
  await element.scrollIntoViewIfNeeded();
  const box = await element.boundingBox();
  const area = box && box.width && box.height ? paintedAreaOf(box) : null;
  const fits =
    area &&
    view &&
    area.x >= 0 &&
    area.y >= 0 &&
    area.x + area.width <= view.width &&
    area.y + area.height <= view.height;
  if (!area || !fits) return element.screenshot({ ...options, timeout: options.timeout ?? 15000 });
  const scroll = await page.evaluate<{ x: number; y: number }>('({ x: scrollX, y: scrollY })');

  return page.screenshot({
    ...options,
    clip: { ...area, x: area.x + scroll.x, y: area.y + scroll.y },
    timeout: options.timeout ?? 15000,
  });
};

const sizeOfCrop = async (crop: Locator) => {
  const box = await crop.boundingBox();

  return box && box.width && box.height ? box : null;
};

const cropPixelsOf = async (page: Page, cell: Locator, mate: Locator): Promise<Pixels | null> => {
  const crop = cell.locator('[data-part-crop]');
  const shown = await crop.waitFor({ timeout: 30000 }).then(
    () => true,
    () => false,
  );
  if (!shown) return null;
  await crop.scrollIntoViewIfNeeded();
  await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');

  const box = await sizeOfCrop(crop);
  const mateBox = await sizeOfCrop(mate.locator('[data-part-crop]')).catch(() => null);
  const view = page.viewportSize();
  const area = box && areaAt(box, mateBox);
  if (!box || !area || !view)
    return pixelsOfPng(await crop.screenshot({ animations: 'disabled', caret: 'hide', timeout: 15000 }));

  if (area.height > view.height || area.width > view.width)
    return pixelsOfPng(await crop.screenshot({ animations: 'disabled', caret: 'hide', timeout: 15000 }));
  const scroll = await page.evaluate<{ x: number; y: number }>('({ x: scrollX, y: scrollY })');

  return pixelsOfPng(
    await page.screenshot({
      clip: { ...area, x: area.x + scroll.x, y: area.y + scroll.y },
      animations: 'disabled',
      caret: 'hide',
      timeout: 15000,
    }),
  );
};

const USER_LANES = 3;

const BEFORE_CELLS = '[data-pair-before] et-direction-cell';
const AFTER_CELLS = '[data-pair-after] et-direction-cell';

const pairCropAreasOf = (pair: Locator) =>
  pair.evaluate(
    (element, sides) => {
      const crops = sides
        .flatMap((cells) => [...element.querySelectorAll(cells)])
        .map((cell) => cell.querySelector('[data-part-crop]'));
      const visible = (crop: Element) => {
        const box = crop.getBoundingClientRect();
        const inside = (left: number, top: number, right: number, bottom: number) =>
          box.left >= left && box.top >= top && box.right <= right && box.bottom <= bottom;
        if (!inside(0, 0, innerWidth, innerHeight)) return false;
        for (let clip = crop.parentElement; clip; clip = clip.parentElement) {
          const style = getComputedStyle(clip);
          if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
          const frame = clip.getBoundingClientRect();
          const left = frame.left + clip.clientLeft;
          const top = frame.top + clip.clientTop;
          if (!inside(left, top, left + clip.clientWidth, top + clip.clientHeight)) return false;
        }

        return true;
      };
      if (!crops.every((crop) => !crop || visible(crop))) return null;

      return crops.map((crop) => {
        const box = crop?.getBoundingClientRect();
        return box ? { x: box.x + scrollX, y: box.y + scrollY, width: box.width, height: box.height } : null;
      });
    },
    [BEFORE_CELLS, AFTER_CELLS],
  );

const cropShownIn = (cell: Locator) =>
  cell
    .locator('[data-part-crop]')
    .waitFor({ timeout: 30000 })
    .then(
      () => true,
      () => false,
    );

const rowCropsOf = async (page: Page, pair: Locator, cells: Locator[]): Promise<(Pixels | null)[] | null> => {
  const shown = await Promise.all(cells.map(cropShownIn));
  await pair.scrollIntoViewIfNeeded();
  await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');

  const boxes = await pairCropAreasOf(pair);
  if (!boxes || boxes.length !== cells.length) return null;
  const half = boxes.length / 2;
  const areas = boxes.map((box, index) => {
    if (!box || !shown[index] || !box.width || !box.height) return null;
    const mateIndex = (index + half) % boxes.length;
    const mate = boxes[mateIndex];

    return areaAt(box, shown[mateIndex] && mate?.width && mate.height ? mate : null);
  });
  const placed = areas.filter((area): area is Area => !!area);
  if (!placed.length) return areas.map(() => null);

  const left = Math.min(...placed.map((area) => area.x));
  const top = Math.min(...placed.map((area) => area.y));
  const row = pixelsOfPng(
    await page.screenshot({
      clip: {
        x: left,
        y: top,
        width: Math.max(...placed.map((area) => area.x + area.width)) - left,
        height: Math.max(...placed.map((area) => area.y + area.height)) - top,
      },
      animations: 'disabled',
      caret: 'hide',
      timeout: 15000,
    }),
  );

  return areas.map((area) => area && pixelsWithin(row, { ...area, x: area.x - left, y: area.y - top }));
};

const userCropsOf = async (page: Page, pair: Locator): Promise<UserCrops['crops'] | null> => {
  await pair.waitFor({ timeout: 60000 });
  const before = await pair.locator(BEFORE_CELLS).all();
  const after = await pair.locator(AFTER_CELLS).all();
  if (before.length !== after.length) return null;

  const row = await rowCropsOf(page, pair, [...before, ...after]);
  if (row)
    return before.map((_, index) => {
      const left = row[index] ?? null;
      return { before: left, after: left && (row[before.length + index] ?? null) };
    });

  const crops: UserCrops['crops'] = [];
  for (const [index, cell] of before.entries()) {
    const mate = after[index] as Locator;
    const left = await cropPixelsOf(page, cell, mate);
    crops.push({ before: left, after: left && (await cropPixelsOf(page, mate, cell)) });
  }

  return crops;
};

/**
 * The merged users of the ready change sketch whose crops look the same before and after at every width, by the rebuild
 * pair rule `samePixels`; null when Studio does not run or cannot show the sketch.
 */
export const unchangedUsersOf = async (
  studioDesignRoot: string,
  product: string,
  sketch: string,
  running = runningStudioOf(studioDesignRoot),
): Promise<string[] | null> => {
  if (!running) return null;

  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const openChangePage = async () => {
    const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, locale: 'de-DE' });
    await page.goto(`${running.url}/#${encodeURIComponent(`${product}/${sketch}`)}`);
    await page.locator('[data-change-ready]').first().waitFor({ timeout: 60000 });

    return page;
  };

  try {
    const page = await openChangePage();
    const pairs = page.locator('[data-user-pair]');
    if (!(await pairs.count())) return [];
    const parts = (await Promise.all((await pairs.all()).map((pair) => pair.getAttribute('data-user-pair')))).filter(
      (part): part is string => !!part,
    );

    const lanes = await Promise.all(
      lanesOf(parts, USER_LANES).map(async (lane, index) => {
        const lanePage = index === 0 ? page : await openChangePage();
        await lanePage.evaluate('document.fonts.ready');
        const users: UserCrops[] = [];
        for (const part of lane) {
          const crops = await userCropsOf(
            lanePage,
            lanePage.locator(`[data-user-pair="${part.replaceAll('"', '\\"')}"]`),
          );
          if (crops) users.push({ part, crops });
        }

        return users;
      }),
    );

    return foldedUsersOf(lanes.flat());
  } catch {
    return null;
  } finally {
    await browser.close();
  }
};
