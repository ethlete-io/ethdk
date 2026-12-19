import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync, watch } from 'node:fs';
import { appendFile, copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  agentLaunchOf,
  agentSettingsViewOf,
  cliMissingOf,
  notLoggedInOf,
  readAgentSettingsSync,
  writeAgentSettings,
} from './agent-settings.mjs';
import {
  chatLogPathOf,
  readChatLog,
  settledQuestionsPathOf,
  withAgentText,
  withAnswers,
  withEventText,
  withoutOpenQuestions,
  withQuestions,
  withUserText,
  writeChatLog,
} from './chat-log.mjs';
import { addComment, deleteDraft, messageWithCommentsOf, readComments, sendDrafts, updateDraft } from './comments.mjs';
import { codexAgentOf } from './codex-json.mjs';
import { adoptedPaletteOf, colorRoundNumberOf, colorsCssOf, paletteRoundOf } from './colors.mjs';
import { adoptedDirectionOf, directionRoundOf, roundNumberOf } from './directions.mjs';
import { dataRowsOf, dataSetsOf, readDataSets, writeDataRows } from './data-sets.mjs';
import { FONTS_DIR } from './fonts.mjs';
import { IMAGES_FILE, imageRecordOf, imagesOf, imageUrlsOf, swapImage } from './images.mjs';
import { dialogStartOf } from './project-dialog.mjs';
import { readViewState, writeViewState } from './view-state.mjs';
import {
  adoptedIconsJsonOf,
  adoptedIconsOf,
  iconFileOf,
  iconFilesOf,
  iconRoundOf,
  ICON_NAMES,
  ICONS_DIR,
  iconsRoundNumberOf,
  SITE_ICONS,
} from './icons.mjs';
import { adoptedLogoJsonOf, adoptedLogoOf, logoFileOf, logoRoundNumberOf, logoRoundOf, logoSvgOf } from './logo.mjs';
import {
  isPageId,
  frameOf,
  furtherPageFileOf,
  layoutRoundNumberOf,
  layoutRoundOf,
  nextShownPageIdOf,
  PAGE_DIR,
  pageFilesOf,
  pageIconsOf,
  pageIdOfFile,
  pageIdsOf,
  pageOf,
  pageInFrameOf,
  pageOfLayoutVariantOf,
  partRefsOf,
  pageWithAlternativeOf,
  pageWithMoveOf,
  pageWithoutSectionOf,
  askedOf,
  settledAtOf,
  settleKeyOf,
  sectionRoundFileOf,
  newSectionRoundFileOf,
  pageWithNewSectionOf,
  sectionRoundOf,
  START_PAGE_ID,
  missingPagesOf,
} from './page.mjs';
import {
  PARTS_FILE,
  partRecordsOf,
  partRoundFileOf,
  partRoundNumberOf,
  partRoundOf,
  partRoundsFolderOf,
  partsWithAlternativeOf,
  partsWithReasonOf,
  storedPartsOf,
} from './parts.mjs';
import { laterStepOf, questionSetOf } from './questions.mjs';
import {
  claimedByOthersOf,
  boundProductOf,
  reservedByOthersOf,
  reservedWriteOf,
  writtenProductOf,
} from './product-claim.mjs';
import { knownEtVarsOf, markupToShowOf } from './markup-rules.mjs';
import { baseOf, storeBaseReporting } from './sdk-base.mjs';
import { forceBoardStates, releaseBoardStates, releaseBoardStatesOnNavigation } from './pseudo-states.mjs';
import {
  adoptReplyRepeatsEventOf,
  quietTurnsOf,
  refusalTrackerOf,
  repairReplyOf,
  treeChanged,
  treeStateOf,
  sessionReuseOf,
} from './quiet-turns.mjs';
import {
  findingTrackerOf,
  fixSendOf,
  minDeltaEOf,
  SDK_PROMPT,
  sdkCheckOf,
  shownColorRoundsOf,
  shownLineOf,
  vanishedColorRoundLinesOf,
} from './sdk-rules.mjs';
import { adoptedScaleOf, scaleRoundOf, spacingCssOf, spacingRoundNumberOf } from './spacing.mjs';
import { chatParserOf, lineSplitterOf } from './stream-json.mjs';
import { agentStatusOf, thinkingStatusOf } from './agent-status.mjs';
import {
  chatSummaryOf,
  freshStepTurnOf,
  hadSessionInStepOf,
  resumeKeyOf,
  sessionStepFor,
  sessionStepOf,
  storedSessionIdsOf,
  storeSessionIds,
  withShownContextOf,
  withSummaryOf,
} from './agent-session.mjs';
import {
  adoptedPairingOf,
  fontFilesOf,
  pairingRoundOf,
  typographyCssOf,
  typographyRoundNumberOf,
} from './typography.mjs';

const PROMPT_PATH = fileURLToPath(new URL('./agent-prompt.md', import.meta.url));
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const COVERED_TEXT_WAIT_MS = 5000;
const KICKOFF = 'Ich möchte ein neues Produkt anlegen.';

const readJson = (path) =>
  readFile(path, 'utf8').then(
    (text) => JSON.parse(text),
    () => null,
  );

const designRootOf = (project) => join(project, '.ethlete', 'design');

const readText = (path) => readFile(path, 'utf8').catch(() => null);
const readTextIfPresent = (path) =>
  readFile(path, 'utf8').catch((error) => {
    if (error?.code === 'ENOENT') return null;
    throw error;
  });

const colorsFolderOf = (folder) => join(folder, 'foundations', 'colors');
const typographyFolderOf = (folder) => join(folder, 'foundations', 'typography');
const spacingFolderOf = (folder) => join(folder, 'foundations', 'spacing');
const iconsFolderOf = (folder) => join(folder, 'foundations', 'icons');
const logoFolderOf = (folder) => join(folder, 'foundations', 'logo');
const LOGO_HEADING = { weight: 700 };

async function iconSvgsOf(iconRounds, icons, pages) {
  const pageIcons = pages.flatMap((page) => pageIconsOf(page)).filter((name) => ICON_NAMES.includes(name));
  const uses = [
    ...iconRounds.flatMap((round) => round.sets.map((choice) => [choice.set, round.cardIcons])),
    ...(icons ? [[icons.set, [...icons.cardIcons, ...pageIcons]]] : []),
  ];
  const svgs = {};
  for (const [set, cardIcons] of uses) {
    svgs[set] ??= {};
    for (const name of [...SITE_ICONS, ...cardIcons]) {
      svgs[set][name] ??= await readFile(new URL(iconFileOf(set, name), ICONS_DIR), 'utf8');
    }
  }

  return svgs;
}

export async function productsOf(project) {
  const root = designRootOf(project);
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  const products = [];
  for (const entry of entries.filter((candidate) => candidate.isDirectory())) {
    const folder = join(root, entry.name);
    const product = await readJson(join(folder, 'product.json'));
    if (typeof product?.name !== 'string') continue;
    products.push({ id: entry.name, name: product.name.trim() || 'Neues Produkt', step: await stepOf(folder) });
  }

  return products.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** The guide step a product folder is at, from its question round and adopted foundations. */
export async function stepOf(folder) {
  const questions = await readJson(join(folder, 'start', 'questions.json'));
  return laterStepOf(
    questions?.step ?? (existsSync(join(folder, 'start')) ? 'start' : null),
    existsSync(join(iconsFolderOf(folder), 'icons.json'))
      ? 'startseite'
      : existsSync(join(spacingFolderOf(folder), 'spacing.json'))
        ? 'icons'
        : existsSync(join(typographyFolderOf(folder), 'typography.json'))
          ? 'abstaende'
          : existsSync(join(colorsFolderOf(folder), 'colors.json'))
            ? 'schrift'
            : existsSync(join(logoFolderOf(folder), 'logo.json'))
              ? 'farben'
              : existsSync(join(folder, 'start', 'direction.json'))
                ? 'logo'
                : null,
  );
}

const ROUNDS_KEY_OF_STEP = {
  richtung: 'rounds',
  farben: 'colorRounds',
  schrift: 'typographyRounds',
  abstaende: 'spacingRounds',
  icons: 'iconRounds',
  logo: 'logoRounds',
  startseite: 'layoutRounds',
};

const adoptedUpToOf = (data) =>
  Object.fromEntries(
    Object.entries(data && typeof data === 'object' ? data : {}).filter(
      ([step, number]) => step in ROUNDS_KEY_OF_STEP && Number.isInteger(number),
    ),
  );

/** The newest round number of a pin's target, settled rounds included, so a pin sent after an adopt is not answered by that adopted round. */
export const newestRoundIn = (state, of, target) =>
  Math.max(
    0,
    ...(target.kind === 'part'
      ? state.partRounds.filter((round) => round.partId === target.id).map((round) => round.number)
      : target.kind === 'section'
        ? state.sectionRounds
            .filter((round) => round.section === target.id && !round.after)
            .map((round) => round.number)
        : target.kind === 'new'
          ? state.sectionRounds
              .filter((round) => round.section === target.id && round.after)
              .map((round) => round.number)
          : (state[ROUNDS_KEY_OF_STEP[of]] ?? []).map((round) => round.number)),
    ...state.settled
      .filter((round) => round.kind === target.kind && round.targetId === target.id)
      .map((round) => round.number),
  );

const lastValidPages = new Map();

/** The page to show for a page folder (the product folder for the start page): the parsed page, else the last valid one Studio saw there (null when none). */
export const shownPageOf = (folder, page) => {
  if (page) lastValidPages.set(folder, page);

  return page ?? lastValidPages.get(folder) ?? null;
};

const REFUSED_FILE_NAMES = [
  [/colors\.json$/u, 'die Farben'],
  [/typography\.json$/u, 'die Schriften'],
  [/spacing\.json$/u, 'die Abstände'],
  [/icons\.json$/u, 'die Icons'],
  [/logo/u, 'das Logo'],
  [/parts\.json$|parts\//u, 'die Teile'],
  [/^comments\//u, 'ein Kommentar'],
  [/^pages\/start\/layouts-round-/u, 'die Entwürfe der Startseite'],
  [/^pages\/[^/]+\/layouts-round-/u, 'die Entwürfe der Seite'],
  [/^start\/questions\.json$/u, 'die Fragen des Agenten'],
];

const pageWordOf = (pageId, pageName) =>
  pageId === START_PAGE_ID ? 'Startseite' : pageName?.trim() || `Seite „${pageId}“`;

const refusedFileOf = (error) => {
  const match = /^(.+?) ist ungültig: (.+)$/s.exec(error);
  const file = match?.[1] ?? error;

  return {
    file,
    pageId: pageIdOfFile(file),
    section: /Abschnitt (\d+)(?: \("([^"]*)"\))?/u.exec(match?.[2] ?? ''),
  };
};

const refusedSubjectOf = (file, pageId, pageName) =>
  pageId ? `die ${pageWordOf(pageId, pageName)}` : REFUSED_FILE_NAMES.find(([pattern]) => pattern.test(file))?.[1];

const refusalReasonOf = (error) => {
  const { 2: reason = error } = /^(.+?) ist ungültig: (.+)$/s.exec(error) ?? [];
  const plain = reason
    .replace(/^Abschnitt \d+(?: \("[^"]*"\))?: /u, '')
    .replace(/\s+/gu, ' ')
    .trim();
  const short = plain.length > 220 ? `${plain.slice(0, 219).trimEnd()}…` : plain;

  return /[.!?…]$/u.test(short) ? short : `${short}.`;
};

/** The German chat line for an agent file Studio refused: one sentence naming what was refused and why. `sectionNames` maps a section id to its name, `pageName` names a page other than the start page. */
export const refusedLineOf = (error, sectionNames = {}, pageName = null) => {
  const { file, pageId, section } = refusedFileOf(error);
  const reason = refusalReasonOf(error);
  if (pageId && section) {
    const name = sectionNames[section[2] ?? ''] ?? sectionNames[`#${section[1]}`];

    return `${name ? `Der Abschnitt „${name}“` : `Der ${section[1]}. Abschnitt`} der ${pageWordOf(pageId, pageName)} wurde nicht übernommen: ${reason}`;
  }
  const subject = refusedSubjectOf(file, pageId, pageName) ?? 'eine Datei des Agenten';

  return `Studio hat ${subject} nicht übernommen: ${reason}`;
};

/** The German chat line for a refused agent file the agent did not fix after several asks: the page or file stays as it was. */
export const gaveUpLineOf = (error, sectionNames = {}, pageName = null) => {
  const { file, pageId, section } = refusedFileOf(error);
  if (pageId && section) {
    const name = sectionNames[section[2] ?? ''] ?? sectionNames[`#${section[1]}`];

    return `${name ? `Der Abschnitt „${name}“` : `Der ${section[1]}. Abschnitt`} der ${pageWordOf(pageId, pageName)} hat auch nach mehreren Versuchen nicht geklappt. Die Seite bleibt, wie sie war. Schreib im Chat, was der Agent ändern soll.`;
  }
  const subject = refusedSubjectOf(file, pageId, pageName) ?? 'eine Datei des Agenten';

  return `Studio hat ${subject} auch nach mehreren Versuchen nicht übernommen. Es bleibt, wie es war. Schreib im Chat, was der Agent ändern soll.`;
};

const refusalNamesOf = async (folder, error) => {
  const { file, pageId } = refusedFileOf(error);
  if (!pageId) return { sectionNames: {}, pageName: null };
  const raw = await readJson(join(folder, file));
  const sectionNames = {};
  for (const [index, section] of (Array.isArray(raw?.sections) ? raw.sections : []).entries()) {
    if (typeof section?.name !== 'string' || !section.name.trim()) continue;
    sectionNames[`#${index + 1}`] = section.name.trim();
    if (typeof section.id === 'string') sectionNames[section.id] = section.name.trim();
  }

  return { sectionNames, pageName: typeof raw?.name === 'string' ? raw.name : null };
};

const pageFolderNamesOf = async (folder) =>
  (await readdir(join(folder, 'pages'), { withFileTypes: true }).catch(() => []))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

/** The state Studio shows for a product folder. Every page under `pages/` is read and checked; `pageId` asks for the page to show, and with `knownPageIds` (the page ids listed before) a page that newly appeared is shown instead. */
export async function startStateOf(folder, { pageId: requestedPageId = null, knownPageIds = null } = {}) {
  const start = join(folder, 'start');
  const files = await readdir(start).catch(() => []);
  const rounds = [];
  const colorRounds = [];
  const typographyRounds = [];
  const spacingRounds = [];
  const iconRounds = [];
  const logoRounds = [];
  const errors = [];
  const parsed = async (path, label, parse) => {
    const text = await readText(path);
    if (text === null) return null;
    try {
      return parse(text);
    } catch (error) {
      errors.push(`${label} ist ungültig: ${error.message}`);
      return null;
    }
  };
  for (const file of files) {
    const number = roundNumberOf(file);
    const colorNumber = colorRoundNumberOf(file);
    const typographyNumber = typographyRoundNumberOf(file);
    const spacingNumber = spacingRoundNumberOf(file);
    const iconsNumber = iconsRoundNumberOf(file);
    const logoNumber = logoRoundNumberOf(file);
    if (number !== null) {
      const round = await parsed(join(start, file), `start/${file}`, (text) => directionRoundOf(text, number));
      if (round) rounds.push(round);
    } else if (colorNumber !== null) {
      const round = await parsed(join(start, file), `start/${file}`, (text) => paletteRoundOf(text, colorNumber));
      if (round) colorRounds.push(round);
    } else if (typographyNumber !== null) {
      const round = await parsed(join(start, file), `start/${file}`, (text) => pairingRoundOf(text, typographyNumber));
      if (round) typographyRounds.push(round);
    } else if (spacingNumber !== null) {
      const round = await parsed(join(start, file), `start/${file}`, (text) => scaleRoundOf(text, spacingNumber));
      if (round) spacingRounds.push(round);
    } else if (iconsNumber !== null) {
      const round = await parsed(join(start, file), `start/${file}`, (text) => iconRoundOf(text, iconsNumber));
      if (round) iconRounds.push(round);
    } else if (logoNumber !== null) {
      const round = await parsed(join(start, file), `start/${file}`, (text) => logoRoundOf(text, logoNumber));
      if (round) logoRounds.push(round);
    }
  }
  const adopted = await parsed(join(start, 'direction.json'), 'start/direction.json', adoptedDirectionOf);
  const colors = await parsed(
    join(colorsFolderOf(folder), 'colors.json'),
    'foundations/colors/colors.json',
    adoptedPaletteOf,
  );
  const typography = await parsed(
    join(typographyFolderOf(folder), 'typography.json'),
    'foundations/typography/typography.json',
    adoptedPairingOf,
  );
  const spacing = await parsed(
    join(spacingFolderOf(folder), 'spacing.json'),
    'foundations/spacing/spacing.json',
    adoptedScaleOf,
  );
  const icons = await parsed(join(iconsFolderOf(folder), 'icons.json'), 'foundations/icons/icons.json', adoptedIconsOf);
  const logo = await parsed(join(logoFolderOf(folder), 'logo.json'), 'foundations/logo/logo.json', adoptedLogoOf);
  const pages = [];
  for (const id of pageIdsOf(await pageFolderNamesOf(folder))) {
    const files = pageFilesOf(id);
    const page = shownPageOf(
      id === START_PAGE_ID ? folder : join(folder, files.dir),
      await parsed(join(folder, files.page), files.page, (text) =>
        id === START_PAGE_ID ? pageOf(text, { id }) : furtherPageFileOf(text, { id, file: files.page }),
      ),
    );
    if (!page) continue;
    const stored = await readJson(join(folder, files.changes));
    const settledAt = settledAtOf(stored);
    const asked = askedOf(stored);
    const sectionRounds = [];
    for (const file of await readdir(join(folder, files.dir)).catch(() => [])) {
      const after = newSectionRoundFileOf(file);
      const of = after ?? sectionRoundFileOf(file);
      if (!of || !page.sections.some((section) => section.id === of.section)) continue;
      if (of.number <= (settledAt[settleKeyOf(of.section, Boolean(after))] ?? 0)) continue;
      const round = await parsed(join(folder, files.dir, file), `${files.dir}/${file}`, (text) =>
        sectionRoundOf(text, { ...of, page, file: files.page, asked, after: Boolean(after) }),
      );
      if (round) sectionRounds.push(round);
    }
    pages.push({
      id,
      name: page.name,
      page,
      sectionRounds: sectionRounds.sort((a, b) => a.section.localeCompare(b.section) || a.number - b.number),
      settled: Object.entries(settledAt).map(([key, number]) =>
        key.startsWith('new:')
          ? { kind: 'new', targetId: key.slice(4), number }
          : { kind: 'section', targetId: key, number },
      ),
    });
  }
  const layoutRoundsOf = async (id, options) => {
    const files = pageFilesOf(id);
    const rounds = [];
    for (const file of await readdir(join(folder, files.dir)).catch(() => [])) {
      const number = layoutRoundNumberOf(file);
      if (number === null) continue;
      const round = await parsed(join(folder, files.dir, file), `${files.dir}/${file}`, (text) =>
        layoutRoundOf(text, number, options),
      );
      if (round) rounds.push(round);
    }

    return rounds.sort((a, b) => a.number - b.number);
  };
  const startRounds = await layoutRoundsOf(START_PAGE_ID);
  const frame = frameOf(pages.find((candidate) => candidate.id === START_PAGE_ID)?.page);
  const pendingPages = [];
  for (const id of pageIdsOf(await pageFolderNamesOf(folder))) {
    if (id === START_PAGE_ID || existsSync(join(folder, pageFilesOf(id).page))) continue;
    const rounds = await layoutRoundsOf(id, { frame });
    if (rounds.length) pendingPages.push({ id, name: rounds.at(-1).name, rounds });
  }
  const listedIds = pageIdsOf([...pages, ...pendingPages].map((candidate) => candidate.id));
  const listedPages = listedIds.map(
    (id) => pages.find((candidate) => candidate.id === id) ?? { ...pendingPages.find((c) => c.id === id), page: null },
  );
  const pageId = nextShownPageIdOf(listedPages, requestedPageId, knownPageIds);
  const pendingShown = pendingPages.find((candidate) => candidate.id === pageId) ?? null;
  const shownPage = pages.find((candidate) => candidate.id === pageId) ?? null;
  const page = shownPage && pageId !== START_PAGE_ID ? pageInFrameOf(shownPage.page, frame) : (shownPage?.page ?? null);
  const sectionRounds = shownPage?.sectionRounds ?? [];
  const settled = [...(shownPage?.settled ?? [])];
  const storedParts = await parsed(join(folder, PARTS_FILE), PARTS_FILE, storedPartsOf);
  const dataSets = await readDataSets(folder, errors);
  const parts = partRecordsOf(storedParts, page, pages, dataRowsOf(dataSets));
  const refs = new Set(pages.flatMap((candidate) => partRefsOf(candidate.page, candidate.sectionRounds)));
  for (const ref of refs) {
    if (!storedParts?.parts[ref]) errors.push(`${PARTS_FILE} braucht einen Eintrag für das Teil "${ref}"`);
  }
  const partRounds = [];
  for (const record of parts) {
    const settledNumber = storedParts?.settledAt[record.id] ?? 0;
    if (settledNumber > 0) settled.push({ kind: 'part', targetId: record.id, number: settledNumber });
    for (const file of await readdir(join(folder, partRoundsFolderOf(record.id))).catch(() => [])) {
      const number = partRoundNumberOf(file);
      if (number === null || number <= settledNumber) continue;
      const round = await parsed(
        join(folder, partRoundsFolderOf(record.id), file),
        partRoundFileOf(record.id, number),
        (text) => partRoundOf(text, { partId: record.id, number, record }),
      );
      if (round) partRounds.push(round);
    }
  }
  const byNumber = (a, b) => a.number - b.number;
  const logoSvgs = {};
  const drawn = async (path, label, key) => {
    const source = await readText(path);
    if (source === null) return errors.push(`${label} fehlt`);
    try {
      logoSvgs[key] = await logoSvgOf(source, { heading: typography?.heading ?? LOGO_HEADING });
    } catch (error) {
      errors.push(`${label} ist ungültig: ${error.message}`);
    }
  };
  for (const round of logoRounds) {
    for (const choice of round.logos) {
      const file = logoFileOf(round.number, choice.id);
      await drawn(join(start, file), `start/${file}`, `${round.number}:${choice.id}`);
    }
  }
  if (logo) await drawn(join(folder, 'assets', logo.file), `assets/${logo.file}`, 'adopted');

  const imageRecord = await parsed(join(folder, IMAGES_FILE), IMAGES_FILE, imageRecordOf);
  const images = imagesOf(pages, imageRecord ?? {});
  const imageUrls = await imageUrlsOf(folder, images, errors);

  return {
    step: icons
      ? 'startseite'
      : spacing
        ? 'icons'
        : typography
          ? 'abstaende'
          : colors
            ? 'schrift'
            : logo
              ? 'farben'
              : adopted
                ? 'logo'
                : null,
    rounds: rounds.sort(byNumber),
    colorRounds: colorRounds.sort(byNumber),
    typographyRounds: typographyRounds.sort(byNumber),
    spacingRounds: spacingRounds.sort(byNumber),
    iconRounds: iconRounds.sort(byNumber),
    logoRounds: logoRounds.sort(byNumber),
    layoutRounds: pendingShown ? pendingShown.rounds : startRounds,
    adopted,
    colors,
    typography,
    spacing,
    icons,
    iconSvgs: await iconSvgsOf(iconRounds, icons, [
      ...pages.map((candidate) => candidate.page),
      ...(pendingShown ? pendingShown.rounds : startRounds).flatMap((round) =>
        round.variants.map((variant) => variant.page),
      ),
    ]),
    logo,
    logoSvgs,
    page,
    pageId,
    pages: listedPages.map(({ id, name, page: pageOfId }) => ({ id, name, page: pageOfId })),
    missingPages: missingPagesOf(await readJson(join(start, 'brief.json')), await pageFolderNamesOf(folder)),
    sectionRounds,
    parts,
    base: await baseOf(dirname(folder), basename(folder)),
    partRounds: partRounds.sort((a, b) => a.partId.localeCompare(b.partId) || a.number - b.number),
    images: images.map((image) => ({ ...image, file: imageUrls[image.id] ? image.file : null })),
    imageUrls,
    dataSets: dataSetsOf(pages, dataSets, errors),
    dataRows: dataRowsOf(dataSets),
    settled,
    comments: (await readComments(folder)).comments,
    adoptedUpTo: adoptedUpToOf(await readJson(join(start, 'adopted.json'))),
    errors,
  };
}

/** Adopts one option of a step and records the step's newest round in `start/adopted.json`: the canvas then shows only later rounds. A section alternative is adopted on page `request.pageId` (the start page by default). Resolves whether the agent's reply would only repeat the event line. */
export async function adoptOption(folder, request) {
  const state = await startStateOf(folder, { pageId: request.pageId ?? START_PAGE_ID });
  if (request.partId) {
    await adoptPartAlternative(folder, state, request);

    return { replyRepeatsEvent: adoptReplyRepeatsEventOf({ partId: request.partId }) };
  }
  if (request.step === 'startseite' && !request.section) {
    await adoptLayoutVariant(folder, state, request);

    return { replyRepeatsEvent: false };
  }
  if (request.step === 'startseite') return adoptSectionAlternative(folder, state, request);
  await writeAdopted(folder, state, request);
  const newest = Math.max(0, ...(state[ROUNDS_KEY_OF_STEP[request.step]] ?? []).map((round) => round.number));
  const path = join(folder, 'start', 'adopted.json');
  await writeAtomic(path, `${JSON.stringify({ ...(await readJson(path)), [request.step]: newest }, null, 2)}\n`);

  return { replyRepeatsEvent: false };
}

const sectionRoundsOn = (state, pageId) => (state.pageId === pageId ? state.sectionRounds : []);

const checkedPageIdOf = (pageId) => {
  if (!isPageId(pageId)) throw new Error(`"${pageId}" ist keine Seiten-id`);

  return pageId;
};

async function adoptSectionAlternative(
  folder,
  state,
  { section, round, id, shown: seen, after = false, pageId = START_PAGE_ID },
) {
  const files = pageFilesOf(checkedPageIdOf(pageId));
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
    if (seen && JSON.stringify(seen) !== JSON.stringify(alternative)) {
      throw new Error(`Alternative ${id} von ${section} hat sich seit der Anzeige geändert, bitte neu ansehen`);
    }
    const pagePath = join(folder, files.page);
    const changesPath = join(folder, files.changes);
    const newest = Math.max(
      round,
      ...freshRounds
        .filter((candidate) => candidate.section === section && Boolean(candidate.after) === after)
        .map((candidate) => candidate.number),
    );
    const settleKey = settleKeyOf(section, after);
    const storedChanges = await readJson(changesPath);
    const settledAt = settledAtOf(storedChanges);
    const otherOpen = freshRounds.some(
      (candidate) =>
        candidate.section === section &&
        Boolean(candidate.after) !== after &&
        candidate.number > (settledAt[settleKeyOf(section, !after)] ?? 0),
    );
    const asked = askedOf(storedChanges).filter((askedId) => otherOpen || askedId !== section);
    const pageText = await readFile(pagePath, 'utf8');
    await writeAllAtomic([
      [
        pagePath,
        shownRound.after
          ? pageWithNewSectionOf(pageText, section, alternative, files.page)
          : pageWithAlternativeOf(pageText, section, alternative, files.page),
      ],
      [
        changesPath,
        `${JSON.stringify({ settledAt: { ...settledAt, [settleKey]: Math.max(newest, settledAt[settleKey] ?? 0) }, ...(asked.length ? { asked } : {}) }, null, 2)}\n`,
      ],
    ]);

    return { replyRepeatsEvent: adoptReplyRepeatsEventOf({ section }) };
  });
}

async function adoptLayoutVariant(folder, state, { round, id, pageId = START_PAGE_ID }) {
  if (!state.layoutRounds.find((candidate) => candidate.number === round)?.variants.some((v) => v.id === id)) {
    throw new Error(`Variante ${id} aus Runde ${round} der Seite ${pageId} nicht gefunden`);
  }
  await serialized(folder, async () => {
    const files = pageFilesOf(pageId);
    if (existsSync(join(folder, files.page))) {
      throw new Error(pageId === START_PAGE_ID ? 'Die Startseite steht schon' : `Die Seite ${pageId} steht schon`);
    }
    const text = await readFile(join(folder, files.dir, `layouts-round-${round}.json`), 'utf8');
    const newest = Math.max(round, ...state.layoutRounds.map((candidate) => candidate.number));
    if (pageId === START_PAGE_ID) {
      layoutRoundOf(text, round);
      const adoptedPath = join(folder, 'start', 'adopted.json');
      await writeAllAtomic([
        [join(folder, files.page), pageOfLayoutVariantOf(text, id)],
        [adoptedPath, `${JSON.stringify({ ...(await readJson(adoptedPath)), startseite: newest }, null, 2)}\n`],
      ]);

      return;
    }
    const startText = await readText(join(folder, pageFilesOf(START_PAGE_ID).page));
    layoutRoundOf(text, round, { frame: frameOf(startText === null ? null : pageOf(startText)) });
    await writeAtomic(join(folder, files.page), pageOfLayoutVariantOf(text, id, { further: true }));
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

/** A queue that runs each task after the one before it, so read-modify-write tasks never overlap. */
export const queueOf = () => {
  let tail = Promise.resolve();

  return {
    run: (task) => {
      const run = tail.then(task);
      tail = run.catch(() => undefined);

      return run;
    },
    settled: () => tail,
  };
};

const writeQueues = new Map();
const queueFor = (folder) => {
  if (!writeQueues.has(folder)) writeQueues.set(folder, queueOf());

  return writeQueues.get(folder);
};

/** Runs `task` after every earlier task of the same product folder: page and changes files never see two writers. */
export const serialized = (folder, task) => queueFor(folder).run(task);

/** Adds the section ids `ids` of page `pageId` to the `asked` list of its `changes.json`; an id the page does not hold is dropped. */
export const markAsked = (folder, pageId, ids) =>
  serialized(folder, async () => {
    const files = pageFilesOf(checkedPageIdOf(pageId));
    const pageText = await readFile(join(folder, files.page), 'utf8').catch(() => null);
    if (pageText === null) return;
    const known = new Set(pageOf(pageText, { id: pageId }).sections.map((section) => section.id));
    const path = join(folder, files.changes);
    const stored = await readJson(path);
    const asked = askedOf(stored);
    const added = [...new Set(ids)].filter((id) => known.has(id) && !asked.includes(id));
    if (!added.length) return;
    await writeAllAtomic([
      [
        path,
        `${JSON.stringify({ ...stored, settledAt: settledAtOf(stored), asked: [...asked, ...added] }, null, 2)}\n`,
      ],
    ]);
  });

/** Resolves once every queued page write of `folder` has landed. */
export const writesSettled = (folder) => queueFor(folder).settled();

let temporaryCount = 0;
let textWriter = writeFile;

/** Test seam: swaps the function that writes adopted and staged files; returns a function that restores the previous one. */
export const useTextWriter = (writer) => {
  const previous = textWriter;
  textWriter = writer;
  return () => {
    textWriter = previous;
  };
};

const replaceAtomic = async (path, text) => {
  const temporary = `${path}.${process.pid}.${++temporaryCount}.tmp`;
  try {
    await writeFile(temporary, text);
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
};

/** Writes every `[path, text]` to a temp file first and renames them only once all are written; a failing rename puts the already renamed targets back, so the files change together or not at all. */
async function writeAllAtomic(entries) {
  const staged = entries.map(([path, text]) => ({
    path,
    temporary: `${path}.${process.pid}.${++temporaryCount}.tmp`,
    text,
  }));
  const renamed = [];
  try {
    for (const { temporary, text } of staged) await textWriter(temporary, text);
    for (const entry of staged) {
      const before = await readTextIfPresent(entry.path);
      await rename(entry.temporary, entry.path);
      renamed.push({ path: entry.path, before });
    }
  } catch (error) {
    for (const { path, before } of renamed.reverse()) {
      if (before === null) await rm(path, { force: true });
      else await replaceAtomic(path, before);
    }
    throw error;
  } finally {
    await Promise.all(staged.map(({ temporary }) => rm(temporary, { force: true })));
  }
}

const writeAtomic = (path, text) => writeAllAtomic([[path, text]]);

/** Moves a section of page `pageId` (the start page by default) one place up (`delta` -1) or down (1) in its `page.json`. */
export const moveSection = (folder, section, delta, pageId = START_PAGE_ID) =>
  serialized(folder, async () => {
    const file = pageFilesOf(checkedPageIdOf(pageId)).page;
    const path = join(folder, file);
    await writeAtomic(path, pageWithMoveOf(await readFile(path, 'utf8'), section, delta, file));
  });

/** Removes a section from the `page.json` of page `pageId` (the start page by default); its leftover round files are ignored from then on. */
export const dropSection = (folder, section, pageId = START_PAGE_ID) =>
  serialized(folder, async () => {
    const file = pageFilesOf(checkedPageIdOf(pageId)).page;
    const path = join(folder, file);
    await writeAtomic(path, pageWithoutSectionOf(await readFile(path, 'utf8'), section, file));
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
    for (const file of fontFilesOf(pairing)) await copyFile(new URL(file, FONTS_DIR), join(fonts, file));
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
    for (const file of iconFilesOf(choice.set)) await copyFile(new URL(file.from, ICONS_DIR), join(assets, file.to));
    await writeAtomic(join(icons, 'icons.json'), `${JSON.stringify(adoptedIconsJsonOf(iconRound, choice), null, 2)}\n`);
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

const UNKNOWN_SESSION = /no conversation found/i;

const instructionsOf = (sdkBase) => readFileSync(PROMPT_PATH, 'utf8') + (sdkBase ? SDK_PROMPT : '');

/** Starts the chat agent of the chosen CLI; both runners emit the same chat events. */
function agentOf({ settings, sessionId, resume, sdkBase = false, onSession = () => undefined, ...rest }) {
  if (settings.cli === 'codex') {
    return codexAgentOf({
      ...rest,
      settings,
      threadId: resume ? sessionId : null,
      instructions: instructionsOf(sdkBase),
      onThread: onSession,
    });
  }

  return claudeAgentOf({ ...rest, settings, sessionId, resume, sdkBase });
}

function claudeAgentOf({ cwd, onEvent, sessionId, resume, settings, sdkBase }) {
  const launch = agentLaunchOf(settings);
  const args = [
    '-p',
    '--safe-mode',
    '--setting-sources',
    'user',
    '--settings',
    JSON.stringify({ env: { CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' } }),
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--permission-mode',
    'acceptEdits',
    '--tools',
    'Read,Glob,Grep,Write,Edit',
    '--strict-mcp-config',
    '--append-system-prompt',
    instructionsOf(sdkBase),
    resume ? '--resume' : '--session-id',
    sessionId,
    ...launch.args,
  ];
  const child = spawn('claude', args, {
    cwd,
    env: launch.env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const split = lineSplitterOf();
  const parse = chatParserOf({ notLoggedIn: notLoggedInOf(settings) });
  const log = process.env.STUDIO_V3_AGENT_LOG;
  let stderr = '';
  let stopped = false;
  let output = false;

  child.stdout.setEncoding('utf8').on('data', (chunk) => {
    if (stopped) return;
    output = true;
    if (log) void appendFile(log, chunk);
    for (const line of split(chunk)) for (const event of parse(line)) onEvent(event);
  });
  child.stderr.setEncoding('utf8').on('data', (chunk) => {
    stderr = (stderr + chunk).slice(-2000);
  });
  child.stdin.on('error', () => undefined);
  child.once('error', (error) => {
    stopped = true;
    onEvent({ type: 'exit', error: error.code === 'ENOENT' ? cliMissingOf(settings) : error.message });
  });
  child.once('exit', (code, signal) => {
    if (stopped) return;
    stopped = true;
    const detail = stderr.trim().split('\n').at(-1) ?? '';
    const error = `Der Agent wurde beendet (${signal ?? `Code ${code}`}). ${detail}`.trim();
    onEvent(
      resume && !output && UNKNOWN_SESSION.test(stderr)
        ? { type: 'exit', error, resumeFailed: true }
        : { type: 'exit', error },
    );
  });

  return {
    send: (text) =>
      child.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`),
    stop: () => {
      stopped = true;
      child.kill('SIGTERM');
    },
  };
}

const ROUND_FOLDERS = ['start', 'pages', 'parts'];

const isDirectory = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

const WATCH_DEBOUNCE = 150;

/** Watches the folders the agent writes rounds into (`start`, `pages/start`, every `parts/<part>`), creating them first, with one recursive watch on the product folder; a folder that appears or moves re-opens the watch once per burst, so a replaced subfolder stays watched, and a re-open that fails calls `onFail`. Returns a closer. */
export async function watchRoundFolders(folder, onChange, onFail = () => undefined) {
  for (const path of [join(folder, 'start'), join(folder, PAGE_DIR), join(folder, 'parts')]) {
    await mkdir(path, { recursive: true });
  }
  let watcher = null;
  let reopenTimer = null;
  let closed = false;
  const open = () =>
    watch(folder, { recursive: true }, (_type, name) => {
      if (!name || isDirectory(join(folder, String(name)))) reopenTimer ??= setTimeout(reopen, WATCH_DEBOUNCE);
      else if (ROUND_FOLDERS.includes(String(name).split(/[\\/]/)[0])) onChange();
    }).on('error', () => undefined);
  const reopen = () => {
    reopenTimer = null;
    watcher?.close();
    watcher = null;
    if (closed) return;
    try {
      watcher = open();
    } catch (error) {
      onFail(error);
      return;
    }
    onChange();
  };
  watcher = open();

  return {
    close: () => {
      closed = true;
      clearTimeout(reopenTimer);
      watcher?.close();
      watcher = null;
    },
  };
}

/** Registers the project and agent chat IPC for one window; returns a stop function for app exit. */
export function registerStudioIpc({ ipcMain, dialog, app, window }) {
  const settingsPath = join(app.getPath('userData'), 'studio-v3-project.json');
  const fixedProject = process.env.STUDIO_V3_PROJECT ? resolve(process.env.STUDIO_V3_PROJECT) : null;
  const sessions = new Map();
  const watchers = new Map();
  const watchedFolders = new Map();
  const chosenBase = new Map();
  const draftSessionIds = new Map();
  let sessionIdWrites = Promise.resolve();
  let project = fixedProject;
  let generation = 0;
  let closed = false;
  const isCurrent = (at) => !closed && at === generation;

  const writeSessionIds = (folder, changes) => {
    sessionIdWrites = sessionIdWrites.then(() => storeSessionIds(folder, changes)).catch(() => undefined);

    return sessionIdWrites;
  };
  const rememberSessionId = (session, id) => {
    if (session.productId) return writeSessionIds(join(session.root, session.productId), { [session.resumeKey]: id });
    const ids = { ...draftSessionIds.get(session.key) };
    if (id) ids[session.resumeKey] = id;
    else delete ids[session.resumeKey];
    draftSessionIds.set(session.key, ids);

    return sessionIdWrites;
  };
  const sessionIdsOf = async (key, productId, cwd) => {
    if (!productId) return { ...draftSessionIds.get(key) };
    await sessionIdWrites;

    return storedSessionIdsOf(cwd);
  };

  const emit = (event) => {
    if (!window.isDestroyed()) window.webContents.send('studio:event', event);
  };
  const viewPath = join(app.getPath('userData'), 'studio-v3-view.json');
  const agentSettingsPath = join(app.getPath('userData'), 'studio-v3-agent.json');
  let viewWrites = Promise.resolve();
  const projectInfo = async () => {
    const current = project;
    if (!current) return null;

    const products = await productsOf(current);
    const view = await readViewState(viewPath, {
      project: current,
      productIds: products.map((product) => product.id),
    });

    return { path: current, name: basename(current), products, view };
  };
  const productFolderOf = (productId) => join(designRootOf(project), productId);

  const announcedVanished = new Set();
  const announcedRefusals = new Map();
  const shownRefusalLines = new Set();
  const reportedMarkup = new Map();
  const markupForAgent = new Map();
  const knownEtVars = () => {
    try {
      return knownEtVarsOf(REPO_ROOT);
    } catch {
      return null;
    }
  };
  const shownPages = new Map();
  const pendingMarkup = new Map();
  const shownPageKeyOf = (key, productId) => `${key}|${productId}`;
  const shownPageIdFor = (key, productId) => shownPages.get(shownPageKeyOf(key, productId))?.id ?? null;
  const coveredTargets = new Map();
  let startRevision = 0;
  const showMarkup = ({ key, productId, state, shown, at, watcher }, coveredText) => {
    if (!isCurrent(at) || watcher.shown.get(key) !== shown) return;
    if (!reportedMarkup.has(productId)) reportedMarkup.set(productId, new Set());
    const markup = markupToShowOf({
      state,
      knownEtVars: knownEtVars(),
      reported: reportedMarkup.get(productId),
      coveredText,
    });
    for (const finding of markup) {
      emit({ key, type: 'notice', text: finding.text });
      if (!markupForAgent.has(productId)) markupForAgent.set(productId, []);
      markupForAgent.get(productId).push(finding);
    }
  };
  const reportCoveredText = ({ sections, coveredText }) => {
    const mounted = sections ? JSON.stringify(sections) : null;
    for (const target of coveredTargets.values()) {
      if (mounted !== null && target.sections !== mounted) continue;
      if (mounted !== null) showMarkup(target, coveredText);
      target.settle();
    }
  };
  const emitStart = async (key, productId) => {
    const at = generation;
    const shownKey = shownPageKeyOf(key, productId);
    const shownBefore = shownPages.get(shownKey);
    const state = await startStateOf(productFolderOf(productId), {
      pageId: shownBefore?.id ?? null,
      knownPageIds: shownBefore?.known ?? null,
    });
    if (at !== generation) return;
    const vanished = [];
    if (state.base === 'sdk') {
      const adoptedRound = Math.max(state.colors?.round ?? 0, state.adoptedUpTo.farben ?? 0);
      const minDeltaE = await minDeltaEOf(designRootOf(project), productId);
      vanished.push(...vanishedColorRoundLinesOf(state.colorRounds, adoptedRound, minDeltaE));
      state.colorRounds = shownColorRoundsOf(state.colorRounds, state.colors?.round ?? 0, minDeltaE);
    }
    const shown = JSON.stringify(state);
    const watcher = watchers.get(productFolderOf(productId));
    if (!watcher?.shown.has(key)) return;
    shownPages.set(shownKey, {
      id: state.pageId,
      name: state.page?.name ?? null,
      known: state.pages.map((candidate) => candidate.id),
    });
    if (watcher.shown.get(key) === shown) return pendingMarkup.get(shownKey);
    watcher.shown.set(key, shown);
    const { errors, ...shownState } = state;
    const revision = ++startRevision;
    emit({ key, type: 'start', revision, ...shownState });
    const target = { key, productId, state, shown, at, watcher, sections: null, settle: () => undefined };
    showMarkup(target, null);
    coveredTargets.get(shownKey)?.settle();
    coveredTargets.delete(shownKey);
    const markupCheck = state.page
      ? new Promise((resolve) => {
          const timer = setTimeout(resolve, COVERED_TEXT_WAIT_MS);
          target.sections = JSON.stringify(state.page.sections);
          target.settle = () => {
            clearTimeout(timer);
            resolve();
          };
          coveredTargets.set(shownKey, target);
        }).finally(() => {
          if (pendingMarkup.get(shownKey) === markupCheck) pendingMarkup.delete(shownKey);
          emit({ key, type: 'covered-text-settled', revision });
        })
      : undefined;
    if (markupCheck) pendingMarkup.set(shownKey, markupCheck);
    const prefix = `${key}|${productId}|`;
    for (const [announced, line] of announcedRefusals) {
      if (announced.startsWith(prefix) && !errors.includes(announced.slice(prefix.length))) {
        announcedRefusals.delete(announced);
        const stillAnnounced = [...announcedRefusals.entries()].some(
          ([other, otherLine]) => other.startsWith(prefix) && otherLine === line,
        );
        if (stillAnnounced) continue;
        shownRefusalLines.delete(prefix + line);
        emit({ key, type: 'resolved', text: line });
      }
    }
    if (!errors.length) {
      for (const shown of shownRefusalLines) if (shown.startsWith(prefix)) shownRefusalLines.delete(shown);
    }
    for (const text of errors) {
      if (announcedRefusals.has(prefix + text)) continue;
      const { sectionNames, pageName } = await refusalNamesOf(productFolderOf(productId), text);
      const line = refusedLineOf(text, sectionNames, pageName);
      announcedRefusals.set(prefix + text, line);
      if (shownRefusalLines.has(prefix + line)) continue;
      shownRefusalLines.add(prefix + line);
      emit({ key, type: 'error', text: line });
    }
    for (const text of vanished) {
      const announced = `${key}|${productId}|${text}`;
      if (announcedVanished.has(announced)) continue;
      announcedVanished.add(announced);
      emit({ key, type: 'error', text });
    }
    await markupCheck;
  };

  const emitHistory = async (key, target) => {
    const items = await readChatLog(chatLogPathOf(target.folder));
    if (target.generation === generation) emit({ key, type: 'history', items });
  };

  const emitOpenQuestions = async (key, target) => {
    const start = join(target.folder, 'start');
    const text = await readText(join(start, 'questions.json'));
    if (text === null) return;
    const answers = (await readJson(join(start, 'answers.json'))) ?? {};
    if (target.generation !== generation || text === (await readText(settledQuestionsPathOf(target.folder)))) return;
    try {
      const set = questionSetOf(text);
      if (set.questions.some((question) => question.id in answers)) return;
      emit({ key, type: 'questions', set });
    } catch (error) {
      emit({ key, type: 'error', text: `start/questions.json ist ungültig: ${error.message}` });
    }
  };

  const watchQueues = new Map();
  const watchProduct = (key, productId) => {
    if (!watchQueues.has(key)) watchQueues.set(key, queueOf());

    const target = { generation, folder: productFolderOf(productId) };

    return watchQueues.get(key).run(() => watchProductNow(key, productId, target));
  };
  const watchProductNow = async (key, productId, target) => {
    const stale = () => target.generation !== generation;
    if (stale()) return;
    await emitHistory(key, target);
    await emitOpenQuestions(key, target);
    if (stale()) return;
    const { folder } = target;
    if (watchedFolders.get(key) === folder && watchers.get(folder)?.active) {
      watchers.get(folder).shown.set(key, null);
      await emitStart(key, productId);
      return;
    }
    unwatch(key);
    if (!watchers.get(folder)?.active) {
      let timer = null;
      const fsWatcher = await watchRoundFolders(
        folder,
        () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            for (const watcherKey of watchers.get(folder)?.shown.keys() ?? []) void emitStart(watcherKey, productId);
          }, WATCH_DEBOUNCE);
        },
        () => {
          const failed = watchers.get(folder);
          if (!failed) return;
          failed.close();
          failed.active = false;
        },
      );
      const close = () => {
        clearTimeout(timer);
        fsWatcher.close();
      };
      const current = watchers.get(folder);
      if (stale() || current?.active) close();
      else if (current) Object.assign(current, { close, active: true });
      else watchers.set(folder, { shown: new Map(), close, active: true });
    }
    if (stale() || !watchers.has(folder)) return;
    watchers.get(folder).shown.set(key, null);
    watchedFolders.set(key, folder);
    await emitStart(key, productId);
  };
  const unwatch = (key) => {
    const folder = watchedFolders.get(key);
    watchedFolders.delete(key);
    const watcher = folder ? watchers.get(folder) : null;
    if (!watcher) return;
    watcher.shown.delete(key);
    if (watcher.shown.size) return;
    watcher.close();
    watchers.delete(folder);
  };

  const flushChats = () => {
    for (const session of sessions.values()) record(session, (items) => items);
  };

  const stopAll = ({ flushed = false } = {}) => {
    generation++;
    for (const session of sessions.values()) {
      session.thinking.clear();
      session.agent.stop();
      for (const resolve of session.idleWaiters.splice(0)) resolve();
    }
    try {
      if (!flushed) flushChats();
    } finally {
      sessions.clear();
      shownPages.clear();
      draftSessionIds.clear();
      announcedVanished.clear();
      reportedMarkup.clear();
      for (const watcher of watchers.values()) watcher.close();
      watchers.clear();
      watchedFolders.clear();
    }
  };

  const recordInBackground = (session, change) => {
    try {
      record(session, change);
    } catch (error) {
      reportSaveFailure(session, error);
    }
  };

  const reportSaveFailure = (session, error) =>
    emit({ key: session.key, type: 'error', text: error instanceof Error ? error.message : String(error) });

  const saveInBackground = (session, save) => {
    try {
      save();
    } catch (error) {
      reportSaveFailure(session, error);
    }
  };

  const record = (session, change, { now = true } = {}) => {
    session.items = change(session.items);
    if (!session.productId) return;
    clearTimeout(session.saveTimer);
    const save = () => writeChatLog(chatLogPathOf(join(session.root, session.productId)), session.items);
    if (now) save();
    else session.saveTimer = setTimeout(() => saveInBackground(session, save), 400);
  };

  const afterTurn = async (key, session, bound) => {
    const active = () => sessions.get(key) === session;
    if (!active()) return;
    const info = await projectInfo();
    if (!active() || info?.path !== project) return;
    if (session.productId) emit({ type: 'project', project: info });
    else {
      const created = boundProductOf({
        products: info?.products ?? [],
        writes: [...session.writes],
        claimedByOthers: reservedByOthersOf([...sessions.values()], session),
      });
      if (!created) {
        emit({ type: 'project', project: info });
        return;
      }
      session.productId = created.id;
      session.written = created.id;
      const draftIds = draftSessionIds.get(key);
      draftSessionIds.delete(key);
      if (draftIds) await writeSessionIds(join(session.root, created.id), draftIds);
      if (chosenBase.has(key)) {
        const base = chosenBase.get(key);
        chosenBase.delete(key);
        const at = generation;
        await storeBaseReporting(designRootOf(project), created.id, base, (text) => emit({ key, type: 'error', text }));
        if (at !== generation) return;
      }
      record(session, (items) => items);
      emit({ key, type: 'product', productId: created.id });
      emit({ type: 'project', project: info });
      await watchProduct(key, created.id);
    }

    bound();
    await emitStart(key, session.productId);
    const text = await readText(join(productFolderOf(session.productId), 'start', 'questions.json'));
    const questionErrors = [];
    if (text !== null && text !== session.questions) {
      session.questions = text;
      if (text !== session.settledQuestions) {
        try {
          const set = questionSetOf(text);
          record(session, (items) => withQuestions(items, set));
          emit({ key, type: 'questions', set });
        } catch (error) {
          questionErrors.push(`start/questions.json ist ungültig: ${error.message}`);
          emit({ key, type: 'error', text: questionErrors[0] });
        }
      }
    }
    const { errors, page } = await startStateOf(productFolderOf(session.productId), {
      pageId: shownPageIdFor(key, session.productId),
    });
    const { ask, giveUp } = session.refusals.step(errors);
    for (const error of giveUp) {
      const { sectionNames, pageName } = await refusalNamesOf(productFolderOf(session.productId), error);
      emit({ key, type: 'error', text: gaveUpLineOf(error, sectionNames, pageName) });
    }
    const unreported = [...questionErrors, ...ask];
    const markup = markupForAgent.get(session.productId) ?? [];
    markupForAgent.delete(session.productId);
    if (!unreported.length && !markup.length) return sdkStep(key, session);
    const covered = markup.filter(({ rule }) => rule === 'covered-text');
    const staticMarkup = markup.filter(({ rule }) => rule !== 'covered-text');
    await send(
      key,
      session.productId,
      [
        unreported.length ? `Studio kann diese Dateien nicht lesen:\n${unreported.join('\n')}\nKorrigiere sie.` : '',
        staticMarkup.length
          ? `Die ${page?.name ?? 'Startseite'} zeichnet SDK-Teile von Hand:\n${staticMarkup.map(({ agentText }) => agentText).join('\n')}\nKorrigiere sie.`
          : '',
        covered.length
          ? `Verdeckter Text auf ${page?.name ?? 'Startseite'}:\n${covered.map(({ agentText }) => agentText).join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      { silent: true, quiet: 'repair', at: session.generation },
    );
  };

  const sdkStep = async (key, session) => {
    if (!session.productId) return;
    const findings = await sdkCheckOf({
      root: session.root,
      productId: session.productId,
      folder: productFolderOf(session.productId),
    }).catch(() => []);
    if (sessions.get(key) !== session) return;
    const { fix, show } = session.findings.step(findings, session.userTurns);
    for (const finding of show) emit({ key, type: 'error', text: shownLineOf(finding) });
    if (!fix.length) return;
    const { productId, text, options } = fixSendOf(session, fix);
    await send(key, productId, text, { ...options, at: session.generation });
  };

  const sessionOf = async (key, productId, requested, only = null, { retry = null, at = generation } = {}) => {
    const projectPath = retry?.project ?? project;
    if (!projectPath) throw new Error('Kein Projekt geöffnet');
    const root = designRootOf(projectPath);
    const cwd = productId ? join(root, productId) : root;
    const step = sessionStepFor(productId ? await stepOf(cwd) : null, requested);
    if (!isCurrent(at)) return null;
    const running = sessions.get(key);
    const settings = readAgentSettingsSync(agentSettingsPath);
    const settingsKey = JSON.stringify(settings);
    const reuse = sessionReuseOf({ running, step, only });
    if (reuse === 'skip') return null;
    const settingsChanged = !!running && running.settingsKey !== settingsKey;
    if (reuse === 'reuse' && (only || !settingsChanged)) return running;
    if (running?.openTurns.open && settingsChanged) {
      await new Promise((resolve) => running.idleWaiters.push(resolve));
      await running.binding;
      return sessionOf(key, running.productId ?? productId, requested, only, { at });
    }
    if (running) {
      running.thinking.clear();
      running.agent.stop();
      record(running, (items) => items);
      sessions.delete(key);
    }

    await mkdir(cwd, { recursive: true });
    const known = new Set((await productsOf(projectPath)).map((product) => product.id));
    const codex = settings.cli === 'codex';
    const resumeKey = resumeKeyOf({ step, settings });
    const ids = await sessionIdsOf(key, productId, cwd);
    const carried = running?.resumeKey === resumeKey && running.turns ? running.sessionId : null;
    const storedId = retry ? null : (ids[resumeKey] ?? null);
    const resumedId = retry ? null : (storedId ?? carried);
    const sessionId = resumedId ?? (codex ? null : randomUUID());
    const items = retry?.items ?? running?.items ?? (productId ? await readChatLog(chatLogPathOf(cwd)) : []);
    const replaces = !!retry || running?.step === step || hadSessionInStepOf(ids, step);
    const summary = resumedId || !replaces ? null : chatSummaryOf(items.slice(0, retry?.before ?? items.length));
    const session = {
      key,
      generation: at,
      productId,
      project: projectPath,
      root,
      cwd,
      step,
      fresh: !resumedId,
      summary,
      retried: !!retry,
      unanswered: [],
      turns: 0,
      resumeKey,
      settingsKey,
      sessionId,
      idleWaiters: [],
      known,
      written: null,
      writes: new Set(),
      pendingWrites: new Map(),
      questions: productId ? await readText(join(cwd, 'start', 'questions.json')) : null,
      settledQuestions: productId ? await readText(settledQuestionsPathOf(cwd)) : null,
      items,
      refusals: refusalTrackerOf(),
      findings: findingTrackerOf(),
      userTurns: 0,
      openTurns: quietTurnsOf(),
      saveTimer: null,
      status: null,
    };
    const setStatus = (text) => {
      if (text === session.status) return;
      session.status = text;
      emit({ key, type: 'status', text });
    };
    session.thinking = thinkingStatusOf({
      onStatus: setStatus,
      onFinished: (text) => {
        const id = randomUUID();
        record(session, (items) => [...items, { kind: 'thinking', id, text }], { now: false });
        emit({ key, type: 'thinking-finished', id, text });
      },
    });
    const sdkBase = productId ? (await baseOf(root, productId)) === 'sdk' : chosenBase.get(key) === 'sdk';
    if (!isCurrent(at)) return null;
    if (!storedId && sessionId) await rememberSessionId(session, sessionId);
    if (!isCurrent(at)) return null;
    const idle = () => {
      if (session.openTurns.open) return;
      for (const resolve of session.idleWaiters.splice(0)) resolve();
    };
    session.agent = agentOf({
      cwd,
      settings,
      sessionId,
      resume: !!resumedId,
      onSession: (id) => {
        session.sessionId = id;
        void rememberSessionId(session, id);
      },
      sdkBase,
      onEvent: (event) => {
        session.thinking.handle(event);
        if (event.type === 'exit') {
          if (event.resumeFailed) void rememberSessionId(session, null);
          if (event.resumeFailed && !session.retried && sessions.get(key) === session) {
            sessions.delete(key);
            void resumeFresh(key, session);
            return;
          }
          recordInBackground(session, (items) => items);
          if (sessions.get(key) === session) sessions.delete(key);
          for (const resolve of session.idleWaiters.splice(0)) resolve();
          emit({ key, type: 'error', text: event.error });
          emit({ key, type: 'busy', busy: false });
          return;
        }
        const written = session.productId
          ? null
          : writtenProductOf(
              event,
              root,
              new Set([...session.known, ...claimedByOthersOf([...sessions.values()], session)]),
            );
        if (written && event.id) session.pendingWrites.set(event.id, written);
        if (event.type === 'tool-result') {
          const pending = session.pendingWrites.get(event.id);
          if (pending && !event.error && !reservedByOthersOf([...sessions.values()], session).has(pending)) {
            session.writes.add(pending);
          }
          const wrote = reservedWriteOf({
            wrote: session.pendingWrites.get(event.id),
            error: event.error,
            session,
            sessions: [...sessions.values()],
          });
          session.pendingWrites.delete(event.id);
          if (wrote) {
            session.written = wrote;
            if (chosenBase.has(key)) {
              void storeBaseReporting(root, wrote, chosenBase.get(key) ?? null, (text) =>
                emit({ key, type: 'error', text }),
              );
            }
          }
        }
        const status = agentStatusOf(event, cwd);
        if (status) setStatus(status);
        if (session.openTurns.repair) (session.repairReply ??= repairReplyOf()).see(event);
        if (event.type === 'turn-end') {
          const repairBefore = session.openTurns.base;
          const repairReply = repairBefore
            ? session.repairReply?.take(treeChanged(repairBefore, treeStateOf(root)))
            : null;
          if (session.openTurns.repair) session.repairReply = null;
          if (repairReply) {
            record(session, (items) => withAgentText(items, repairReply.id, repairReply.text), { now: false });
            emit({ key, type: 'text', ...repairReply });
          }
          session.turns++;
          session.unanswered.shift();
          session.status = null;
          session.openTurns.ended(() => treeStateOf(root));
          recordInBackground(session, (items) => items);
          if (!session.openTurns.open) emit({ key, type: 'busy', busy: false });
          if (event.error) emit({ key, type: 'error', text: event.error });
          session.binding = new Promise((resolve) => {
            void afterTurn(key, session, resolve).finally(resolve);
          });
          idle();
          return;
        }
        if (event.type === 'text' && !session.openTurns.quiet) {
          record(session, (items) => withAgentText(items, event.id, event.text), { now: false });
          emit({ key, ...event });
        }
      },
    });
    sessions.set(key, session);

    return session;
  };

  const sendQueues = new Map();
  const inSendQueue = (key, work) => {
    const run = (sendQueues.get(key) ?? Promise.resolve()).then(work);
    const tail = run.catch(() => undefined);
    sendQueues.set(key, tail);
    void tail.then(() => {
      if (sendQueues.get(key) === tail) sendQueues.delete(key);
    });

    return run;
  };

  const send = async (
    key,
    productId,
    text,
    {
      answers = null,
      silent = false,
      quiet = false,
      event = false,
      settles = false,
      step = null,
      context = null,
      contextSection = null,
      comments = [],
      only = null,
      at = generation,
    } = {},
  ) => {
    if (productId) await writesSettled(productFolderOf(productId));
    await eventQueue.settled();
    await inSendQueue(key, async () => {
      const session = await sessionOf(key, productId, step, only, { at });
      if (!session) return;
      const before = session.items.length;
      if (!silent) session.userTurns++;
      const recorded = answers
        ? (items) => withAnswers(items, answers)
        : event
          ? (items) => withEventText(settles ? withoutOpenQuestions(items) : items, text)
          : (items) => withUserText(items, text, comments);
      if (!silent) record(session, recorded);
      session.status = null;
      emit({ key, type: 'busy', busy: true });
      const message = withShownContextOf(messageWithCommentsOf(text, comments), context, contextSection);
      session.openTurns.sent(quiet, () => treeStateOf(designRootOf(session.project)));
      session.unanswered.push({ message, quiet, before });
      session.agent.send(firstTurnOf(session, message));
    });
  };

  const firstTurnOf = (session, message) => {
    if (!session.fresh) return message;
    session.fresh = false;

    const shownPage = session.productId ? shownPages.get(shownPageKeyOf(session.key, session.productId)) : null;

    return withSummaryOf(
      freshStepTurnOf(session.cwd, session.step, message, shownPage?.id ? shownPage : undefined),
      session.summary,
    );
  };

  const resumeFresh = async (key, failed) => {
    try {
      const session = await sessionOf(key, failed.productId, failed.step, null, {
        retry: { project: failed.project, items: failed.items, before: failed.unanswered[0]?.before },
        at: failed.generation,
      });
      if (!session) return;
      session.userTurns = failed.userTurns;
      for (const { message, quiet, before } of failed.unanswered) {
        session.openTurns.sent(quiet, () => treeStateOf(designRootOf(session.project)));
        session.unanswered.push({ message, quiet, before });
        session.agent.send(firstTurnOf(session, message));
      }
    } catch (error) {
      emit({ key, type: 'error', text: error instanceof Error ? error.message : String(error) });
      emit({ key, type: 'busy', busy: false });
    } finally {
      for (const resolve of failed.idleWaiters.splice(0)) resolve();
    }
  };

  ipcMain.handle('project:get', () => projectInfo());
  ipcMain.handle('project:open', async () => {
    const picked = await dialog.showOpenDialog(window, {
      title: 'Projekt öffnen',
      defaultPath: dialogStartOf({ project, env: process.env, cwd: process.cwd() }),
      properties: ['openDirectory'],
    });
    if (picked.canceled || !picked.filePaths[0]) return projectInfo();

    try {
      flushChats();
    } catch (error) {
      for (const [key, session] of sessions) {
        if (session.productId)
          emit({ key, type: 'error', text: error instanceof Error ? error.message : String(error) });
      }

      return projectInfo();
    }
    stopAll({ flushed: true });
    project = picked.filePaths[0];
    await writeFile(settingsPath, JSON.stringify({ project }));

    return projectInfo();
  });
  ipcMain.handle('agent-settings:get', (_event, claudeConfigDir) =>
    agentSettingsViewOf(readAgentSettingsSync(agentSettingsPath), { claudeConfigDir }),
  );
  ipcMain.handle('agent-settings:set', (_event, settings) => writeAgentSettings(agentSettingsPath, settings));
  ipcMain.handle('view:remember', (_event, change) => {
    const current = project;
    if (!current) return;

    viewWrites = viewWrites.then(() => writeViewState(viewPath, { project: current, change })).catch(() => undefined);

    return viewWrites;
  });
  ipcMain.handle('product:watch', (_event, { key, productId }) => watchProduct(key, productId));
  ipcMain.handle('page:show', async (_event, { key, productId, pageId }) => {
    const id = checkedPageIdOf(pageId);
    const entry = shownPages.get(shownPageKeyOf(key, productId));
    shownPages.set(shownPageKeyOf(key, productId), { ...entry, id });
    await emitStart(key, productId);
  });
  const actedPageIdOf = (key, productId, pageId) =>
    checkedPageIdOf(pageId ?? shownPageIdFor(key, productId) ?? START_PAGE_ID);
  const eventQueue = queueOf();
  const recordEvent = (key, productId, text) =>
    eventQueue.run(async () => {
      const session = sessions.get(key);
      if (session) return record(session, (items) => withEventText(items, text));
      const path = chatLogPathOf(productFolderOf(productId));
      writeChatLog(path, withEventText(await readChatLog(path), text));
    });
  ipcMain.handle('section:move', async (_event, { key, productId, section, delta, text, pageId = null }) => {
    await moveSection(productFolderOf(productId), section, delta, actedPageIdOf(key, productId, pageId));
    await recordEvent(key, productId, text);
    await emitStart(key, productId);
  });
  ipcMain.handle('section:drop', async (_event, { key, productId, section, text, pageId = null }) => {
    await dropSection(productFolderOf(productId), section, actedPageIdOf(key, productId, pageId));
    await recordEvent(key, productId, text);
    await emitStart(key, productId);
  });
  const settleQuestions = async (key, productId) => {
    const folder = productFolderOf(productId);
    const text = await readText(join(folder, 'start', 'questions.json'));
    const session = sessions.get(key);
    if (session && text !== null) {
      session.settledQuestions = text;
      record(session, withoutOpenQuestions);
    }
    if (text !== null) await writeAtomic(settledQuestionsPathOf(folder), text);
    emit({ key, type: 'settled' });
  };
  ipcMain.handle(
    'option:adopt',
    async (
      _event,
      { key, productId, step, round, id, section, partId, text, after = false, pageId: requestedPageId = null },
    ) => {
      const at = generation;
      const folder = productFolderOf(productId);
      const pageId = actedPageIdOf(key, productId, requestedPageId);
      const again = sessionStepOf(await stepOf(folder)) !== step;
      const emitted = watchers.get(folder)?.shown.get(key);
      const seen = emitted ? JSON.parse(emitted) : null;
      const seenRounds = seen && (seen.pageId ?? START_PAGE_ID) === pageId ? seen.sectionRounds : [];
      const shown = seenRounds
        ?.find(
          (candidate) =>
            candidate.section === section && candidate.number === round && Boolean(candidate.after) === after,
        )
        ?.alternatives.find((candidate) => candidate.id === id);
      const { replyRepeatsEvent } = await adoptOption(folder, {
        step,
        round,
        id,
        section,
        partId,
        shown,
        after,
        pageId,
      });
      await settleQuestions(key, productId);
      await emitStart(key, productId);
      await send(key, productId, text, {
        event: true,
        settles: true,
        quiet: replyRepeatsEvent,
        step: again ? step : null,
        at,
      });
    },
  );
  ipcMain.handle('comment:add', async (_event, { key, productId, comment }) => {
    await addComment(productFolderOf(productId), comment);
    await emitStart(key, productId);
  });
  releaseBoardStatesOnNavigation(window.webContents);
  ipcMain.handle('board:force-states', () => forceBoardStates(window.webContents.debugger).catch(() => undefined));
  ipcMain.handle('board:release-states', () => releaseBoardStates(window.webContents.debugger).catch(() => undefined));
  ipcMain.handle('part:reason', async (_event, { key, productId, partId, reason }) => {
    await setPartReason(productFolderOf(productId), { partId, reason });
    await emitStart(key, productId);
  });
  ipcMain.handle('image:swap', async (_event, { key, productId, id, name, bytes }) => {
    const folder = productFolderOf(productId);
    const { pages } = await startStateOf(folder);
    await swapImage(folder, { id, name, bytes, pages: pages.filter((candidate) => candidate.page) });
    await emitStart(key, productId);
  });
  ipcMain.handle('canvas:covered-text', (_event, report) => reportCoveredText(report));
  ipcMain.handle('data:rows', async (_event, { key, productId, id, rows }) => {
    await writeDataRows(productFolderOf(productId), { id, rows });
    await emitStart(key, productId);
  });
  ipcMain.handle('comment:update', async (_event, { key, productId, id, text }) => {
    await updateDraft(productFolderOf(productId), { id, text });
    await emitStart(key, productId);
  });
  ipcMain.handle('comment:delete', async (_event, { key, productId, id }) => {
    await deleteDraft(productFolderOf(productId), id);
    await emitStart(key, productId);
  });
  ipcMain.handle('chat:start', (_event, { key, base = null }) => {
    chosenBase.set(key, base === 'sdk' ? 'sdk' : null);

    return send(key, null, KICKOFF, { silent: true });
  });
  ipcMain.handle(
    'chat:send',
    async (_event, { key, productId, text, step, context, contextSection = null, commentIds = [] }) => {
      const folder = productId ? productFolderOf(productId) : null;
      const shownId = productId ? (shownPageIdFor(key, productId) ?? START_PAGE_ID) : null;
      if (folder && contextSection) await markAsked(folder, shownId, [contextSection]);
      if (!productId || !commentIds.length) return send(key, productId, text, { step, context, contextSection });
      const at = generation;
      const state = await startStateOf(folder, { pageId: shownPageIdFor(key, productId) });
      const newestRoundOf = (of, target) => newestRoundIn(state, of, target);
      const comments = await sendDrafts(folder, commentIds, { newestRoundOf });
      for (const comment of comments) {
        if (comment.sectionId) await markAsked(folder, comment.pageId ?? shownId, [comment.sectionId]);
      }
      await emitStart(key, productId);
      await send(key, productId, text, { step, context, contextSection, comments, at });
    },
  );
  ipcMain.handle('chat:answer', async (_event, { key, productId, answers, text }) => {
    const at = generation;
    const session = sessions.get(key);
    const id = session?.productId ?? productId;
    let step = null;
    if (id) {
      const start = join(productFolderOf(id), 'start');
      const path = join(start, 'answers.json');
      await mkdir(start, { recursive: true });
      await writeAtomic(path, `${JSON.stringify({ ...(await readJson(path)), ...answers }, null, 2)}\n`);
      step = (await readJson(join(start, 'questions.json')))?.step ?? null;
    }
    await send(key, id, text, { answers, step, at });
  });

  if (!project) {
    try {
      project = JSON.parse(readFileSync(settingsPath, 'utf8')).project ?? null;
      if (project && !existsSync(project)) project = null;
    } catch {
      project = null;
    }
  }

  return () => {
    closed = true;
    stopAll();
  };
}
