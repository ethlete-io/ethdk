import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { writeAllAtomic, writeAtomic } from './atomic-write.mjs';
import { colorsCssOf } from './colors.mjs';
import { COMPONENTS_DIR, ELEMENTS_DIR, startPageFilesIn } from './composed-page.mjs';
import { relocatedSourceOf } from './free-adopt-imports.mjs';
import { FONTS_DIR } from './fonts.mjs';
import { adoptedIconsJsonOf, DRAWN_SET, iconFilesOf, ICONS_DIR } from './icons.mjs';
import { adoptedLogoJsonOf } from './logo.mjs';
import {
  isPageId,
  FREE_PAGES_REFUSAL,
  FREE_SECTION_REFUSAL,
  frameOf,
  freePageOf,
  layoutVariantOf,
  ownFilesOf,
  pageFilesOf,
  pageOf,
  pageOfLayoutVariantOf,
  pageWithAlternativeOf,
  pageWithMoveOf,
  pageWithoutSectionOf,
  askedOf,
  settledAtOf,
  settleKeyOf,
  pageWithNewSectionOf,
  START_PAGE_ID,
} from './page.mjs';
import { PARTS_FILE, partsWithAlternativeOf, partsWithReasonOf } from './parts.mjs';
import { adoptReplyRepeatsEventOf } from './quiet-turns.mjs';
import { spacingCssOf } from './spacing.mjs';
import { finishReplaceFiles, ownBausteineOf, replaceFiles, replacePage } from './start-page-replace.mjs';
import { fontFilesOf, typographyCssOf } from './typography.mjs';
import { queueOf } from './queue.mjs';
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
} from './product-state.mjs';

/** Adopts one option of a step and records the step's newest round in `start/adopted.json`: the canvas then shows only later rounds. A picked start page is split into its Bausteine: `picked` is that `{ split, round }` (see `namesTurnOf`, `writeNames`). A section alternative is adopted on page `request.pageId` (the start page by default). Resolves whether the agent's reply would only repeat the event line. */
export async function adoptOption(folder, request) {
  const state = await startStateOf(folder, { pageId: request.pageId ?? START_PAGE_ID });
  if (request.partId) {
    await adoptPartAlternative(folder, state, request);

    return { replyRepeatsEvent: adoptReplyRepeatsEventOf({ partId: request.partId }) };
  }
  if (request.step === 'startseite' && !request.section) {
    const picked = await adoptLayoutVariant(folder, state, request);

    return { replyRepeatsEvent: false, ...(picked ? { picked } : {}) };
  }
  if (request.step === 'startseite') return adoptSectionAlternative(folder, state, request);
  await writeAdopted(folder, state, request);
  const newest = Math.max(0, ...(state[ROUNDS_KEY_OF_STEP[request.step]] ?? []).map((round) => round.number));
  const path = join(folder, 'start', 'adopted.json');
  await writeAtomic(path, `${JSON.stringify({ ...(await readJson(path)), [request.step]: newest }, null, 2)}\n`);

  return { replyRepeatsEvent: false };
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

const FURTHER_PAGE_REFUSAL = 'Auf dieser Seite lassen sich Abschnitte noch nicht einzeln ändern oder einfügen.';
const FRAME_SECTION_REFUSAL =
  'Dieser Abschnitt gehört zum Rahmen aller Seiten: verschieben und weglassen geht nur auf der Startseite.';

const refuseOnFreeStartPage = async (folder, pageId) => {
  const { free, split } = (await readPageOf(folder, START_PAGE_ID).catch(() => null)) ?? {};
  if (free) throw new Error(split && pageId !== START_PAGE_ID ? FURTHER_PAGE_REFUSAL : FREE_SECTION_REFUSAL);
};

/** The own sections of page `pageId` of a split product; null for any other page. Throws when `section` stands in the frame a further page takes from the start page. */
const ownSectionsOf = async (folder, pageId, section) => {
  checkedPageIdOf(pageId);
  const start = await readPageOf(folder, START_PAGE_ID).catch(() => null);
  if (!start?.split) return null;
  if (pageId === START_PAGE_ID) return start.sections;
  const html = await readText(join(folder, ownFilesOf(pageId).html));
  if (html === null) return null;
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

/** The write that takes the frame section `section` off the `asked` list of `pageId`, the other page that holds it; none while a round of that page still needs it. */
const withoutAskedOf = async (folder, pageId, section) => {
  const path = join(folder, pageFilesOf(pageId).changes);
  const stored = await readJson(path);
  const asked = askedOf(stored);
  const rounds = sectionRoundsOn(await startStateOf(folder, { pageId }), pageId);
  const isOpen = rounds.some((round) => round.section === section && (pageId === START_PAGE_ID || round.after));
  if (isOpen || !asked.includes(section)) return [];
  const left = asked.filter((id) => id !== section);

  return [[path, `${JSON.stringify({ ...stored, asked: left.length ? left : undefined }, null, 2)}\n`]];
};

async function adoptSectionAlternative(
  folder,
  state,
  { section, round, id, shown: seen, after = false, pageId = START_PAGE_ID },
) {
  checkedPageIdOf(pageId);
  const { free, split } = (await readPageOf(folder, START_PAGE_ID).catch(() => null)) ?? {};
  const isAtFrame =
    split && pageId !== START_PAGE_ID && (await import('./further-page.mjs')).frameIdsOf(free.html).includes(section);
  const ownerId = isAtFrame && !after ? START_PAGE_ID : pageId;
  const files = pageFilesOf(ownerId);
  if (free && !(split && existsSync(join(folder, ownFilesOf(ownerId).html))))
    await refuseOnFreeStartPage(folder, pageId);
  const isRound = (candidate) =>
    candidate.section === section && candidate.number === round && Boolean(candidate.after) === after;
  const shown = sectionRoundsOn(state, pageId).find(isRound);
  if (!shown?.alternatives.some((candidate) => candidate.id === id)) {
    throw new Error(`Alternative ${id} aus Runde ${round} von ${section} nicht gefunden`);
  }

  return serialized(folder, async () => {
    const fresh = await startStateOf(folder, { pageId });
    const freshRounds = sectionRoundsOn(fresh, pageId);
    const shownRound = freshRounds.find(isRound);
    const alternative = shownRound?.alternatives.find((candidate) => candidate.id === id);
    if (!alternative) throw new Error(`Alternative ${id} aus Runde ${round} von ${section} nicht gefunden`);
    if (seen && JSON.stringify(withoutInWorkMark(seen)) !== JSON.stringify(alternative)) {
      throw new Error(`Alternative ${id} von ${section} hat sich seit der Anzeige geändert, bitte neu ansehen`);
    }
    const pagePath = join(folder, files.page);
    const changesPath = join(folder, files.changes);
    const ownerRounds =
      ownerId === pageId ? freshRounds : sectionRoundsOn(await startStateOf(folder, { pageId: ownerId }), ownerId);
    const newest = Math.max(
      round,
      ...ownerRounds
        .filter((candidate) => candidate.section === section && Boolean(candidate.after) === after)
        .map((candidate) => candidate.number),
    );
    const settleKey = settleKeyOf(section, after);
    const storedChanges = await readJson(changesPath);
    const settledAt = settledAtOf(storedChanges);
    const otherOpen = ownerRounds.some(
      (candidate) =>
        candidate.section === section &&
        Boolean(candidate.after) !== after &&
        candidate.number > (settledAt[settleKeyOf(section, !after)] ?? 0),
    );
    const asked = askedOf(storedChanges).filter((askedId) => otherOpen || askedId !== section);
    const otherPage = isAtFrame ? await withoutAskedOf(folder, after ? START_PAGE_ID : pageId, section) : [];
    const pageEditOf = async () => {
      const pageText = await readFile(pagePath, 'utf8');
      if (split) {
        const { pickedSectionOf } = await import('./split-edit.mjs');
        const roundDir = `${files.dir}/${after ? 'new-after-' : ''}${section}-round-${round}`;

        return pickedSectionOf(folder, { pageId: ownerId, section, roundDir, alternative, after });
      }
      const next = after ? pageWithNewSectionOf : pageWithAlternativeOf;

      return { entries: [[pagePath, next(pageText, section, alternative, files.page)]], settled: {} };
    };
    const { entries, settled } = await pageEditOf();
    const older = Object.fromEntries(Object.entries(settled).filter(([key, number]) => number > (settledAt[key] ?? 0)));
    for (const [path] of entries) await mkdir(dirname(path), { recursive: true });
    await writeAllAtomic([
      ...entries,
      ...otherPage,
      [
        changesPath,
        `${JSON.stringify({ settledAt: { ...settledAt, ...older, [settleKey]: Math.max(newest, settledAt[settleKey] ?? 0) }, ...(asked.length ? { asked } : {}) }, null, 2)}\n`,
      ],
    ]);

    return { replyRepeatsEvent: adoptReplyRepeatsEventOf({ section }) };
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
const checkWhole = (html, files, pageHtml) => {
  const { sections } = freePageOf({ html });
  const elements = Object.keys(files).filter((path) => path.startsWith(`${ELEMENTS_DIR}/`) && path.endsWith('.json'));
  if (elements.length >= sections.length) return;
  const left = pageHtml
    .split('<')
    .filter((tag) => !tag.includes('studio-element-'))
    .flatMap((tag) => /\sdata-section="([^"]+)"/u.exec(tag)?.[1] ?? []);
  throw new Error(
    `Diese Bereiche lassen sich nicht herauslösen: ${left.join(', ')}. Ihr Markup liest Werte, die es in der Klasse der Seite nicht gibt, oder hängt an Markup außerhalb des Bereichs.`,
  );
};

const splitOfPick = async (folder, page, removed) => {
  const { splitOf } = await import('./split-start-page.mjs');
  const { partKindsOf } = await import('./studio-part-markup.mjs');
  const split = splitOf(page, { kindOf: partKindsOf(folder), taken: await takenIdsOf(folder, removed) });
  checkWhole(page.html, split.files, split.files[pageFilesOf(START_PAGE_ID).html]);

  return split;
};

const furtherSplitOf = async (folder, pageId, content, removed) => {
  const { contentSplitOf } = await import('./split-content.mjs');
  const { partKindsOf } = await import('./studio-part-markup.mjs');
  const files = await contentSplitOf(folder, pageId, content, {
    kindOf: partKindsOf(folder),
    taken: await takenIdsOf(folder, removed),
    removed,
  });
  checkWhole(content.html, files, files[ownFilesOf(pageId).html]);

  return files;
};

/** Writes the picked variant of a round for a further page of a split product: its content alone, split; the frame stays with the start page. */
const adoptFurtherVariant = async (folder, { pageId, round, id }, dry) => {
  const { layoutRounds } = await startStateOf(folder, { pageId });
  const variant = layoutRounds.find(({ number }) => number === round)?.variants.find((one) => one.id === id);
  if (!variant) throw new Error(`Variante ${id} aus Runde ${round} der Seite ${pageId} nicht gefunden`);
  const files = pageFilesOf(pageId);
  const toDir = join(folder, files.dir);
  const roundDir = join(toDir, `layouts-round-${round}`);
  const [json, html, css, drawnSource] = await Promise.all(
    ['json', 'html', 'css', 'component.ts'].map((ending) => readText(join(roundDir, `${id}.${ending}`))),
  );
  const { source, copies } =
    drawnSource === null
      ? { source: null, copies: [] }
      : await refusingPick(() => relocatedSourceOf({ source: drawnSource, fromDir: roundDir, toDir, roundDir }));
  const stands = existsSync(join(folder, files.page));
  const removed = stands ? await ownBausteineOf(folder, pageId, html) : [];
  const split = await refusingPick(() => furtherSplitOf(folder, pageId, { html, css: css ?? '', source }, removed));
  if (dry) return null;
  const page = {
    free: true,
    split: true,
    name: JSON.parse(json).page.name.trim(),
    round: Math.max(...layoutRounds.map(({ number }) => number)),
    replaced: true,
  };
  const entries = [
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

  return null;
};

/** The reason a pick of variant `id` would be refused now, or null; writes no page. */
export const pickErrorOf = async (folder, { round, id, pageId = START_PAGE_ID }) => {
  try {
    await adoptLayoutVariant(folder, await startStateOf(folder, { pageId }), { round, id, pageId }, { dry: true });

    return null;
  } catch (error) {
    return error.message;
  }
};

async function adoptLayoutVariant(folder, state, { round, id, pageId = START_PAGE_ID }, { dry = false } = {}) {
  if (!state.layoutRounds.find((candidate) => candidate.number === round)?.variants.some((v) => v.id === id)) {
    throw new Error(`Variante ${id} aus Runde ${round} der Seite ${pageId} nicht gefunden`);
  }
  return serialized(folder, async () => {
    const files = pageFilesOf(pageId);
    const adoptedPath = join(folder, 'start', 'adopted.json');
    await finishReplaceFiles(folder);
    if (pageId !== START_PAGE_ID && (await readPageOf(folder, START_PAGE_ID))?.split)
      return adoptFurtherVariant(folder, { pageId, round, id }, dry);
    const stands = existsSync(join(folder, files.page));
    if (stands && !(pageId === START_PAGE_ID && (await isReplacedBy(folder, round, adoptedPath)))) {
      throw new Error(pageId === START_PAGE_ID ? 'Die Startseite steht schon' : `Die Seite ${pageId} steht schon`);
    }
    const roundDir = join(folder, files.dir, `layouts-round-${round}`);
    const text = await readFile(join(roundDir, `${id}.json`), 'utf8');
    const newest = Math.max(round, ...state.layoutRounds.map((candidate) => candidate.number));
    if (pageId === START_PAGE_ID) {
      const html = await readText(join(roundDir, `${id}.html`));
      const css = (await readText(join(roundDir, `${id}.css`))) ?? '';
      layoutVariantOf(text, id, { html: html ?? undefined, css });
      const { adoptedFreePageSourceOf, freeDesignFilesOf, freePageNamesOf } = await import('./design-component.mjs');
      const variantSource = await readText(join(roundDir, freeDesignFilesOf(id).source));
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

        return { split: await splitOfPick(folder, { html, css, source: pageSource }, removed), copies };
      });
      if (dry) return null;
      const entries = [
        ...Object.entries(split.files)
          .map(([path, text]) => [join(folder, path), text])
          .reverse(),
        ...copies,
        [adoptedPath, `${JSON.stringify({ ...(await readJson(adoptedPath)), startseite: newest }, null, 2)}\n`],
      ];
      for (const [path] of entries) await mkdir(dirname(path), { recursive: true });
      await (stands ? replacePage(folder, pageId, entries, removed) : writeAllAtomic(entries));

      return { split, round: newest };
    }
    const startPage = await readPageOf(folder, START_PAGE_ID);
    if (startPage?.free) throw new Error(FREE_PAGES_REFUSAL);
    layoutVariantOf(text, id, { frame: frameOf(startPage) });
    await writeAtomic(join(folder, files.page), pageOfLayoutVariantOf(text));

    return null;
  });
}

async function adoptPartAlternative(folder, state, { partId, round, id }) {
  const shown = state.partRounds.find((candidate) => candidate.partId === partId && candidate.number === round);
  if (!shown?.alternatives.some((candidate) => candidate.id === id)) {
    throw new Error(`Alternative ${id} aus Runde ${round} von ${partId} nicht gefunden`);
  }
  await serialized(folder, async () => {
    const fresh = await startStateOf(folder);
    const alternative = fresh.partRounds
      .find((candidate) => candidate.partId === partId && candidate.number === round)
      ?.alternatives.find((candidate) => candidate.id === id);
    if (!alternative) throw new Error(`Alternative ${id} aus Runde ${round} von ${partId} nicht gefunden`);
    await writeAtomic(
      join(folder, PARTS_FILE),
      partsWithAlternativeOf(await readText(join(folder, PARTS_FILE)), {
        partId,
        alternative,
        newest: Math.max(
          round,
          ...fresh.partRounds.filter((candidate) => candidate.partId === partId).map((candidate) => candidate.number),
        ),
        page: fresh.page,
      }),
    );
  });
}

/** Stores the reason for overriding the inherited part `partId` on its record in `parts.json`. */
export async function setPartReason(folder, { partId, reason }) {
  const { page } = await startStateOf(folder);
  await serialized(folder, async () => {
    await writeAtomic(
      join(folder, PARTS_FILE),
      partsWithReasonOf(await readText(join(folder, PARTS_FILE)), { partId, reason, page }),
    );
  });
}

const writeQueues = new Map();
const queueFor = (folder) => {
  if (!writeQueues.has(folder)) writeQueues.set(folder, queueOf());

  return writeQueues.get(folder);
};

/** Runs `task` after every earlier task of the same product folder: page and changes files never see two writers. */
export const serialized = (folder, task) => queueFor(folder).run(task);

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

/** Adds the section ids `ids` of page `pageId` to the `asked` list of its `changes.json`; an id of the start page's frame named from a further page goes to the start page's list too, for the section itself; the page's own list lets a new section after it stand there. Any id the page does not hold is dropped. */
export const markAsked = (folder, pageId, ids) =>
  serialized(folder, async () => {
    const markOn = async (id, wanted, known) => {
      const path = join(folder, pageFilesOf(id).changes);
      const stored = await readJson(path);
      const asked = askedOf(stored);
      const added = [...new Set(wanted)].filter((section) => known.has(section) && !asked.includes(section));
      if (!added.length) return;
      await writeAllAtomic([
        [
          path,
          `${JSON.stringify({ ...stored, settledAt: settledAtOf(stored), asked: [...asked, ...added] }, null, 2)}\n`,
        ],
      ]);
    };
    const own = await readPageOf(folder, pageId).catch(() => null);
    if (own === null) return;
    const start = pageId === START_PAGE_ID ? null : await readPageOf(folder, START_PAGE_ID).catch(() => null);
    const splitFrame = start?.split
      ? new Set((await import('./further-page.mjs')).frameIdsOf(start.free.html))
      : new Set();
    await markOn(pageId, ids, new Set(own.sections.map((section) => section.id)));
    if (splitFrame.size) await markOn(START_PAGE_ID, ids, splitFrame);
    const frame = frameOf(start);
    if (frame) await markOn(START_PAGE_ID, ids, new Set(frame.sections.map((section) => section.id)));
  });

/** Resolves once every queued page write of `folder` has landed. */
export const writesSettled = (folder) => queueFor(folder).settled();

const ownerPageOfSection = async (folder, section, pageId) => {
  checkedPageIdOf(pageId);
  await refuseOnFreeStartPage(folder, pageId);
  if (pageId === START_PAGE_ID) return pageId;
  const textOf = (id) => readFile(join(folder, pageFilesOf(id).page), 'utf8').catch(() => null);
  const text = await textOf(pageId);
  if (text !== null && pageOf(text, { id: pageId }).sections.some((candidate) => candidate.id === section)) {
    return pageId;
  }
  const startText = await textOf(START_PAGE_ID);
  const frame = frameOf(startText === null ? null : pageOf(startText, { id: START_PAGE_ID }));

  return frame?.sections.some((candidate) => candidate.id === section) ? START_PAGE_ID : pageId;
};

/** Moves a section of page `pageId` (the start page by default) one place up (`delta` -1) or down (1) in its `page.json`, on a split page in the html that holds its own sections, where the frame stays; elsewhere a section the further page does not hold is one of the start page's frame and moves there. */
export const moveSection = (folder, section, delta, pageId = START_PAGE_ID) =>
  serialized(folder, async () => {
    if (await ownSectionsOf(folder, pageId, section)) {
      const { movedPageOf } = await import('./split-edit.mjs');
      await writeAtomic(join(folder, ownFilesOf(pageId).html), movedPageOf(folder, { pageId, section, delta }));
      return;
    }
    const file = pageFilesOf(await ownerPageOfSection(folder, section, pageId)).page;
    const path = join(folder, file);
    await writeAtomic(path, pageWithMoveOf(await readFile(path, 'utf8'), section, delta, file));
  });

/** Removes a section from the `page.json` of page `pageId` (the start page by default), or from the start page's when it is one of its frame; its leftover round files are ignored from then on. On a split page only its own sections go: the tag leaves their html, and the element's folder goes when nothing else uses it. Resolves one sentence on what no longer works without it, or ''. */
export const dropSection = (folder, section, pageId = START_PAGE_ID) =>
  serialized(folder, async () => {
    const sections = await ownSectionsOf(folder, pageId, section);
    if (sections) {
      const { droppedSectionOf } = await import('./split-drop.mjs');
      const { next, remove, broken } = droppedSectionOf(folder, { pageId, section, sections });
      await replaceFiles(folder, { next, remove });

      return broken;
    }
    const file = pageFilesOf(await ownerPageOfSection(folder, section, pageId)).page;
    const path = join(folder, file);
    await writeAtomic(path, pageWithoutSectionOf(await readFile(path, 'utf8'), section, file));

    return '';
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
    await writeAllAtomic([
      [join(assets, 'logo.svg'), `${svg}\n`],
      [join(logo, 'logo.json'), `${JSON.stringify(adoptedLogoJsonOf(logoRound, choice), null, 2)}\n`],
    ]);
    return;
  }
  throw new Error(`Schritt ${step} kennt kein Übernehmen`);
}
