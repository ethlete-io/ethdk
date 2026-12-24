import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { writeAllAtomic, writeAtomic } from './atomic-write.mjs';
import { productThemesOf } from '../src/app/direction-theme.ts';
import { colorsCssOf } from './colors.mjs';
import { THEMES_FILE, themesTextOf } from './product-themes.mjs';
import { COMPONENTS_DIR, drawnCssOf, ELEMENTS_DIR, startPageFilesIn } from './page-files.mjs';
import { relocatedSourceOf } from './free-adopt-imports.mjs';
import { FONTS_DIR } from './fonts.mjs';
import { adoptedIconsJsonOf, DRAWN_SET, iconFilesOf, ICONS_DIR } from './icons.mjs';
import { adoptedLogoJsonOf, LOGO_DRAWINGS, logoAssetOf } from './logo.mjs';
import {
  isPageId,
  freePageOf,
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
  newSectionRoundDirOf,
  NEW_SECTIONS,
  pageIdsOf,
  START_PAGE_ID,
  NOT_SPLIT_REFUSAL,
} from './page.mjs';
import { adoptReplyRepeatsEventOf } from './quiet-turns.mjs';
import { spacingCssOf } from './spacing.mjs';
import { finishReplaceFiles, ownBausteineOf, replaceFiles, replacePage, unusedAfterOf } from './start-page-replace.mjs';
import { fontFilesOf, typographyCssOf } from './typography.mjs';
import { queueOf } from './queue.mjs';
import { forgetUndo, keepingUndo, undoneFilesOf } from './undo.mjs';
import { principlesOf, withPrincipleOf } from './principles.mjs';
import {
  readJson,
  readText,
  colorsFolderOf,
  typographyFolderOf,
  spacingFolderOf,
  iconsFolderOf,
  logoFolderOf,
  ROUNDS_KEY_OF_STEP,
  startStateOf,
  pageFolderNamesOf,
} from './product-state.mjs';

/** Adopts one option of a step and records the step's newest round in `start/adopted.json`: the canvas then shows only later rounds. A picked start page is split into its Bausteine: `picked` is that `{ split, round }` (see `namesTurnOf`, `writeNames`), of every other pick the `{ written }` files. A section alternative is adopted on page `request.pageId` (the start page by default). Resolves whether the agent's reply would only repeat the event line. */
export async function adoptOption(folder, request) {
  const state = await startStateOf(folder, { pageId: request.pageId ?? START_PAGE_ID });
  if (request.step === 'startseite' && !request.section) {
    const picked = await adoptLayoutVariant(folder, state, request);
    await forgetUndo(folder);

    return { replyRepeatsEvent: false, ...(picked ? { picked } : {}) };
  }
  if (request.step === 'startseite') return adoptSectionAlternative(folder, state, request);
  const isRepick = request.step === 'farben' && state.colors !== null;
  if (!isRepick) {
    await writeAdopted(folder, state, request);
    await forgetUndo(folder);
    await settleStep(folder, state, request.step);

    return { replyRepeatsEvent: false };
  }
  await changing(
    folder,
    request.change,
    async () => {
      await writeAdopted(folder, state, request);
      await settleStep(folder, state, request.step);
    },
    [COLORS_JSON, COLORS_CSS, THEMES_FILE, ADOPTED_JSON],
  );

  return { replyRepeatsEvent: false };
}

const COLORS_JSON = join('foundations', 'colors', 'colors.json');
const COLORS_CSS = join('foundations', 'colors', 'colors.css');
const ADOPTED_JSON = join('start', 'adopted.json');

async function settleStep(folder, state, step) {
  const newest = Math.max(0, ...(state[ROUNDS_KEY_OF_STEP[step]] ?? []).map((round) => round.number));
  const path = join(folder, ADOPTED_JSON);
  await writeAtomic(path, `${JSON.stringify({ ...(await readJson(path)), [step]: newest }, null, 2)}\n`);
}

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
  if (!start?.split) throw new Error(NOT_SPLIT_REFUSAL);

  return start;
};

/** The own sections of page `pageId` of a split product. Throws when the start page is not split yet, when the page's own html is missing, or when `section` stands in the frame a further page takes from the start page. */
const ownSectionsOf = async (folder, pageId, section) => {
  checkedPageIdOf(pageId);
  const start = await splitStartPageOf(folder);
  if (pageId === START_PAGE_ID) return start.sections;
  const html = await ownHtmlOf(folder, pageId);
  const { frameIdsOf } = await import('./further-page.mjs');
  if (frameIdsOf(start.free.html).includes(section)) throw new Error(FRAME_SECTION_REFUSAL);

  return freePageOf({ html }).sections;
};

const sectionRoundsOn = (state, pageId) => (state.pageId === pageId ? state.sectionRounds : []);

export const checkedPageIdOf = (pageId) => {
  if (!isPageId(pageId)) throw new Error(`"${pageId}" ist keine Seiten-id`);

  return pageId;
};

const withoutInWorkMark = (option) => {
  const copy = { ...option };
  delete copy.inWork;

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
  { section, round, id, shown: seen, after = false, component = false, pageId = START_PAGE_ID, change = null },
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
  const shown = sectionRoundsOn(state, pageId).find(isRound);
  if (!shown?.alternatives.some((candidate) => candidate.id === id)) {
    throw new Error(`Alternative ${id} aus Runde ${round} von ${section} nicht gefunden`);
  }
  const roundDir = `${files.dir}/${section}-round-${round}`;

  return changing(folder, change && shown.direct ? { ...change, direct: roundDir } : change, async () => {
    const fresh = await startStateOf(folder, { pageId });
    const freshRounds = sectionRoundsOn(fresh, pageId);
    const shownRound = freshRounds.find(isRound);
    const alternative = shownRound?.alternatives.find((candidate) => candidate.id === id);
    if (!alternative) throw new Error(`Alternative ${id} aus Runde ${round} von ${section} nicht gefunden`);
    if (seen && JSON.stringify(withoutInWorkMark(seen)) !== JSON.stringify(alternative)) {
      throw new Error(`Alternative ${id} von ${section} hat sich seit der Anzeige geändert, bitte neu ansehen`);
    }
    const changesPath = join(folder, files.changes);
    const ownerRounds =
      ownerId === pageId ? freshRounds : sectionRoundsOn(await startStateOf(folder, { pageId: ownerId }), ownerId);
    const newest = Math.max(
      round,
      ...ownerRounds
        .filter((candidate) => candidate.section === section && roundKindOf(candidate) === kind)
        .map((candidate) => candidate.number),
    );
    const settleKey = settleKeyOf(after ? alternative.section.id : section, after);
    const storedChanges = await readJson(changesPath);
    const settledAt = settledAtOf(storedChanges);
    const asked = component ? askedOf(storedChanges).filter((askedId) => askedId !== section) : [];
    const changesOf = (older = {}) => ({
      [files.changes]: `${JSON.stringify({ ...storedChanges, settledAt: { ...settledAt, ...older, [settleKey]: Math.max(newest, settledAt[settleKey] ?? 0) }, asked: asked.length ? asked : undefined }, null, 2)}\n`,
    });
    const { pickedSectionOf } = await import('./split-edit.mjs');
    const { entries, settled } = await pickedSectionOf(folder, {
      pageId: ownerId,
      section,
      roundDir,
      alternative,
      after,
      component,
      unusedAfter: (written) => unusedAfterOf(folder, { next: { ...written, ...changesOf() } }),
    });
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
    await replaceFiles(folder, {
      next,
      // Without a new record the old one still describes the replaced markup: a later split would put the new look in its place.
      remove: [
        ...unused,
        ...(component && !entries.some(([path]) => path === recordPath) ? [relative(folder, recordPath)] : []),
      ],
    });

    return { replyRepeatsEvent: adoptReplyRepeatsEventOf({ section }), picked: { written: Object.keys(next) } };
  });
}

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

/** Throws unless every section of the drawn `html` is an element of its own in `files`. */
const checkWhole = (html, { files, reasons }) => {
  const elements = Object.keys(files).filter((path) => path.startsWith(`${ELEMENTS_DIR}/`) && path.endsWith('.json'));
  if (elements.length < freePageOf({ html }).sections.length) {
    throw new Error(`Diese Bereiche lassen sich nicht herauslösen: ${reasons.join('; ')}`);
  }
};

const splitOfPick = async (folder, page, { removed, newSets }) => {
  const { splitOf } = await import('./split-start-page.mjs');
  const { tailwindPageOf } = await import('./split-tailwind.mjs');
  const { dataSetIdsIn } = await import('./data-loops.mjs');
  const split = splitOf(await tailwindPageOf(folder, page), {
    sets: [...dataSetIdsIn(folder), ...newSets],
    taken: await takenIdsOf(folder, removed),
  });
  checkWhole(page.html, { files: split.files, reasons: split.plain.reasons });

  return split;
};

const pickedSetsOf = async (folder, page) => (await import('./round-sets.mjs')).pickedSetsOf(folder, page);

const furtherSplitOf = async (folder, pageId, content, { removed, newSets }) => {
  const { drawnContentSplitOf } = await import('./split-content.mjs');
  const split = await drawnContentSplitOf(folder, pageId, content, {
    taken: await takenIdsOf(folder, removed),
    removed,
    newSets,
  });
  checkWhole(content.html, split);

  return split.files;
};

/** Writes the picked variant of a round for a further page of a split product: its content alone, split; the frame stays with the start page. */
const adoptFurtherVariant = async (folder, { pageId, round, id }, dry) => {
  const { layoutRounds } = await startStateOf(folder, { pageId });
  const variant = layoutRounds.find(({ number }) => number === round)?.variants.find((one) => one.id === id);
  if (!variant) throw new Error(`Variante ${id} aus Runde ${round} der Seite ${pageId} nicht gefunden`);
  const files = pageFilesOf(pageId);
  const toDir = join(folder, files.dir);
  const roundDir = join(toDir, `layouts-round-${round}`);
  const [json, drawnHtml, writtenSource] = await Promise.all(
    ['json', 'html', 'component.ts'].map((ending) => readText(join(roundDir, `${id}.${ending}`))),
  );
  const css = await drawnCssOf(roundDir, id);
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
  const removed = stands ? await ownBausteineOf(folder, pageId, html) : [];
  const split = await refusingPick(() => furtherSplitOf(folder, pageId, { html, css, source }, { removed, newSets }));
  if (dry) return null;
  const page = {
    free: true,
    split: true,
    name: JSON.parse(json).page.name.trim(),
    round: Math.max(...layoutRounds.map(({ number }) => number)),
    replaced: true,
  };
  const entries = [
    ...setFiles,
    ...Object.entries({ ...split, [files.page]: JSON.stringify(page) }).map(([path, text]) => [
      join(folder, path),
      text,
    ]),
    ...copies,
  ];
  await (stands
    ? replacePage(folder, pageId, entries, removed)
    : replaceFiles(folder, {
        next: Object.fromEntries(entries.map(([path, text]) => [relative(folder, path), text])),
        remove: [],
      }));

  return { written: Object.keys(split) };
};

const dryPickOf = async (folder, { round, id, pageId = START_PAGE_ID }) => {
  try {
    await adoptLayoutVariant(folder, await startStateOf(folder, { pageId }), { round, id, pageId }, { dry: true });

    return null;
  } catch (error) {
    return error;
  }
};

/** The reason a pick of variant `id` would be refused now, or null; writes no page. */
export const pickErrorOf = async (folder, pick) => (await dryPickOf(folder, pick))?.message ?? null;

/** `pickErrorOf`, only for a variant Studio cannot split: the reason the agent can act on. */
export const pickRefusalOf = async (folder, pick) => {
  const error = await dryPickOf(folder, pick);

  return error instanceof PickRefusal ? error.message : null;
};

async function adoptLayoutVariant(folder, state, { round, id, pageId = START_PAGE_ID }, { dry = false } = {}) {
  if (pageId !== START_PAGE_ID) await splitStartPageOf(folder);
  if (!state.layoutRounds.find((candidate) => candidate.number === round)?.variants.some((v) => v.id === id)) {
    throw new Error(`Variante ${id} aus Runde ${round} der Seite ${pageId} nicht gefunden`);
  }
  return serialized(folder, async () => {
    const files = pageFilesOf(pageId);
    const adoptedPath = join(folder, 'start', 'adopted.json');
    await finishReplaceFiles(folder);
    if (pageId !== START_PAGE_ID) return adoptFurtherVariant(folder, { pageId, round, id }, dry);
    const stands = existsSync(join(folder, files.page));
    if (stands && !(await isReplacedBy(folder, round, adoptedPath))) throw new Error('Die Startseite steht schon');
    const roundDir = join(folder, files.dir, `layouts-round-${round}`);
    const text = await readFile(join(roundDir, `${id}.json`), 'utf8');
    const newest = Math.max(round, ...state.layoutRounds.map((candidate) => candidate.number));
    const drawnHtml = await readText(join(roundDir, `${id}.html`));
    const css = await drawnCssOf(roundDir, id);
    layoutVariantOf(text, id, { html: drawnHtml ?? undefined, css });
    const { adoptedFreePageSourceOf, freeDesignFilesOf, freePageNamesOf } = await import('./design-component.mjs');
    const {
      html,
      source: variantSource,
      ids: newSets,
      files: setFiles,
    } = await refusingPick(async () =>
      pickedSetsOf(folder, {
        file: join(roundDir, `${id}.html`),
        html: drawnHtml,
        source: await readText(join(roundDir, freeDesignFilesOf(id).source)),
      }),
    );
    const removed = stands ? await ownBausteineOf(folder, pageId) : [];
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
    if (dry) return null;
    const entries = [
      ...setFiles,
      ...Object.entries(split.files)
        .map(([path, text]) => [join(folder, path), text])
        .reverse(),
      ...copies,
      [adoptedPath, `${JSON.stringify({ ...(await readJson(adoptedPath)), startseite: newest }, null, 2)}\n`],
    ];
    for (const [path] of entries) await mkdir(dirname(path), { recursive: true });
    await (stands ? replacePage(folder, pageId, entries, removed) : writeAllAtomic(entries));

    return { split, round: newest };
  });
}

const writeQueues = new Map();
const queueFor = (folder) => {
  if (!writeQueues.has(folder)) writeQueues.set(folder, queueOf());

  return writeQueues.get(folder);
};

/** Runs `task` after every earlier task of the same product folder: page and changes files never see two writers. */
export const serialized = (folder, task) => queueFor(folder).run(task);

const changing = (folder, change, task, also) =>
  serialized(folder, async () => {
    await finishReplaceFiles(folder);

    return keepingUndo(folder, change, task, also);
  });

/** Takes back the newest change of the page, which has to be `id`; the files stand as before it, without the round of a direct change, which would be taken over again. Resolves that `change`. */
export const undoChange = (folder, id) =>
  serialized(folder, async () => {
    await finishReplaceFiles(folder);
    const { change, next, remove } = await undoneFilesOf(folder, id);
    const { direct } = change;
    await replaceFiles(folder, {
      next: direct ? Object.fromEntries(Object.entries(next).filter(([path]) => !path.startsWith(`${direct}/`))) : next,
      remove: direct ? [...remove.filter((path) => !path.startsWith(`${direct}/`)), direct] : remove,
    });

    return change;
  });

/** Takes the direct round `round` of page `pageId` over; the page stays as it was and the round goes when Studio cannot. Resolves `{ picked }` as `adoptOption` does, or null when it is not in the page. */
export const adoptDirect = async (folder, { pageId, round, change, isOpen }) => {
  const { section, number, component = false } = round;
  const [alternative] = round.alternatives;
  try {
    if (isOpen || round.alternatives.length > 1 || alternative.unreadable) throw new Error('its checks are open');
    const { picked } = await adoptOption(folder, {
      change,
      step: 'startseite',
      round: number,
      id: alternative.id,
      section,
      component,
      pageId,
    });

    return { picked };
  } catch (error) {
    console.error(`Studio v3: the direct change ${section} ${number} is dropped: ${error.message}`);
    const owners = component ? [componentRoundsOf(section)] : [pageFilesOf(pageId), pageFilesOf(START_PAGE_ID)];
    const dir = owners
      .map((files) => `${files.dir}/${section}-round-${number}`)
      .find((one) => existsSync(join(folder, one)));
    if (dir) await serialized(folder, () => replaceFiles(folder, { next: {}, remove: [dir] }));

    return null;
  }
};

const briefPathOf = (folder) => join(folder, 'start', 'brief.json');

const writePrinciples = async (folder, change) => {
  const path = briefPathOf(folder);
  const brief = await readJson(path);
  if (!brief) throw new Error('start/brief.json fehlt: Grundsätze gibt es erst nach dem Briefing');
  await writeAtomic(path, `${JSON.stringify({ ...brief, principles: change(principlesOf(brief)) }, null, 2)}\n`);
};

/** Writes a principle the person confirmed into `start/brief.json` (`{ text, replaces }`, see `checkedProposalOf`); refuses an ill-formed item and an 8th. */
export const adoptPrinciple = (folder, proposal) =>
  serialized(folder, () => writePrinciples(folder, (list) => withPrincipleOf(list, proposal)));

/** Removes the principle `text` from `start/brief.json`. */
export const removePrinciple = (folder, text) =>
  serialized(folder, () =>
    writePrinciples(folder, (list) => {
      if (!list.includes(text)) throw new Error(`Den Grundsatz „${text}“ gibt es nicht`);

      return list.filter((item) => item !== text);
    }),
  );

/** Keeps component `id`, which the person named, from being removed as one that draws nothing until a round of it is taken. An id no component has is dropped. */
export const markComponentAsked = (folder, id) =>
  serialized(folder, async () => {
    const { bausteineIn } = await import('./bausteine.mjs');
    const isKnown = bausteineIn(folder, basename(folder)).some((one) => one.kind === 'component' && one.id === id);
    if (!isKnown) return;
    const path = join(folder, componentRoundsOf(id).changes);
    const stored = await readJson(path);
    if (askedOf(stored).includes(id)) return;
    await writeAtomic(path, `${JSON.stringify({ settledAt: settledAtOf(stored), asked: [id] }, null, 2)}\n`);
  });

/** Ends the open rounds of new sections that the person has moved on from: every one of the product but those among `drawn`, the rounds (`{ pageId, number, after }`) of the turn that just ended, and later ones. */
export const settleNewSections = (folder, drawn) =>
  serialized(folder, async () => {
    const key = settleKeyOf(NEW_SECTIONS, true);
    for (const id of pageIdsOf(await pageFolderNamesOf(folder))) {
      const files = pageFilesOf(id);
      const names = await readdir(join(folder, files.dir)).catch(() => []);
      const numbers = names.flatMap((name) => newSectionRoundDirOf(name)?.number ?? []);
      const current = drawn.filter(({ after, pageId }) => after && pageId === id).map(({ number }) => number);
      const last = Math.max(0, ...numbers.filter((number) => number < Math.min(...current)));
      const stored = await readJson(join(folder, files.changes));
      const settledAt = settledAtOf(stored);
      if (last <= (settledAt[key] ?? 0)) continue;
      await writeAtomic(
        join(folder, files.changes),
        `${JSON.stringify({ ...stored, settledAt: { ...settledAt, [key]: last } }, null, 2)}\n`,
      );
    }
  });

/** Resolves once every queued page write of `folder` has landed. */
export const writesSettled = (folder) => queueFor(folder).settled();

/** Moves a section of page `pageId` (the start page by default) one place up (`delta` -1) or down (1) in the html that holds its own sections; the frame stays. */
export const moveSection = (folder, section, delta, pageId = START_PAGE_ID, change = null) =>
  changing(folder, change, async () => {
    await ownSectionsOf(folder, pageId, section);
    const { movedPageOf } = await import('./split-edit.mjs');
    await writeAtomic(join(folder, ownFilesOf(pageId).html), movedPageOf(folder, { pageId, section, delta }));
  });

/** Removes an own section of page `pageId` (the start page by default): the tag leaves its html, and the element's folder goes when nothing else uses it; its leftover round files are ignored from then on. Resolves one sentence on what no longer works without it, or ''. */
export const dropSection = (folder, section, pageId = START_PAGE_ID, change = null) =>
  changing(folder, change, async () => {
    const sections = await ownSectionsOf(folder, pageId, section);
    const { droppedSectionOf } = await import('./split-drop.mjs');
    const { next: dropped, remove, broken } = droppedSectionOf(folder, { pageId, section, sections });
    const { next, unused } = await withoutUnusedOf(folder, { next: dropped, remove });
    await replaceFiles(folder, { next, remove: [...remove, ...unused] });

    return broken;
  });

async function writeAdopted(folder, state, { step, round, id }) {
  if (step === 'richtung') {
    const direction = state.rounds.find((candidate) => candidate.number === round)?.directions.find((d) => d.id === id);
    if (!direction) throw new Error(`Richtung ${id} aus Runde ${round} nicht gefunden`);
    await writeAtomic(join(folder, 'start', 'direction.json'), `${JSON.stringify({ round, ...direction }, null, 2)}\n`);
    return;
  }
  if (step === 'farben') {
    const palette = state.colorRounds
      .find((candidate) => candidate.number === round)
      ?.palettes.find((p) => p.id === id);
    if (!palette) throw new Error(`Palette ${id} aus Runde ${round} nicht gefunden`);
    const colors = colorsFolderOf(folder);
    await mkdir(colors, { recursive: true });
    if (state.base === 'sdk') {
      const { material } = palette.colors;
      const picked = { round, ...palette, colors: material ? { material } : {} };
      await writeAllAtomic([
        [join(folder, THEMES_FILE), themesTextOf(productThemesOf(state.adopted, palette.colors))],
        [join(folder, COLORS_JSON), `${JSON.stringify(picked, null, 2)}\n`],
      ]);
      await rm(join(folder, COLORS_CSS), { force: true });
      return;
    }
    await writeAllAtomic([
      [join(colors, 'colors.json'), `${JSON.stringify({ round, ...palette }, null, 2)}\n`],
      [join(colors, 'colors.css'), colorsCssOf(palette)],
    ]);
    return;
  }
  if (step === 'schrift') {
    const pairing = state.typographyRounds
      .find((candidate) => candidate.number === round)
      ?.pairings.find((p) => p.id === id);
    if (!pairing) throw new Error(`Schriftpaar ${id} aus Runde ${round} nicht gefunden`);
    const typography = typographyFolderOf(folder);
    const fonts = join(folder, 'assets', 'fonts');
    await mkdir(typography, { recursive: true });
    await mkdir(fonts, { recursive: true });
    for (const file of fontFilesOf(pairing)) {
      await writeAtomic(join(fonts, file), await readFile(new URL(file, FONTS_DIR)));
    }
    await writeAllAtomic([
      [join(typography, 'typography.json'), `${JSON.stringify({ round, ...pairing }, null, 2)}\n`],
      [join(typography, 'typography.css'), typographyCssOf(pairing)],
    ]);
    return;
  }
  if (step === 'abstaende') {
    const scale = state.spacingRounds.find((candidate) => candidate.number === round)?.scales.find((s) => s.id === id);
    if (!scale) throw new Error(`Abstandsskala ${id} aus Runde ${round} nicht gefunden`);
    const spacing = spacingFolderOf(folder);
    await mkdir(spacing, { recursive: true });
    await writeAllAtomic([
      [join(spacing, 'spacing.json'), `${JSON.stringify({ round, ...scale }, null, 2)}\n`],
      [join(spacing, 'spacing.css'), spacingCssOf(scale)],
    ]);
    return;
  }
  if (step === 'icons') {
    const iconRound = state.iconRounds.find((candidate) => candidate.number === round);
    const choice = iconRound?.sets.find((candidate) => candidate.id === id);
    if (!choice) throw new Error(`Iconset ${id} aus Runde ${round} nicht gefunden`);
    const icons = iconsFolderOf(folder);
    const assets = join(folder, 'assets', 'icons');
    await mkdir(icons, { recursive: true });
    await mkdir(assets, { recursive: true });
    if (choice.set === DRAWN_SET) {
      const svgs = Object.entries(state.iconSvgs?.[choice.svgKey] ?? {});
      if (!svgs.length) throw new Error(`Iconset ${id} aus Runde ${round} hat keine gültigen Icons`);
      for (const [name, svg] of svgs) await writeAtomic(join(assets, `${name}.svg`), svg);
    } else {
      for (const file of iconFilesOf(choice.set)) {
        await writeAtomic(join(assets, file.to), await readFile(new URL(file.from, ICONS_DIR)));
      }
    }
    const names = choice.set === DRAWN_SET ? Object.keys(state.iconSvgs[choice.svgKey]) : undefined;
    await writeAtomic(
      join(icons, 'icons.json'),
      `${JSON.stringify(adoptedIconsJsonOf(iconRound, choice, names), null, 2)}\n`,
    );
    return;
  }
  if (step === 'logo') {
    const logoRound = state.logoRounds.find((candidate) => candidate.number === round);
    const choice = logoRound?.logos.find((candidate) => candidate.id === id);
    const svg = state.logoSvgs[`${round}:${id}`];
    if (!choice || !svg) throw new Error(`Logo ${id} aus Runde ${round} nicht gefunden`);
    const logo = logoFolderOf(folder);
    const assets = join(folder, 'assets');
    await mkdir(logo, { recursive: true });
    await mkdir(assets, { recursive: true });
    const svgOf = (drawing) => state.logoSvgs[`${round}:${id}:${drawing}`];
    const drawings = LOGO_DRAWINGS.filter(svgOf);
    const json = `${JSON.stringify(adoptedLogoJsonOf(logoRound, choice, drawings), null, 2)}\n`;
    await serialized(folder, () =>
      replaceFiles(folder, {
        next: {
          [`assets/${logoAssetOf()}`]: `${svg}\n`,
          ...Object.fromEntries(drawings.map((drawing) => [`assets/${logoAssetOf(drawing)}`, `${svgOf(drawing)}\n`])),
          [relative(folder, join(logo, 'logo.json'))]: json,
        },
        remove: LOGO_DRAWINGS.filter((drawing) => !svgOf(drawing)).map((drawing) => `assets/${logoAssetOf(drawing)}`),
      }),
    );
    return;
  }
  throw new Error(`Schritt ${step} kennt kein Übernehmen`);
}
