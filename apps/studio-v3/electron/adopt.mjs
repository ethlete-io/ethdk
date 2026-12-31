import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { productThemesOf } from '../src/app/direction-theme.ts';
import { DATA_DIR } from './data-sets.mjs';
import { colorsCssOf } from './colors.mjs';
import { THEMES_FILE, themesTextOf } from './product-themes.mjs';
import { COMPONENTS_DIR, ELEMENTS_DIR, startPageFilesIn } from './page-files.mjs';
import { DIRECTION_ROUND } from './page-look.mjs';
import { relocatedSourceOf } from './free-adopt-imports.mjs';
import { FONTS_DIR } from './fonts.mjs';
import { adoptedIconsJsonOf, DRAWN_SET, iconFilesOf, ICONS_DIR } from './icons.mjs';
import { adoptedLogoJsonOf, LOGO_DRAWINGS, LOGO_ORIGINAL, logoAssetOf, OWN_LOGO_ID } from './logo.mjs';
import { ownLogoSvgOf } from '../src/app/own-logo.ts';
import {
  briefMeeting,
  isPageId,
  freePageOf,
  layoutRoundNumberOf,
  layoutVariantOf,
  ownFilesOf,
  pageFilesOf,
  pageOf,
  askedOf,
  componentRoundsOf,
  isRoundOf,
  roundKindOf,
  settledAtOf,
  settleKeyOf,
  takenOf,
  newSectionRoundDirOf,
  NEW_SECTIONS,
  pageIdsOf,
  START_PAGE_ID,
  NOT_SPLIT_REFUSAL,
} from './page.mjs';
import { adoptReplyRepeatsEventOf } from './quiet-turns.mjs';
import { jsonTextOf, writeProduct } from './product-write.mjs';
import { spacingCssOf } from './spacing.mjs';
import {
  finishReplaceFiles,
  ownBausteineOf,
  placedComponentsOf,
  replaceFiles,
  replacePage,
  unusedAfterOf,
} from './start-page-replace.mjs';
import { fontFilesOf, typographyCssOf } from './typography.mjs';
import { serialized } from './queue.mjs';
import { metPagesOf } from './met-pages.mjs';
import { principlesOf, withPrincipleOf } from './principles.mjs';
import {
  readJson,
  readText,
  typographyFolderOf,
  spacingFolderOf,
  iconsFolderOf,
  logoFolderOf,
  ROUNDS_KEY_OF_STEP,
  startStateOf,
  pageFolderNamesOf,
} from './product-state.mjs';
import { isAheadOfCopy } from './shown-copy.mjs';
import { variantFilesOf } from './variant-page-files.mjs';
import { refusalOf } from './refusal.mjs';

/** What a pick that Studio does not take now throws; the window reads its name and shows the sentence beside the button. */
export const pickNotTaken = (text) => Object.assign(new Error(text), { name: 'PickNotTakenError' });

const goneRefusalOf = (draft) => {
  console.error(`Studio v3: the pick of a draft that is gone: ${draft}`);

  return refusalOf('Diesen Entwurf gibt es nicht mehr.');
};

/** Adopts one option of a step and records the step's newest round in `start/adopted.json`, on a page, a section or a component the newest that is not among `request.inWork`: the canvas then shows only later rounds. A picked start page is split into its Bausteine: `picked` is that `{ split, round, newest }` (see `namesTurnOf`, `writeNames`), of every other pick the `{ written }` files. A section alternative is adopted on page `request.pageId` (the start page by default). Resolves whether the agent's reply would only repeat the event line. With `request.into` it reads `folder`, the shown copy, and writes the product `into`; `request.toProduct` turns the paths of the copy into those of `request.shown`. */
export async function adoptOption(folder, request) {
  await finishReplaceFiles(request.into ?? folder);
  const state = await startStateOf(folder, { pageId: request.pageId ?? START_PAGE_ID });
  if (request.step === 'startseite' && !request.section) {
    const picked = await adoptLayoutVariant(folder, state, request);

    return { replyRepeatsEvent: false, ...(picked ? { picked } : {}) };
  }
  if (request.step === 'startseite') return adoptSectionAlternative(folder, state, request);
  const { next, remove = [] } = await adoptedFilesOf(folder, state, request);
  const adopted = await adoptedJsonOf(folder, state, request.step);
  await writeChange(folder, request.change ?? null, {
    into: request.into,
    next: { ...next, [ADOPTED_JSON]: adopted },
    remove,
  });

  return { replyRepeatsEvent: false };
}

/** Settles round `round` and the older ones of its place without a pick, nothing else changes: the files of the round stay, as after a pick. Takes the request of `adoptOption` without an `id`. Resolves with false, and writes nothing, when the round was settled before. */
export const dropRound = async (
  folder,
  { into = folder, change = null, step, round, section, after = false, component = false, pageId = START_PAGE_ID },
) => {
  await finishReplaceFiles(into);
  checkedPageIdOf(pageId);
  const write = async (path, value) => {
    await writeChange(folder, change, { into, next: { [path]: jsonTextOf(value) }, remove: [], draws: false });

    return true;
  };
  if (step !== 'startseite' || (!section && pageId === START_PAGE_ID)) {
    const stored = await readJson(join(into, ADOPTED_JSON));

    return round > (stored?.[step] ?? 0) && write(ADOPTED_JSON, { ...stored, [step]: round });
  }
  if (!section) {
    const { changes } = pageFilesOf(pageId);
    const stored = await readJson(join(into, changes));

    return round > (stored?.dropped ?? 0) && write(changes, { ...stored, dropped: round });
  }
  const { sectionRounds, settled } = await startStateOf(folder, { pageId });
  const shown = sectionRounds.find((one) => isRoundOf(one, { section, number: round, after, component }));
  const isSettled = ({ kind, targetId, number }) =>
    kind === roundKindOf({ component, after }) && targetId === section && number >= round;
  if (!shown && settled.some(isSettled)) return false;
  if (!shown) throw goneRefusalOf(`Runde ${round} von ${section}`);
  const { changes } = component ? componentRoundsOf(section) : pageFilesOf(shown.ownerId ?? pageId);
  const stored = await readJson(join(into, changes));
  const settledAt = settledAtOf(stored);
  const key = settleKeyOf(section, after);

  return write(changes, { ...stored, settledAt: { ...settledAt, [key]: Math.max(round, settledAt[key] ?? 0) } });
};

const DRAWN_FILE = /^[^.]+\.(?:html|css|json|component\.ts|drawings\.html)$/u;
const COLORS_JSON = join('foundations', 'colors', 'colors.json');
const COLORS_CSS = join('foundations', 'colors', 'colors.css');

/** Per step the round up to which the person's last pick settled every round; `drawnBefore` names the later start page rounds that were in work at that pick. */
const ADOPTED_JSON = join('start', 'adopted.json');

const jsonOf = (value) => `${JSON.stringify(value, null, 2)}\n`;

const BRIEF_JSON = join('start', 'brief.json');

/** What the wishes that the picked variant at `path` of `folder` names change in the product `into`: `next` holds its brief with them met, `remove` the pages nobody picked that this leaves without an open wish. */
const metBy = async (folder, path, { into = folder, pageId = null, clearsPages = true, drawnPages = [] }) => {
  const before = await readJson(join(into, BRIEF_JSON));
  const after = briefMeeting(before, (await readJson(join(folder, path)))?.meets);
  if (!after) return { next: {}, remove: [] };
  const stays = (page) => page.pageId === pageId || drawnPages.includes(page.pageId);

  return {
    next: { [BRIEF_JSON]: jsonOf(after) },
    remove: clearsPages ? metPagesOf(folder, { before, after, stays }) : [],
  };
};

const adoptedJsonOf = async (folder, state, step) => {
  const newest = Math.max(0, ...(state[ROUNDS_KEY_OF_STEP[step]] ?? []).map((round) => round.number));

  return jsonOf({ ...(await readJson(join(folder, ADOPTED_JSON))), [step]: newest });
};

/** What a pick of page round `round` settles: every one of `layoutRounds` up to `settled`, the newest that is not `inWork`. `drawnBefore` are the later rounds that started before the pick, `newest` is the last round there is in the page folder `dir`. */
const settledByPick = async (dir, { round, layoutRounds, inWork }) => {
  const written = (await readdir(dir).catch(() => [])).map((name) => layoutRoundNumberOf(name) ?? 0);
  const finished = layoutRounds.map(({ number }) => number).filter((number) => !inWork.includes(number));
  const settled = Math.max(round, ...finished);
  const later = [...new Set([...written, ...inWork])].filter((number) => number > settled).sort((a, b) => a - b);

  return { settled, newest: later.at(-1) ?? settled, ...(later.length ? { drawnBefore: later } : {}) };
};

/** Writes the files of the change the person made; its line in the chat stands with them or not at all. */
const writeChange = async (folder, change, { into, next, remove, draws = true }) => {
  const { withoutLostDrawingsOf } = await import('./page-drawings.mjs');
  const left = draws ? withoutLostDrawingsOf(folder, { next, remove }) : { next, remove };
  await replaceFiles(folder, { into, ...left, line: lineOf(change), draws });
};

const lineOf = (change) => (change ? { id: change.id, text: change.text, forAgent: change.forAgent } : null);

const readPageOf = async (folder, id) => {
  const files = pageFilesOf(checkedPageIdOf(id));
  const {
    html,
    css,
    pageText: text,
  } = id === START_PAGE_ID
    ? await startPageFilesIn(folder, files)
    : {
        pageText: await readText(join(folder, files.page)),
        html: await readText(join(folder, files.html)),
        css: await readText(join(folder, files.css)),
      };
  if (text === null) return null;

  return pageOf(text, { id, html: html ?? undefined, css: css ?? '' });
};

const FRAME_SECTION_REFUSAL =
  'Dieser Abschnitt gehört zum Rahmen aller Seiten: verschieben und weglassen geht nur auf der Startseite.';

const ownHtmlOf = async (folder, pageId) => {
  const file = ownFilesOf(pageId).html;
  const html = await readText(join(folder, file));
  if (html === null) throw new Error(`${file} fehlt`);

  return html;
};

const splitStartPageOf = async (folder) => {
  const start = await readPageOf(folder, START_PAGE_ID);
  if (!start?.split) throw refusalOf(NOT_SPLIT_REFUSAL);

  return start;
};

/** The own sections of page `pageId` of a split product. Throws when the start page is not split yet, when the page's own html is missing, or when `section` stands in the frame a further page takes from the start page. */
const ownSectionsOf = async (folder, pageId, section) => {
  checkedPageIdOf(pageId);
  const start = await splitStartPageOf(folder);
  if (pageId === START_PAGE_ID) return start.sections;
  const html = await ownHtmlOf(folder, pageId);
  const { frameIdsOf } = await import('./further-page.mjs');
  if (frameIdsOf(start.free.html).includes(section)) throw refusalOf(FRAME_SECTION_REFUSAL);

  return freePageOf({ html }).sections;
};

const sectionRoundsOn = (state, pageId) => (state.pageId === pageId ? state.sectionRounds : []);

export const checkedPageIdOf = (pageId) => {
  if (!isPageId(pageId)) throw new Error(`"${pageId}" ist keine Seiten-id`);

  return pageId;
};

const asStored = (option) => {
  const copy = { ...option };
  delete copy.inWork;
  delete copy.places;
  delete copy.recommended;

  return copy;
};

const withoutFolders = (files, folders) =>
  Object.fromEntries(Object.entries(files).filter(([path]) => !folders.some((dir) => path.startsWith(`${dir}/`))));

/** The files `next` of a change without the components it leaves without a use or with nothing to draw, whose folders are `unused`. */
const withoutUnusedOf = async (folder, { next, remove = [] }) => {
  const { drawsNothingOf } = await import('./draws-nothing.mjs');
  const empty = await drawsNothingOf(folder, { next, remove });
  const written = { ...next, ...empty.next };
  const unused = [...new Set([...empty.gone, ...(await unusedAfterOf(folder, { next: written, remove }))])];

  return { next: withoutFolders(written, unused), unused };
};

async function adoptSectionAlternative(
  folder,
  state,
  {
    section,
    round,
    id,
    shown: seen,
    after = false,
    component = false,
    pageId = START_PAGE_ID,
    change = null,
    into = folder,
    toProduct = (value) => value,
    clearsPages,
    drawnPages,
    inWork = [],
  },
  { dry = false } = {},
) {
  checkedPageIdOf(pageId);
  const { free } = await splitStartPageOf(folder);
  const isAtFrame =
    !component &&
    !after &&
    pageId !== START_PAGE_ID &&
    (await import('./further-page.mjs')).frameIdsOf(free.html).includes(section);
  const ownerId = isAtFrame ? START_PAGE_ID : pageId;
  const files = component ? componentRoundsOf(section) : pageFilesOf(ownerId);
  await ownHtmlOf(folder, ownerId);
  const kind = roundKindOf({ component, after });
  const isRound = (candidate) => isRoundOf(candidate, { section, number: round, component, after });
  const roundDir = `${files.dir}/${section}-round-${round}`;
  const rounds = sectionRoundsOn(state, pageId);
  const shown = rounds.find(isRound);
  const alternative = shown?.alternatives.find((candidate) => candidate.id === id);
  if (!alternative) throw goneRefusalOf(`Alternative ${id} aus Runde ${round} von ${section}`);
  if (seen && JSON.stringify(asStored(seen)) !== JSON.stringify(asStored(toProduct(alternative)))) {
    throw pickNotTaken(`Alternative ${id} von ${section} hat sich seit der Anzeige geändert, bitte neu ansehen`);
  }
  const ownerRounds =
    ownerId === pageId ? rounds : sectionRoundsOn(await startStateOf(folder, { pageId: ownerId }), ownerId);
  const newest = Math.max(
    round,
    ...ownerRounds
      .filter(
        (candidate) =>
          candidate.section === section && roundKindOf(candidate) === kind && !inWork.includes(candidate.number),
      )
      .map((candidate) => candidate.number),
  );
  const settleKey = settleKeyOf(after ? alternative.section.id : section, after);
  // The shown copy may be behind the product: a mark that only the product has would be lost.
  const storedChanges = await readJson(join(into, files.changes));
  const settledAt = settledAtOf(storedChanges);
  const asked = component ? askedOf(storedChanges).filter((askedId) => askedId !== section) : [];
  const taken = takenOf(storedChanges);
  const settling = shown.direct
    ? { settledAt, taken: { ...taken, [settleKey]: [...(taken[settleKey] ?? []), round] } }
    : { settledAt: { ...settledAt, [settleKey]: Math.max(newest, settledAt[settleKey] ?? 0) } };
  const changesOf = (older = {}) => ({
    [files.changes]: jsonTextOf({
      ...storedChanges,
      ...settling,
      settledAt: { ...settling.settledAt, ...older },
      asked: asked.length ? asked : undefined,
    }),
  });
  const { pickedSectionOf } = await import('./split-edit.mjs');
  const { offeredDrawingsOf, pickedDrawingsOf } = await import('./page-drawings.mjs');
  const {
    entries: drawnEntries,
    settled,
    refused,
  } = await pickedSectionOf(folder, {
    pageId: ownerId,
    section,
    roundDir,
    alternative,
    after,
    component,
    unusedAfter: (written) => unusedAfterOf(folder, { next: { ...written, ...changesOf() } }),
  });
  if (dry) return { refused };
  const entries = [
    ...drawnEntries,
    ...pickedDrawingsOf(folder, { pageId, roundDir, id }),
    ...(after ? [] : offeredDrawingsOf(folder, { pageId: ownerId, roundDir, place: shown })),
  ];
  const recordPath = join(folder, files.dir, `${section}.split.json`);
  const isWritten = await Promise.all(entries.map(async ([path, text]) => (await readText(path)) === text));
  const changed = entries.filter((_, index) => !isWritten[index]);
  const older = Object.fromEntries(Object.entries(settled).filter(([key, number]) => number > (settledAt[key] ?? 0)));
  const { next, unused } = await withoutUnusedOf(folder, {
    next: {
      ...Object.fromEntries(changed.map(([path, text]) => [relative(folder, path), text])),
      ...changesOf(older),
    },
  });
  const met = await metBy(folder, join(roundDir, `${id}.json`), { into, clearsPages, drawnPages });
  await writeChange(folder, change, {
    into,
    next: { ...next, ...met.next },
    // Without a new record the old one still describes the replaced markup: a later split would put the new look in its place.
    remove: [
      ...unused,
      ...met.remove,
      ...(component && !entries.some(([path]) => path === recordPath) ? [relative(folder, recordPath)] : []),
    ],
  });

  return {
    replyRepeatsEvent: adoptReplyRepeatsEventOf({ section }),
    picked: { written: Object.keys(next) },
    meetsWish: Object.keys(met.next).length > 0,
  };
}

/** Whether the product `folder` is ahead of its shown copy `shownFolder` in what a pick settles: the variant `id` itself and, on a section or a component, every newer round of the same place that is not among `inWork`. Without an `id`, for a drop, it is the whole round and every older one at that place, on page `pageId` alone. */
export const isPlaceRewritten = async (
  folder,
  shownFolder,
  { round, id, section = null, component = false, after = false, pageId, inWork = [] },
) => {
  const owners = component
    ? [componentRoundsOf(section)]
    : [...new Set([pageId, section && id ? START_PAGE_ID : pageId])].map(pageFilesOf);
  const prefix = `${section ?? 'layouts'}-round-`;
  const isSettled = (name, number) =>
    DRAWN_FILE.test(name) &&
    (!id
      ? number <= round
      : number === round
        ? name.startsWith(`${id}.`)
        : section !== null && !after && number > round && !inWork.includes(number));
  const paths = new Set();
  for (const root of [folder, shownFolder])
    for (const { dir } of owners)
      for (const roundDir of await readdir(join(root, dir)).catch(() => [])) {
        if (!roundDir.startsWith(prefix)) continue;
        const path = `${dir}/${roundDir}`;
        const number = Number(roundDir.slice(prefix.length));
        const [names, data] = await Promise.all(
          [path, `${path}/${DATA_DIR}`].map((at) => readdir(join(root, at)).catch(() => [])),
        );
        for (const name of names) if (isSettled(name, number)) paths.add(`${path}/${name}`);
        for (const name of data)
          if (name.endsWith('.json') && isSettled(name, number)) paths.add(`${path}/${DATA_DIR}/${name}`);
      }

  return isAheadOfCopy(folder, shownFolder, [...paths]);
};

const isReplacedBy = async (folder, round, adoptedPath) => {
  const page = await readPageOf(folder, START_PAGE_ID).catch(() => null);

  return Boolean(page?.free) && round > ((await readJson(adoptedPath))?.startseite ?? 0);
};

/** The ids a new start page cannot use: those of the Bausteine that stay when it is written. */
const takenIdsOf = async (folder, removed) => {
  const ids = await Promise.all(
    [ELEMENTS_DIR, COMPONENTS_DIR].map(async (dir) =>
      (await readdir(join(folder, dir)).catch(() => [])).filter((id) => !removed.includes(join(dir, id))),
    ),
  );

  return ids.flat();
};

/** Studio cannot turn the picked variant into a page of sections and components; nothing is written. `message` is the reason for the agent. */
export class PickRefusal extends Error {}

const refusingPick = async (task) => {
  try {
    return await task();
  } catch (error) {
    throw new PickRefusal(error.message, { cause: error });
  }
};

/** Throws unless every section of the drawn `html` is an element of its own in `files` or places one of the elements `placed`. */
const checkWhole = async (html, { files, reasons, placed = [] }) => {
  const elements = Object.keys(files).filter((path) => path.startsWith(`${ELEMENTS_DIR}/`) && path.endsWith('.json'));
  const { elementsOf } = await import('./tailwind-css.mjs');
  const standing = placed.length
    ? elementsOf(html).filter(
        ({ attributes }) =>
          attributes.has('data-section') && placed.some((id) => attributes.has(`studio-element-${id}`)),
      )
    : [];
  if (elements.length + standing.length < freePageOf({ html }).sections.length) {
    throw new Error(`Diese Bereiche lassen sich nicht herauslösen: ${reasons.join('; ')}`);
  }
};

/** The ids of the elements of the product that stay beside `removed`: a variant can place them. */
const placedIn = async (folder, removed) => {
  const { bausteineIn } = await import('./bausteine.mjs');

  return bausteineIn(folder, basename(folder)).flatMap(({ id, kind, dir }) =>
    kind === 'element' && !removed.includes(relative(folder, dir)) ? [id] : [],
  );
};

const splitOfPick = async (folder, page, { removed, newSets }) => {
  const { splitOf } = await import('./split-start-page.mjs');
  const { tailwindPageOf } = await import('./split-tailwind.mjs');
  const { dataSetIdsIn } = await import('./data-loops.mjs');
  const { componentNamesIn, standingIn } = await import('./split-known.mjs');
  const placed = await placedIn(folder, removed);
  const split = splitOf(await tailwindPageOf(folder, page), {
    placed,
    known: standingIn(folder, removed),
    sets: [...dataSetIdsIn(folder), ...newSets],
    taken: await takenIdsOf(folder, removed),
    takenNames: componentNamesIn(folder, removed),
  });
  await checkWhole(page.html, { files: split.files, reasons: split.plain.reasons, placed });

  return split;
};

const pickedSetsOf = async (folder, page) => (await import('./round-sets.mjs')).pickedSetsOf(folder, page);

const furtherSplitOf = async (folder, pageId, content, { removed, newSets }) => {
  const { drawnContentSplitOf } = await import('./split-content.mjs');
  const placed = await placedIn(folder, removed);
  const split = await drawnContentSplitOf(folder, pageId, content, {
    taken: await takenIdsOf(folder, removed),
    placed,
    kept: await placedComponentsOf(folder, content.html),
    removed,
    newSets,
  });
  await checkWhole(content.html, { ...split, placed });

  return split;
};

/** Writes the picked variant of a round for a further page of a split product: its content alone, split; the frame stays with the start page. */
const adoptFurtherVariant = async (folder, { pageId, round, id, change, into, drawnPages, inWork = [] }, dry) => {
  const { layoutRounds } = await startStateOf(folder, { pageId });
  const variant = layoutRounds.find(({ number }) => number === round)?.variants.find((one) => one.id === id);
  if (!variant) throw goneRefusalOf(`Variante ${id} aus Runde ${round} der Seite ${pageId}`);
  const files = pageFilesOf(pageId);
  const toDir = join(folder, files.dir);
  const roundDir = join(toDir, `layouts-round-${round}`);
  const [json, drawnHtml] = await Promise.all(
    ['json', 'html'].map((ending) => readText(join(roundDir, `${id}.${ending}`))),
  );
  const { css, source: writtenSource } = await variantFilesOf(folder, { pageId, round, id, html: drawnHtml });
  const {
    html,
    source: drawnSource,
    ids: newSets,
    files: setFiles,
  } = await refusingPick(() =>
    pickedSetsOf(folder, { file: join(roundDir, `${id}.html`), html: drawnHtml, source: writtenSource }),
  );
  const { source, copies } =
    drawnSource === null
      ? { source: null, copies: [] }
      : await refusingPick(() => relocatedSourceOf({ source: drawnSource, fromDir: roundDir, toDir, roundDir }));
  const stands = existsSync(join(folder, files.page));
  const settledRound = (await readJson(join(folder, files.page)))?.round ?? 0;
  const removed = stands ? await ownBausteineOf(folder, pageId, html, { settledRound }) : [];
  const { files: split, refused } = await refusingPick(() =>
    furtherSplitOf(folder, pageId, { html, css, source }, { removed, newSets }),
  );
  if (dry) return { refused };
  const { pickedDrawingsOf } = await import('./page-drawings.mjs');
  const met = await metBy(folder, relative(folder, join(roundDir, `${id}.json`)), { into, pageId, drawnPages });
  const { settled, drawnBefore } = await settledByPick(join(into ?? folder, files.dir), {
    round,
    layoutRounds,
    inWork,
  });
  const page = {
    free: true,
    split: true,
    name: JSON.parse(json).page.name.trim(),
    round: settled,
    drawnBefore,
    replaced: true,
  };
  const entries = [
    ...setFiles,
    ...Object.entries({ ...split, [files.page]: JSON.stringify(page) }).map(([path, text]) => [
      join(folder, path),
      text,
    ]),
    ...pickedDrawingsOf(folder, { pageId, roundDir: relative(folder, roundDir), id, files: split }),
    ...copies,
    ...Object.entries(met.next).map(([path, text]) => [join(folder, path), text]),
  ];
  await (stands
    ? replacePage(folder, pageId, entries, [...removed, ...met.remove], { into, line: lineOf(change) })
    : writeChange(folder, change, { into, next: nextOf(folder, entries), remove: met.remove }));

  return { written: Object.keys(split) };
};

const nextOf = (folder, entries) => Object.fromEntries(entries.map(([path, text]) => [relative(folder, path), text]));

const dryPickOf = async (folder, { pageId = START_PAGE_ID, ...pick }) => {
  try {
    return await serialized(folder, async () => {
      await finishReplaceFiles(folder);

      const adopt = pick.section ? adoptSectionAlternative : adoptLayoutVariant;

      return adopt(folder, await startStateOf(folder, { pageId }), { ...pick, pageId }, { dry: true });
    });
  } catch (error) {
    return { error, refused: [] };
  }
};

/** The reason a pick of variant `id` would be refused now, or null; writes no page. */
export const pickErrorOf = async (folder, pick) => (await dryPickOf(folder, pick)).error?.message ?? null;

/** `pickErrorOf`, only for a variant Studio cannot split: the reason the agent can act on. */
export const pickRefusalOf = async (folder, pick) => (await splitCheckOf(folder, pick)).reason;

/** What the agent can act on before a pick of `pick`: `reason` as `pickRefusalOf` gives it, and `refused`, the components it marked that would stay plain markup, as `{ mark, reason }`. */
export const splitCheckOf = async (folder, pick) => {
  const { error, refused } = await dryPickOf(folder, pick);

  return { reason: error instanceof PickRefusal ? error.message : null, refused: refused.filter(({ mark }) => mark) };
};

async function adoptLayoutVariant(
  folder,
  state,
  { round, id, pageId = START_PAGE_ID, change = null, into, drawnPages, inWork = [] },
  { dry = false } = {},
) {
  if (pageId !== START_PAGE_ID) await splitStartPageOf(folder);
  const variant = state.layoutRounds.find((candidate) => candidate.number === round)?.variants.find((v) => v.id === id);
  if (!variant) {
    throw goneRefusalOf(`Variante ${id} aus Runde ${round} der Seite ${pageId}`);
  }
  const files = pageFilesOf(pageId);
  const adoptedPath = join(folder, 'start', 'adopted.json');
  if (pageId !== START_PAGE_ID)
    return adoptFurtherVariant(folder, { pageId, round, id, change, into, drawnPages, inWork }, dry);
  const stands = existsSync(join(folder, files.page));
  if (stands && !(await isReplacedBy(folder, round, adoptedPath))) throw refusalOf('Die Startseite steht schon');
  const roundDir = join(folder, files.dir, `layouts-round-${round}`);
  const text = await readFile(join(roundDir, `${id}.json`), 'utf8');
  const drawnHtml = await readText(join(roundDir, `${id}.html`));
  const { css, source: writtenSource } = await variantFilesOf(folder, { pageId, round, id, html: drawnHtml });
  layoutVariantOf(text, id, { html: drawnHtml ?? undefined, css });
  const { adoptedFreePageSourceOf, freePageNamesOf } = await import('./design-component.mjs');
  const {
    html,
    source: variantSource,
    ids: newSets,
    files: setFiles,
  } = await refusingPick(async () =>
    pickedSetsOf(folder, {
      file: join(roundDir, `${id}.html`),
      html: drawnHtml,
      source: writtenSource,
    }),
  );
  const settledRound = (await readJson(adoptedPath))?.startseite ?? 0;
  const removed = stands ? await ownBausteineOf(folder, pageId, html, { settledRound }) : [];
  const { split, copies } = await refusingPick(async () => {
    const { source, copies } =
      variantSource === null
        ? { source: null, copies: [] }
        : await relocatedSourceOf({
            source: variantSource,
            fromDir: roundDir,
            toDir: join(folder, files.dir),
            roundDir,
          });
    const pageSource =
      source === null
        ? null
        : adoptedFreePageSourceOf({ names: freePageNamesOf(basename(folder), pageId), html, source });

    return { split: await splitOfPick(folder, { html, css, source: pageSource }, { removed, newSets }), copies };
  });
  if (dry) return { refused: split.plain.refused };
  const { pickedDrawingsOf } = await import('./page-drawings.mjs');
  const look = variant.look ? await lookFilesOf(folder, state, variant.look) : { next: {}, remove: [] };
  const met = await metBy(folder, relative(folder, join(roundDir, `${id}.json`)), { into, pageId, drawnPages });
  const gone = stands ? [...removed, ...Object.values(ownFilesOf(pageId))] : [];
  const isGone = (path) => gone.some((own) => path === own || path.startsWith(`${own}/`));
  const { settled, newest, drawnBefore } = await settledByPick(join(into ?? folder, files.dir), {
    round,
    layoutRounds: state.layoutRounds,
    inWork,
  });
  const entries = [
    ...Object.entries(look.next)
      .filter(([path]) => !isGone(path))
      .map(([path, content]) => [join(folder, path), content]),
    ...setFiles,
    ...Object.entries(split.files)
      .map(([path, text]) => [join(folder, path), text])
      .reverse(),
    ...pickedDrawingsOf(folder, { pageId, roundDir: relative(folder, roundDir), id, files: split.files }),
    ...copies,
    ...Object.entries(met.next).map(([path, text]) => [join(folder, path), text]),
    [adoptedPath, jsonOf({ ...(await readJson(adoptedPath)), startseite: settled, drawnBefore })],
  ];
  await (stands
    ? replacePage(folder, pageId, entries, [...removed, ...look.remove, ...met.remove], { into, line: lineOf(change) })
    : writeChange(folder, change, { into, next: nextOf(folder, entries), remove: [...look.remove, ...met.remove] }));

  return { split, round: settled, newest };
}

/** The folder of the section or component round `round` shown on page `pageId`. */
export const roundPathOf = (folder, { pageId, round: { section, number, component = false } }) =>
  (component ? [componentRoundsOf(section)] : [pageFilesOf(pageId), pageFilesOf(START_PAGE_ID)])
    .map((files) => `${files.dir}/${section}-round-${number}`)
    .find((dir) => existsSync(join(folder, dir)));

/** Leaves the direct change in `dir` to the person as an open round instead of taking it over. */
export const offerDirect = async (folder, dir) => {
  const next = {};
  for (const name of await readdir(join(folder, dir))) {
    const stored = name.endsWith('.json') ? await readJson(join(folder, dir, name)) : null;
    if (stored?.direct === true) next[`${dir}/${name}`] = jsonTextOf({ ...stored, direct: undefined });
  }
  await writeProduct(folder, { next });
};

/** Carries out a direct change that moves its section or leaves it out, with its round settled. Resolves with what no longer works without the section, or ''. */
const placeDirect = async (folder, { pageId, section, number, place, change }) => {
  if (place.drop) return dropSection(folder, section, pageId, change);
  // A change before it in the same turn may have moved a section: the page of a further page is generated from its content here.
  if (pageId !== START_PAGE_ID) await startStateOf(folder, { pageId });
  const { changes } = pageFilesOf(pageId);
  const stored = await readJson(join(folder, changes));
  const taken = takenOf(stored);
  const settled = { ...taken, [section]: [...(taken[section] ?? []), number] };
  await moveSection(folder, section, place, pageId, change, {
    [changes]: jsonTextOf({ ...stored, settledAt: settledAtOf(stored), taken: settled }),
  });

  return '';
};

/** Whether the canvas can draw the direct change `alternative`; one that moves its section has nothing to draw. */
const isDrawable = ({ unreadable, component }) => !unreadable && (!component?.error || component.draws === true);

/** Settles the round in `dir` without taking it over: its files stay. */
const settleDirect = async (folder, dir, { section, number }) => {
  const path = join(dirname(dir), 'changes.json');
  const stored = await readJson(join(folder, path));
  const taken = takenOf(stored);
  const settled = { ...taken, [section]: [...(taken[section] ?? []), number] };
  await writeProduct(folder, {
    next: { [path]: jsonTextOf({ ...stored, settledAt: settledAtOf(stored), taken: settled }) },
  });
};

/** Takes the direct round `round` of page `pageId` over. Resolves `{ picked }` as `adoptOption` does, `{ broken }` (see `dropSection`) when it moves its section or leaves it out, `{ offered }` when it is drawn but Studio cannot take it over and it stays for the person to pick, or null when it cannot be drawn: the page stays as it was, the files of the round stay. */
export const adoptDirect = async (folder, { pageId, round, change }) => {
  const { section, number, component = false } = round;
  const [alternative] = round.alternatives;
  const { place } = alternative;
  const canOffer = !place && round.alternatives.some(isDrawable);
  try {
    if (round.alternatives.length > 1) throw new Error('it has several files');
    if (!isDrawable(alternative)) throw new Error('it cannot be drawn');
    if (place) return { broken: await placeDirect(folder, { pageId, section, number, place, change }) };
    const { picked } = await adoptOption(folder, {
      change,
      step: 'startseite',
      round: number,
      id: alternative.id,
      section,
      component,
      pageId,
      // Studio clears the pages when the turn lands: only there it knows which rounds the same turn has just drawn.
      clearsPages: false,
    });

    return { picked };
  } catch (error) {
    console.error(`Studio v3: the direct change ${section} ${number} is not taken over: ${error.message}`);
    const dir = roundPathOf(folder, { pageId, round });
    if (dir) await (canOffer ? offerDirect(folder, dir) : settleDirect(folder, dir, round));

    return dir && canOffer ? { offered: true } : null;
  }
};

const writePrinciples = async (folder, change) => {
  const brief = await readJson(join(folder, BRIEF_JSON));
  if (!brief) throw new Error('start/brief.json fehlt: Grundsätze gibt es erst nach dem Briefing');
  await writeProduct(folder, {
    next: { [BRIEF_JSON]: jsonTextOf({ ...brief, principles: change(principlesOf(brief)) }) },
  });
};

/** Writes a principle the person confirmed into `start/brief.json` (`{ text, replaces }`, see `checkedProposalOf`); refuses an ill-formed item and an 8th. */
export const adoptPrinciple = (folder, proposal) => writePrinciples(folder, (list) => withPrincipleOf(list, proposal));

/** Removes the principle `text` from `start/brief.json`. */
export const removePrinciple = (folder, text) =>
  writePrinciples(folder, (list) => {
    if (!list.includes(text)) throw refusalOf(`Den Grundsatz „${text}“ gibt es nicht`);

    return list.filter((item) => item !== text);
  });

/** Keeps component `id`, which the person named, from being removed as one that draws nothing until a round of it is taken. An id no component has is dropped. Resolves with the files it wrote, null for none. */
export const markComponentAsked = async (folder, id) => {
  const { bausteineIn } = await import('./bausteine.mjs');
  const isKnown = bausteineIn(folder, basename(folder)).some((one) => one.kind === 'component' && one.id === id);
  if (!isKnown) return null;
  const { changes } = componentRoundsOf(id);
  const stored = await readJson(join(folder, changes));
  if (askedOf(stored).includes(id)) return null;
  const next = { [changes]: jsonTextOf({ ...stored, settledAt: settledAtOf(stored), asked: [id] }) };
  await writeProduct(folder, { next });

  return next;
};

/** Ends the open rounds of new sections that a later one of the same page replaces: those before the first round of new sections of the page among `drawn`, the rounds (`{ pageId, number, after }`) of the turn that just ended. Resolves with the files it wrote. */
export const settleNewSections = async (folder, drawn) => {
  const key = settleKeyOf(NEW_SECTIONS, true);
  const written = [];
  for (const id of pageIdsOf(await pageFolderNamesOf(folder))) {
    const files = pageFilesOf(id);
    const names = await readdir(join(folder, files.dir)).catch(() => []);
    const numbers = names.flatMap((name) => newSectionRoundDirOf(name)?.number ?? []);
    const current = drawn.filter(({ after, pageId }) => after && pageId === id).map(({ number }) => number);
    if (!current.length) continue;
    const last = Math.max(0, ...numbers.filter((number) => number < Math.min(...current)));
    const stored = await readJson(join(folder, files.changes));
    const settledAt = settledAtOf(stored);
    if (last <= (settledAt[key] ?? 0)) continue;
    await writeProduct(folder, {
      next: { [files.changes]: jsonTextOf({ ...stored, settledAt: { ...settledAt, [key]: last } }) },
    });
    written.push(files.changes);
  }

  return written;
};

/** Moves a section of page `pageId` (the start page by default) directly after the section `after` (null: first), in the html that holds its own sections; the frame stays. The files `more` (path to text) are written in the same step. */
export const moveSection = async (folder, section, { after }, pageId = START_PAGE_ID, change = null, more = {}) => {
  await finishReplaceFiles(folder);
  await ownSectionsOf(folder, pageId, section);
  const { placedPageOf } = await import('./split-moves.mjs');
  const next = { ...more, [ownFilesOf(pageId).html]: placedPageOf(folder, { pageId, section, after }) };
  await writeChange(folder, change, { next, remove: [], draws: false });
};

/** Removes an own section of page `pageId` (the start page by default): the tag leaves its html, and the element's folder goes when nothing else uses it; its leftover round files are ignored from then on. Resolves one sentence on what no longer works without it, or ''. */
export const dropSection = async (folder, section, pageId = START_PAGE_ID, change = null) => {
  await finishReplaceFiles(folder);
  const sections = await ownSectionsOf(folder, pageId, section);
  const { droppedSectionOf } = await import('./split-drop.mjs');
  const { next: dropped, remove, broken } = droppedSectionOf(folder, { pageId, section, sections });
  const { next, unused } = await withoutUnusedOf(folder, { next: dropped, remove });
  await writeChange(folder, change, { next, remove: [...remove, ...unused] });

  return broken;
};

const colorFilesOf = async (folder, state, { round, direction, values }) => {
  if (state.base !== 'sdk')
    return { next: { [COLORS_JSON]: jsonOf({ round, ...values }), [COLORS_CSS]: colorsCssOf(values) } };
  const { material } = values.colors;
  const themes = productThemesOf(direction, values.colors);
  const { renamedSurfacesOf } = await import('./surface-names.mjs');
  const renamed = state.adopted
    ? await renamedSurfacesOf(folder, {
        before: productThemesOf(state.adopted, state.colors?.colors ?? null).surfaceThemes,
        after: themes.surfaceThemes,
      })
    : {};

  return {
    next: {
      ...renamed,
      [THEMES_FILE]: themesTextOf(themes),
      [COLORS_JSON]: jsonOf({ round, ...values, colors: material ? { material } : {} }),
    },
    remove: [COLORS_CSS],
  };
};

const typographyFilesOf = async (folder, state, { round, values }) => {
  const typography = relative(folder, typographyFolderOf(folder));
  const fonts = await Promise.all(
    fontFilesOf(values).map(async (file) => [join('assets', 'fonts', file), await readFile(new URL(file, FONTS_DIR))]),
  );

  return {
    next: {
      ...Object.fromEntries(fonts),
      [join(typography, 'typography.json')]: jsonOf({ round, ...values }),
      [join(typography, 'typography.css')]: typographyCssOf(values),
    },
  };
};

const spacingFilesOf = (folder, state, { round, values }) => {
  const spacing = relative(folder, spacingFolderOf(folder));

  return {
    next: {
      [join(spacing, 'spacing.json')]: jsonOf({ round, ...values }),
      [join(spacing, 'spacing.css')]: spacingCssOf(values),
    },
  };
};

const iconSetFilesOf = async (folder, state, { round, values, svgKey }) => {
  const isDrawn = values.set === DRAWN_SET;
  const svgs = svgKey === values.set ? [] : Object.entries(state.iconSvgs?.[svgKey] ?? {});
  if (isDrawn && !svgs.length) throw new Error(`Iconset ${values.id} hat keine gültigen Icons`);
  const files = isDrawn
    ? svgs.map(([name, svg]) => [`${name}.svg`, svg])
    : [
        ...(await Promise.all(
          iconFilesOf(values.set).map(async ({ from, to }) => [to, await readFile(new URL(from, ICONS_DIR))]),
        )),
        ...svgs.map(([name, svg]) => [`${name}.svg`, svg]),
      ];
  const names = isDrawn ? svgs.map(([name]) => name) : undefined;

  return {
    next: {
      ...Object.fromEntries(files.map(([file, content]) => [join('assets', 'icons', file), content])),
      [join(relative(folder, iconsFolderOf(folder)), 'icons.json')]: jsonOf(
        adoptedIconsJsonOf({ number: round }, values, names),
      ),
    },
  };
};

/** By step, the files `{ next, remove }` that make `values` the foundation; `direction` is the one that stands with them. */
const FILES_OF_FOUNDATION = {
  farben: colorFilesOf,
  schrift: typographyFilesOf,
  abstaende: spacingFilesOf,
  icons: iconSetFilesOf,
};

/** The files `{ next, remove }` that make the `look` a page brings the direction and the foundations of the product. */
const lookFilesOf = async (folder, state, { direction, foundations }) => {
  const brand =
    state.adopted?.sample.brand ??
    (state.logo?.own ? null : state.logo?.name) ??
    (await readJson(join(folder, 'product.json')))?.name?.trim();

  return foundationFilesOf(folder, state, {
    direction: { round: DIRECTION_ROUND, ...direction, sample: { brand: brand || basename(folder) } },
    foundations,
    svgKey: foundations.icons.svgKey,
  });
};

const foundationFilesOf = async (folder, state, { direction, foundations, svgKey }) => {
  const parts = await Promise.all(
    Object.entries(foundations).map(([step, values]) =>
      FILES_OF_FOUNDATION[step](folder, state, {
        round: DIRECTION_ROUND,
        direction,
        values,
        svgKey,
      }),
    ),
  );

  return {
    next: Object.assign({ [join('start', 'direction.json')]: jsonOf(direction) }, ...parts.map(({ next }) => next)),
    remove: parts.flatMap(({ remove = [] }) => remove),
  };
};

const ownLogoFilesOf = (folder, { round, own: { bytes, colors } }) => {
  const data = Buffer.from(bytes);
  let read;
  try {
    read = ownLogoSvgOf(data);
  } catch (error) {
    throw pickNotTaken(error.message);
  }
  const { svg, type } = read;
  const original = type === 'png' ? { original: LOGO_ORIGINAL } : {};
  const choice = { id: OWN_LOGO_ID, name: 'Eigenes Logo', why: '', colors, own: true, ...original };

  return {
    next: {
      [`assets/${logoAssetOf()}`]: `${svg}\n`,
      ...(type === 'png' ? { [`assets/${LOGO_ORIGINAL}`]: data } : {}),
      [relative(folder, join(logoFolderOf(folder), 'logo.json'))]: jsonOf(adoptedLogoJsonOf({ number: round }, choice)),
    },
    remove: [
      ...LOGO_DRAWINGS.map((drawing) => `assets/${logoAssetOf(drawing)}`),
      ...(type === 'png' ? [] : [`assets/${LOGO_ORIGINAL}`]),
    ],
  };
};

/** The files `{ next, remove }` that make option `id` of a foundation step the adopted one; `own` is the logo the person uploaded instead of an option. */
async function adoptedFilesOf(folder, state, { step, round, id, own }) {
  if (step === 'logo' && own) return ownLogoFilesOf(folder, { round, own });
  const optionIn = (rounds, key, label) => {
    const option = rounds.find(({ number }) => number === round)?.[key].find((candidate) => candidate.id === id);
    if (!option) throw goneRefusalOf(`${label} ${id} aus Runde ${round}`);

    return option;
  };
  const filesOf = (values) =>
    FILES_OF_FOUNDATION[step](folder, state, { round, direction: state.adopted, values, svgKey: values.svgKey });
  if (step === 'farben') return filesOf(optionIn(state.colorRounds, 'palettes', 'Palette'));
  if (step === 'schrift') return filesOf(optionIn(state.typographyRounds, 'pairings', 'Schriftpaar'));
  if (step === 'abstaende') return filesOf(optionIn(state.spacingRounds, 'scales', 'Abstandsskala'));
  if (step === 'icons') return filesOf(optionIn(state.iconRounds, 'sets', 'Iconset'));
  if (step === 'logo') {
    const logoRound = state.logoRounds.find((candidate) => candidate.number === round);
    const choice = logoRound?.logos.find((candidate) => candidate.id === id);
    const svg = state.logoSvgs[`${round}:${id}`];
    if (!choice || !svg) throw goneRefusalOf(`Logo ${id} aus Runde ${round}`);
    const logo = logoFolderOf(folder);
    const svgOf = (drawing) => state.logoSvgs[`${round}:${id}:${drawing}`];
    const drawings = LOGO_DRAWINGS.filter(svgOf);
    const json = `${JSON.stringify(adoptedLogoJsonOf(logoRound, choice, drawings), null, 2)}\n`;

    return {
      next: {
        [`assets/${logoAssetOf()}`]: `${svg}\n`,
        ...Object.fromEntries(drawings.map((drawing) => [`assets/${logoAssetOf(drawing)}`, `${svgOf(drawing)}\n`])),
        [relative(folder, join(logo, 'logo.json'))]: json,
      },
      remove: [
        ...LOGO_DRAWINGS.filter((drawing) => !svgOf(drawing)).map((drawing) => `assets/${logoAssetOf(drawing)}`),
        `assets/${LOGO_ORIGINAL}`,
      ],
    };
  }
  throw new Error(`Schritt ${step} kennt kein Übernehmen`);
}
