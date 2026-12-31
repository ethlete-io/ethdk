import { existsSync, readdirSync } from 'node:fs';
import { readdir, readFile, realpath } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { readComments } from './comments.mjs';
import { adoptedPaletteOf, colorRoundNumberOf, paletteRoundOf } from './colors.mjs';
import { adoptedDirectionOf } from './directions.mjs';
import { dataRowsOf, dataSetsOf, readRoundBase, roundDataOf } from './data-sets.mjs';
import { drawnCssOf, SDK_DRAWINGS_DIR, startPageFilesIn } from './page-files.mjs';
import { IMAGES_FILE, imageAssetsOf, imageRecordOf, imagesOf, roundImagesOf } from './images.mjs';
import { takeUsedPasted } from './pasted-use.mjs';
import { adoptedIconsOf, iconRoundOf, iconsRoundNumberOf, iconSvgsOf } from './icons.mjs';
import { cleanSvgOf } from '../src/app/clean-svg.ts';
import { adoptedLogoOf, LOGO_DRAWINGS, logoFileOf, logoRoundNumberOf, logoRoundOf, logoSvgOf } from './logo.mjs';
import {
  layoutRoundNumberOf,
  layoutRoundOf,
  roundFileIdOf,
  nextShownPageIdOf,
  pageFilesOf,
  pageIdsOf,
  pageOf,
  recommendsIn,
  componentRoundsOf,
  roundKindOf,
  goneOf,
  isDirectRound,
  isSettledIn,
  isSettledProposal,
  NEW_SECTIONS,
  PAGE_DIR,
  settledAtOf,
  takenOf,
  isPlaceChange,
  sectionRoundDirOf,
  newSectionRoundDirOf,
  sectionRoundOf,
  START_PAGE_ID,
  openWishesOf,
  NOT_SPLIT_REFUSAL,
  newestRoundsOf,
} from './page.mjs';
import { lookIconsOf } from './page-look.mjs';
import { principlesOf } from './principles.mjs';
import { THEMES_FILE } from './product-themes.mjs';
import { baseOf } from './sdk-base.mjs';
import { adoptedScaleOf, scaleRoundOf, spacingRoundNumberOf } from './spacing.mjs';
import { adoptedPairingOf, pairingRoundOf, typographyRoundNumberOf } from './typography.mjs';
import { variantFilesOf } from './variant-page-files.mjs';
import { parsedOnce } from './parsed-once.mjs';

export const readJson = (path) =>
  readFile(path, 'utf8').then(
    (text) => {
      try {
        return JSON.parse(text);
      } catch {
        return null;
      }
    },
    () => null,
  );

export const designRootOf = (project) => join(project, '.ethlete', 'design');

export const readText = (path) => readFile(path, 'utf8').catch(() => null);

export const colorsFolderOf = (folder) => join(folder, 'foundations', 'colors');
export const typographyFolderOf = (folder) => join(folder, 'foundations', 'typography');
export const spacingFolderOf = (folder) => join(folder, 'foundations', 'spacing');
export const iconsFolderOf = (folder) => join(folder, 'foundations', 'icons');
export const logoFolderOf = (folder) => join(folder, 'foundations', 'logo');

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

/** The guide step after what stands: `hasStarted` is whether anything after the questions is there, `isDrawn` whether the start page has been drawn, which a product can have without a logo. */
export const stepAfter = ({ isDrawn, hasStarted, logo }) => {
  if (isDrawn || logo) return 'startseite';

  return hasStarted ? 'logo' : null;
};

/** An own logo can come before the questions are done; the steps after it wait for them. */
const isAskingBesideOwnLogo = async (folder, questions) =>
  (questions?.step === 'start' || questions?.step === 'fragen') &&
  (await readJson(join(logoFolderOf(folder), 'logo.json')))?.own === true;

/** Only a file counts: the watch creates the folder of the start page before anything is drawn. */
const isStartPageDrawn = (folder) => {
  const dir = join(folder, pageFilesOf(START_PAGE_ID).dir);

  return existsSync(dir) && readdirSync(dir, { recursive: true, withFileTypes: true }).some((entry) => entry.isFile());
};

const standingFoundationsOf = async (folder) => ({
  colors: existsSync(
    (await baseOf(dirname(folder), basename(folder))) === 'sdk'
      ? join(folder, THEMES_FILE)
      : join(colorsFolderOf(folder), 'colors.json'),
  ),
  typography: existsSync(join(typographyFolderOf(folder), 'typography.json')),
  spacing: existsSync(join(spacingFolderOf(folder), 'spacing.json')),
  icons: existsSync(join(iconsFolderOf(folder), 'icons.json')),
});

export const hasFoundationsOf = async (folder) => Object.values(await standingFoundationsOf(folder)).every(Boolean);

/** Whether the person has picked the start page: before that no foundation is the product's own. */
export const isStartPagePicked = (folder) => existsSync(join(folder, pageFilesOf(START_PAGE_ID).page));

/** The guide step a product folder is at, from its questions, its logo and its start page. */
export async function stepOf(folder) {
  const questions = await readJson(join(folder, 'start', 'questions.json'));
  const start = await readdir(join(folder, 'start')).catch(() => null);
  const after = stepAfter({
    isDrawn: isStartPageDrawn(folder),
    hasStarted: !!start?.some((file) => file === 'direction.json' || logoRoundNumberOf(file) !== null),
    logo: existsSync(join(logoFolderOf(folder), 'logo.json')),
  });

  if (after === 'startseite' && !isStartPageDrawn(folder) && (await isAskingBesideOwnLogo(folder, questions)))
    return questions.step;

  // The questions file still names a later step once a pick is taken back.
  return after ?? questions?.step ?? (start ? 'start' : null);
}

export const ROUNDS_KEY_OF_STEP = {
  farben: 'colorRounds',
  schrift: 'typographyRounds',
  abstaende: 'spacingRounds',
  icons: 'iconRounds',
  logo: 'logoRounds',
  startseite: 'layoutRounds',
};

const settledRoundsOf = (stored, component) =>
  [
    ...Object.entries(settledAtOf(stored)),
    ...Object.entries(takenOf(stored)).flatMap(([key, numbers]) => numbers.map((number) => [key, number])),
  ].map(([key, number]) =>
    key.startsWith('new:')
      ? { kind: 'new', targetId: NEW_SECTIONS, number }
      : { kind: roundKindOf({ component }), targetId: key, number },
  );

/** `round` of the start page with its alternatives shown inside page `pageId`. */
const roundOnPageOf = (round, pageId) => ({
  ...round,
  ownerId: START_PAGE_ID,
  alternatives: round.alternatives.map((alternative) =>
    alternative.component ? { ...alternative, component: { ...alternative.component, pageId } } : alternative,
  ),
});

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
    ...(['section', 'new', 'component'].includes(target.kind)
      ? state.sectionRounds
          .filter((round) => round.section === target.id && roundKindOf(round) === target.kind)
          .map((round) => round.number)
      : (state[ROUNDS_KEY_OF_STEP[of]] ?? []).map((round) => round.number)),
    ...state.settled
      .filter((round) => round.kind === target.kind && round.targetId === target.id)
      .map((round) => round.number),
  );

const lastValidPages = new Map();

/** The page to show for a page folder (the product folder for the start page): the parsed page, else the last valid one Studio saw there while its file stands (null when none). */
export const shownPageOf = (folder, page, isThere) => {
  if (page) lastValidPages.set(folder, page);
  else if (!isThere) lastValidPages.delete(folder);

  return page ?? lastValidPages.get(folder) ?? null;
};

const brokenComponentOf = (file, sentence, reason) => ({
  file,
  unknownElements: [],
  error: sentence,
  refusals: [`${sentence} Grund: ${reason.replace(/\s+/gu, ' ').trim()}`],
});

const freeDesignComponentOf = async (
  dir,
  id,
  html,
  names,
  root,
  { split = false, body = null, inRound = false, files: given = {}, parsed = parsedOnce(html, `${id}.html`) } = {},
) => {
  const { freeDesignFilesOf, scaffoldDesignComponent } = await import('./design-component.mjs');
  const { designRefusalsOf, loadsForeignPicture } = await import('./design-refusals.mjs');
  const { bausteineIn, scaffoldBausteine } = await import('./bausteine.mjs');
  const { sourceRefusalsIn } = await import('./source-refusals.mjs');
  const bausteine = split ? bausteineIn(root, basename(root)) : [];
  const files = { ...freeDesignFilesOf(id), ...given };
  const sourceRefusals = () => (inRound ? sourceRefusalsIn(join(dir, files.source), root) : []);
  if (parsed.errors?.length) {
    const broken = brokenComponentOf(
      join(dir, files.source),
      'Die Vorlage ist fehlerhaft: ein Tag oder eine Klammer passt nicht.',
      parsed.errors.map(String).join('\n'),
    );

    return { ...broken, refusals: [...broken.refusals, ...sourceRefusals()], blocksPick: true };
  }
  const templateRefusals = [
    ...designRefusalsOf(html, `${id}.html`, {
      bausteine: split ? bausteine : null,
    }),
    ...scaffoldBausteine(html, bausteine, { root }),
  ];
  const read = scaffoldDesignComponent(dir, names, { root, files, bausteine, body });
  const refusedSource = sourceRefusals();
  const refusals = [...templateRefusals, ...refusedSource];
  if (read.error) {
    const missing = (read.missingSets ?? [])
      .map(({ id: set, place }) => ` Der Datensatz "${set}" fehlt (${place}).`)
      .join('');

    const broken = brokenComponentOf(
      join(dir, files.source),
      `Studio kann diese Seite nicht aufbauen.${missing}`,
      read.error,
    );
    broken.refusals.push(...refusals);

    // A further page is split by its own data loops, so a pick of it fails where a start page pick still works.
    return missing ? { ...broken, blocksFurtherPick: true } : broken;
  }

  return {
    file: join(dir, files.source),
    unknownElements: read.unknownElements,
    ...(refusals.length ? { error: refusals.join('\n'), refusals } : {}),
    ...(inRound && refusals.length && !refusedSource.length && !loadsForeignPicture(html, `${id}.html`)
      ? { draws: true }
      : {}),
  };
};

const withDesignComponentsOf = (round, roundFiles) => ({
  ...round,
  variants: round.variants.map((variant) => {
    const component = roundFiles.find((file) => file.id === variant.id)?.component;

    return component && variant.page ? { ...variant, page: { ...variant.page, component } } : variant;
  }),
});

/** `round` of the split page `page` with the `component` that shows each alternative inside the page. */
const withSectionPreviewsOf = async (round, { folder, pageId, roundDir, page, contentAt }) => {
  const { scaffoldComponentPreview, scaffoldSectionPreview } = await import('./section-preview.mjs');
  const product = basename(folder);

  return {
    ...round,
    alternatives: round.alternatives.map((alternative) => {
      if (alternative.place) return alternative;
      const { standsAfter, ...component } = (round.component ? scaffoldComponentPreview : scaffoldSectionPreview)({
        folder,
        product,
        pageId,
        roundDir,
        page,
        contentAt,
        round,
        alternative,
      });

      return {
        ...alternative,
        ...(standsAfter === undefined ? {} : { section: { ...alternative.section, standsAfter } }),
        component,
      };
    }),
  };
};

const labelIn = (text) => {
  try {
    const name = JSON.parse(text)?.name;

    return typeof name === 'string' ? name.trim() : '';
  } catch {
    return '';
  }
};

/** `round` of a split page with a frame for each alternative of `broken` (`{ id, text, lines }`): marked `unreadable`, its `lines` as the error the canvas shows. `round` is null when no alternative can be read. */
const withUnreadableOf = (round, broken, { section, number, after, component, pageId, folder, roundDir }) => {
  if (!broken.length) return round;
  const stubs = broken.map(({ id, text, lines }) => {
    const name = labelIn(text) || id;

    return {
      id,
      name,
      why: '',
      recommended: recommendsIn(text),
      unreadable: true,
      section: { name },
      free: { html: '', css: '' },
      component: {
        file: join(folder, roundDir, `${id}${component ? `.${pageId}` : ''}.page.component.ts`),
        unknownElements: [],
        error: lines.join('\n'),
      },
    };
  });
  const alternatives = [...(round?.alternatives ?? []), ...stubs].sort((a, b) => a.id.localeCompare(b.id));

  return {
    ...(round ?? {
      section,
      replace: false,
      ...(after ? { after: true } : {}),
      ...(component ? { component: true } : {}),
      number,
      note: '',
      replies: [],
    }),
    files: alternatives.length,
    alternatives,
  };
};

/** Call it after `drawComponentsIn`: before that no component has the drawing an alternative is placed in. */
const drawAlternativesIn = async (folder, pages) => {
  const { scaffoldDrawingPreview } = await import('./section-preview.mjs');
  for (const { page, sectionRounds } of pages)
    for (const { component, section, number, alternatives } of sectionRounds) {
      const drawing = component && page.components?.find(({ id }) => id === section)?.drawings?.[0];
      if (!drawing) continue;
      const roundDir = `${componentRoundsOf(section).dir}/${section}-round-${number}`;
      for (const alternative of alternatives) {
        if (!alternative.component || alternative.unreadable) continue;
        const file = scaffoldDrawingPreview({ folder, section, roundDir, id: alternative.id, drawing });
        alternative.drawn = { ...alternative.component, file, ...(drawing.row && { row: drawing.row }) };
      }
    }
};

/** The alternatives of split pages in `sectionRounds` as `{ id, page }`, each page the alternative's own free html and data sets. */
const splitAlternativesOf = (sectionRounds) =>
  sectionRounds.flatMap((round) =>
    round.alternatives
      .filter(({ place }) => !place)
      .map(({ id, name, free, component }) => ({
        id,
        name,
        number: `${roundKindOf(round)}:${round.section}:${round.number}`,
        page: { free, component },
      })),
  );

/** The frame sections of a split start page; none while Angular cannot parse it: its component names the error. */
const splitFrameIdsOf = async (html) => {
  const { frameIdsOf } = await import('./further-page.mjs');
  try {
    return frameIdsOf(html);
  } catch {
    return [];
  }
};

export const pageFolderNamesOf = async (folder) =>
  (await readdir(join(folder, 'pages'), { withFileTypes: true }).catch(() => []))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

const parserInto =
  (errors) =>
  async (path, label, known, parse = known) => {
    const text = typeof known === 'string' || known === null ? known : await readText(path);
    if (text === null) return null;
    try {
      return parse(text);
    } catch (error) {
      errors.push(`${label} ist ungültig: ${error.message}`);
      return null;
    }
  };

const writtenSourcesOf = async (folder, { errors, quietErrors, skipsOldRounds = false, roundBase = null }) => {
  const parsed = parserInto(errors);
  /** The data a variant or alternative brings along (see `roundDataOf`); what cannot be read is reported and left out. */
  const ownSetsOf = async (roundDir, id) => {
    const file = `${roundDir}/data/${id}.json`;
    const own = roundDataOf(await readText(join(folder, file)), await (roundBase ??= readRoundBase(folder)));
    const lines = own.errors.map((line) => `${file} ist ungültig: ${line}`);
    errors.push(...lines);
    quietErrors.push(...lines);

    return own;
  };
  const withFrameSets = async (component, { roundDir, id, html, source, isShared, setsReader }, roundData) => {
    if (!roundData.dataSets.length) return component;
    const { frameSetsOf } = await import('./round-sets.mjs');
    const variant = { ...component, dataSets: roundData.dataSets, ...(setsReader && { setsReader }) };
    const file = join(folder, roundDir, `${id}.html`);
    try {
      const sets = await frameSetsOf(folder, {
        file,
        html,
        source: source === undefined ? await readText(join(folder, roundDir, `${id}.component.ts`)) : source,
        isShared,
        base: await roundBase,
        roundData,
      });

      return { ...variant, ...sets };
    } catch {
      return { ...variant, frameData: { rows: dataRowsOf(roundData.dataSets), renamed: null } };
    }
  };
  const clashLinesOf = (clashing, roundDir, id) =>
    clashing.map(
      (set) =>
        `Der Datensatz "${set}" in ${roundDir}/data/${id}.json hat die id eines anderen Datensatzes, den ein gemeinsamer Teil dieser Seite liest: gib ihm eine neue id.`,
    );
  /** `shown` are those of the `clashes` that keep the frame from being drawn. */
  const withClashes = (component, clashes, shown = clashes) => {
    if (!clashes.length) return component;
    const error = component.error ?? shown.join('\n');

    return {
      ...component,
      ...(shown.length && { draws: false }),
      ...(error && { error }),
      refusals: [...(component.refusals ?? []), ...clashes],
    };
  };
  /** The frame of a variant or alternative shows it in the first of the drawings it brings along. */
  const withDrawing = async (component, { roundDir, id, parts }) => {
    const { pageDrawingsIn, roundDrawingsFileOf } = await import('./page-drawings.mjs');
    const file = roundDrawingsFileOf(roundDir, id);
    const { drawings, errors: unread } = pageDrawingsIn(folder, file, { parts });
    const linesOf = (list) =>
      [...unread, ...list.flatMap(({ error }) => error ?? [])].map((reason) => `${file} ist ungültig: ${reason}`);
    const drawn = drawings.length ? { ...component, condition: drawings[0].condition } : component;

    return withClashes(drawn, linesOf(drawings), linesOf(drawings.slice(0, 1)));
  };
  /** A page variant stands without a drawing Studio cannot read, which only its look names. */
  const withPageDrawing = async (component, { roundDir, id }) => {
    const { pageDrawingsIn, roundDrawingsFileOf } = await import('./page-drawings.mjs');
    const { drawings } = pageDrawingsIn(folder, roundDrawingsFileOf(roundDir, id));
    const shown = drawings.find(({ error }) => !error);

    return shown ? { ...component, condition: shown.condition } : component;
  };
  const withAlternativeSetsOf = async (round, roundDir) => {
    const alternatives = await Promise.all(
      round.alternatives.map(async (alternative) => {
        if (alternative.place) return alternative;
        const { className, ...component } = alternative.component;
        const { id, free } = alternative;
        const sets = await ownSetsOf(roundDir, id);

        return {
          ...alternative,
          component: await withDrawing(
            await withFrameSets(
              component,
              { roundDir, id, html: free.html, isShared: round.after, setsReader: className },
              sets,
            ),
            { roundDir, id, parts: [round.section, alternative.section?.id] },
          ),
        };
      }),
    );

    return { ...round, alternatives };
  };
  const framedVariantOf = async (roundDir, { id, html, css, source, start: framedBy, names }) => {
    const { writeFramedVariant } = await import('./further-files.mjs');
    const content = { html, css };
    try {
      const page = writeFramedVariant(folder, { roundDir, id, html, css, source, start: framedBy });
      const component = await freeDesignComponentOf(
        join(folder, roundDir),
        `${id}.page`,
        page.html,
        [...names, 'page'],
        folder,
        { split: true, body: page.source },
      );
      const sets = await ownSetsOf(roundDir, id);
      const { clashingSetsOf } = await import('./round-sets.mjs');
      const clashing = clashingSetsOf(await roundBase, { page, content: { html, source }, sets: sets.sets });

      return {
        content,
        html: page.html,
        css: page.css,
        component: await withPageDrawing(
          await withFrameSets(
            withClashes(component, clashLinesOf(clashing, roundDir, id)),
            { roundDir, id, html, source },
            sets,
          ),
          {
            roundDir,
            id,
          },
        ),
      };
    } catch (error) {
      return { content, error: error.message };
    }
  };
  const aliasedFileIn = async (roundDir, id, framed) => {
    const root = await realpath(folder).catch(() => folder);
    const files = [`${id}.json`, `${id}.html`, `${id}.css`, ...(framed ? [`${id}.component.ts`] : [])];
    for (const name of files) {
      const real = await realpath(join(folder, roundDir, name)).catch(() => null);
      if (real !== null && real !== join(root, roundDir, name)) return name;
    }

    return null;
  };
  const roundFilesOf = async (
    roundDir,
    { split = false, incomplete = [], start: framedBy = null, layout = null } = {},
  ) => {
    const roundFiles = [];
    for (const file of (await readdir(join(folder, roundDir)).catch(() => [])).sort()) {
      const id = roundFileIdOf(file);
      const aliased = id === null ? null : await aliasedFileIn(roundDir, id, Boolean(framedBy));
      if (aliased) {
        const line = `${roundDir}/${aliased} liegt hinter einem Symlink`;
        errors.push(line);
        quietErrors.push(line);
        if (split) incomplete.push({ id, lines: [line] });
        continue;
      }
      const text = id === null ? null : await readText(join(folder, roundDir, file));
      if (text === null) continue;
      const html = await readText(join(folder, roundDir, `${id}.html`));
      const drawn = layout ? await variantFilesOf(folder, { ...layout, id, html }) : null;
      const css = drawn?.css ?? (await drawnCssOf(join(folder, roundDir), id));
      if (split && !html?.trim() && isPlaceChange(text)) {
        roundFiles.push({ id, text, html: null, css: '' });
        continue;
      }
      const mayBeEmpty = split && isDirectRound([{ text }]);
      if (html === null || (html.trim() === '' && !mayBeEmpty)) {
        const missing = `${id}.html ist ungültig: Die HTML-Datei fehlt oder ist leer`;
        errors.push(`${roundDir}/${missing}`);
        quietErrors.push(`${roundDir}/${missing}`);
        incomplete.push({ id, text, lines: [missing] });
        continue;
      }
      if (split) {
        roundFiles.push({ id, text, html, css });
        continue;
      }
      const names = [basename(folder), basename(dirname(roundDir)), basename(roundDir), id];
      if (framedBy) {
        roundFiles.push({
          id,
          text,
          ...(await framedVariantOf(roundDir, {
            id,
            html,
            css,
            source: drawn?.source ?? null,
            start: framedBy,
            names,
          })),
        });
        continue;
      }
      const { isCut = false, isPageCss = false, isPageClass = false, source = null } = drawn ?? {};
      if (isPageCss)
        (await import('./further-files.mjs')).writeGenerated(join(folder, roundDir), `${id}.page`, { css });
      const component = await freeDesignComponentOf(join(folder, roundDir), id, html, names, folder, {
        inRound: !isPageClass,
        split: isCut,
        body: isPageClass ? source : null,
        files: {
          ...(isPageCss ? { style: `${id}.page.css` } : {}),
          ...(isPageClass ? { source: `${id}.page.component.ts` } : {}),
        },
      });
      roundFiles.push({
        id,
        text,
        html,
        css,
        component: await withPageDrawing(
          await withFrameSets(component, { roundDir, id, html, source }, await ownSetsOf(roundDir, id)),
          { roundDir, id },
        ),
      });
    }

    return roundFiles;
  };
  const variantErrorsOf = (roundDir, { round, errors: fileErrors }) => {
    const lines = fileErrors.map(({ id, message }) => `${roundDir}/${id}.json ist ungültig: ${message}`);
    errors.push(...lines);
    if (round) quietErrors.push(...lines);
  };
  const pages = [];
  const sdkPreviews = new Set();
  for (const id of pageIdsOf(await pageFolderNamesOf(folder))) {
    const files = pageFilesOf(id);
    const { html, css, pageText } =
      id === START_PAGE_ID ? await startPageFilesIn(folder, files) : { html: null, css: null, pageText: undefined };
    const stored = await readJson(join(folder, files.page));
    const startPage = pages.find((candidate) => candidate.id === START_PAGE_ID)?.page;
    const isGenerated = id !== START_PAGE_ID && stored?.free === true && stored.split === true;
    const generator = isGenerated ? await import('./further-files.mjs') : null;
    let generated = null;
    const furtherOf = (text) => {
      if (!startPage?.split) throw new Error(NOT_SPLIT_REFUSAL);
      const next = generator.generatedPageOf(folder, id, startPage.free);
      const read = pageOf(text, { id, ...next });
      generator.writeGeneratedPage(folder, id, next);
      generated = next;

      return read;
    };
    const page = shownPageOf(
      id === START_PAGE_ID ? folder : join(folder, files.dir),
      await parsed(join(folder, files.page), isGenerated ? files.dir : files.page, pageText, (text) =>
        generator ? furtherOf(text) : pageOf(text, { id, html: html ?? undefined, css: css ?? '' }),
      ),
      existsSync(join(folder, files.page)),
    );
    if (!page) continue;
    const drawnHtml = generated?.html ?? html;
    const parsedTemplate = drawnHtml === null ? undefined : parsedOnce(drawnHtml, files.html);
    if (drawnHtml !== null) {
      const { freePageNamesOf } = await import('./design-component.mjs');
      const component = await freeDesignComponentOf(
        join(folder, files.dir),
        'page',
        drawnHtml,
        freePageNamesOf(basename(folder), id),
        folder,
        { split: stored?.split === true, body: generated?.source ?? null, parsed: parsedTemplate },
      );
      page.component = component;
      for (const reason of component.refusals ?? []) {
        const line = `${files.dir}/page.html ist ungültig: ${reason}`;
        errors.push(line);
        quietErrors.push(line);
      }
    }
    if (page.component) {
      const { pageDrawingsFileOf, pageDrawingsOf } = await import('./page-drawings.mjs');
      const { drawings, errors: unread } = pageDrawingsOf(folder, id);
      if (drawings.length) page.drawings = drawings;
      const refusals = [...unread, ...drawings.flatMap(({ error }) => error ?? [])];
      const lines = refusals.map((reason) => `${pageDrawingsFileOf(id)} ist ungültig: ${reason}`);
      errors.push(...lines);
      quietErrors.push(...lines);
    }
    if (page.free) {
      const { sectionPartsIn, splitPartsIn } = await import('./bausteine.mjs');
      const { components, sdkParts } = splitPartsIn(folder, id, page.free.html, {
        split: page.split === true,
        nodes: drawnHtml === page.free.html ? parsedTemplate?.nodes : undefined,
        sdkPreviews,
      });
      if (page.split) {
        page.components = components;
        page.sectionParts = sectionPartsIn(folder, id, { sections: page.sections, html: page.free.html });
      }
      if (sdkParts.length) page.sdkParts = sdkParts;
    }
    const inFrame = isGenerated ? (await import('./further-page.mjs')).frameIdsOf(startPage?.free?.html ?? '') : [];
    const sectionRounds = [];
    const settled = [];
    const owners = [{ dir: files.dir, changes: files.changes }];
    for (const { id: component } of page.components ?? []) owners.push({ ...componentRoundsOf(component), component });
    for (const owner of owners) {
      const changes = await readJson(join(folder, owner.changes));
      const settledAt = settledAtOf(changes);
      settled.push(...settledRoundsOf(changes, Boolean(owner.component)));
      for (const dir of await readdir(join(folder, owner.dir)).catch(() => [])) {
        const after = owner.component ? null : newSectionRoundDirOf(dir);
        const of = after ?? sectionRoundDirOf(dir);
        if (!of) continue;
        if (isSettledIn(changes, { ...of, after: Boolean(after) })) continue;
        if (!page.split) continue;
        if (owner.component && of.section !== owner.component) continue;
        if (!owner.component && !after && !page.sections.some(({ id }) => id === of.section)) continue;
        const roundDir = `${owner.dir}/${dir}`;
        const target = { ...of, after: Boolean(after), component: Boolean(owner.component) };
        let round = null;
        try {
          if (!owner.component && !after && inFrame.includes(of.section)) {
            throw new Error(`Abschnitt "${of.section}" gehört zum Rahmen, seine Runde steht in ${PAGE_DIR}/`);
          }
          const drawnIncomplete = [];
          const drawnFiles = await roundFilesOf(roundDir, { split: true, incomplete: drawnIncomplete });
          const isOpen = ({ text }) => !after || !isSettledProposal(settledAt, { number: of.number, text });
          const roundFiles = drawnFiles.filter(isOpen);
          const incomplete = drawnIncomplete.filter(isOpen);
          if (after && !roundFiles.length && !incomplete.length) continue;
          const read = sectionRoundOf(roundFiles, {
            ...target,
            page,
            file: files.page,
            gone: goneOf(changes),
          });
          round = read.round
            ? await withAlternativeSetsOf(
                await withSectionPreviewsOf(read.round, {
                  folder,
                  pageId: id,
                  roundDir,
                  page,
                  contentAt: generated?.contentAt,
                }),
                roundDir,
              )
            : read.round;
          const refused = read.errors.map(({ id: brokenId, message }) => ({
            id: brokenId,
            text: roundFiles.find((file) => file.id === brokenId)?.text,
            lines: [`${brokenId}.json ist ungültig: ${message}`],
          }));
          round = withUnreadableOf(round, [...incomplete, ...refused], { ...target, pageId: id, folder, roundDir });
          if (round && !after && !round.replace && isDirectRound([...roundFiles, ...incomplete])) round.direct = true;
          variantErrorsOf(roundDir, read);
        } catch (error) {
          errors.push(`${roundDir} ist ungültig: ${error.message}`);
        }
        if (round) sectionRounds.push(round);
      }
    }
    const placing = sectionRounds.filter(({ alternatives }) => alternatives.some(({ place }) => place));
    if (placing.length) {
      const { placesPlanOf } = await import('./split-moves.mjs');
      const plan = placesPlanOf(folder, {
        pageId: id,
        places: placing.map(({ section, alternatives }) => ({
          section,
          ...alternatives.find(({ place }) => place).place,
        })),
        frame: inFrame,
      });
      for (const round of placing) {
        const reason = plan.errors.get(round.section);
        round.placeAt = plan.order.indexOf(round.section);
        for (const alternative of reason ? round.alternatives : []) {
          const line = `${files.dir}/${round.section}-round-${round.number}/${alternative.id}.json ist ungültig: ${reason}`;
          alternative.unreadable = true;
          errors.push(line);
          quietErrors.push(line);
        }
      }
    }
    pages.push({
      id,
      name: page.name,
      page,
      sectionRounds: sectionRounds.sort((a, b) => a.section.localeCompare(b.section) || a.number - b.number),
      settled,
    });
  }
  const components = pages.flatMap(({ page }) => [...(page.components ?? []), ...(page.sectionParts ?? [])]);
  if (components.length) {
    const lines = (await import('./bausteine.mjs')).drawComponentsIn(folder, components);
    await drawAlternativesIn(folder, pages);
    errors.push(...lines);
    quietErrors.push(...lines);
  }
  const sdkParts = pages.flatMap(({ page }) => page.sdkParts ?? []);
  if (sdkParts.length || existsSync(join(folder, SDK_DRAWINGS_DIR)))
    (await import('./sdk-drawings.mjs')).drawSdkPartsIn(folder, sdkParts, { isPartial: errors.length > 0 });
  const skippedUpTo = skipsOldRounds
    ? (adoptedUpToOf(await readJson(join(folder, 'start', 'adopted.json'))).startseite ?? 0)
    : 0;
  const hasFoundations = await hasFoundationsOf(folder);
  const layoutRoundsOf = async (id, start = null) => {
    const files = pageFilesOf(id);
    const rounds = [];
    for (const dir of await readdir(join(folder, files.dir)).catch(() => [])) {
      const number = layoutRoundNumberOf(dir);
      if (number === null || (id === START_PAGE_ID && number <= skippedUpTo)) continue;
      const roundDir = `${files.dir}/${dir}`;
      if (id !== START_PAGE_ID && !start) {
        errors.push(`${roundDir} ist ungültig: ${NOT_SPLIT_REFUSAL}`);
        continue;
      }
      const leftOut = [];
      const layout = { pageId: id, round: number };
      const roundFiles = await roundFilesOf(roundDir, { start, layout, incomplete: leftOut });
      const read = layoutRoundOf(roundFiles, number, { hasFoundations, leftOut });
      variantErrorsOf(roundDir, read);
      if (read.round) rounds.push(withDesignComponentsOf(read.round, roundFiles));
    }

    return rounds.sort((a, b) => a.number - b.number);
  };
  const startRounds = await layoutRoundsOf(START_PAGE_ID);
  const splitStartPage = pages.find(({ id, page }) => id === START_PAGE_ID && page.split)?.page;
  const furtherRounds = new Map();
  for (const id of pageIdsOf(await pageFolderNamesOf(folder)))
    if (id !== START_PAGE_ID) furtherRounds.set(id, await layoutRoundsOf(id, splitStartPage?.free));

  return { pages, startRounds, furtherRounds };
};

/** An old layout round of the start page depends on its own folder and the ids of the data sets only: `setsChange` says that those ids may differ now. */
export const writeSources = async (folder, { setsChange }) => {
  await writtenSourcesOf(folder, { errors: [], quietErrors: [], skipsOldRounds: !setsChange });
};

const productReadOf = async (folder) => {
  await takeUsedPasted(folder);
  const start = join(folder, 'start');
  const files = await readdir(start).catch(() => []);
  const colorRounds = [];
  const typographyRounds = [];
  const spacingRounds = [];
  const iconRounds = [];
  const logoRounds = [];
  const errors = [];
  const quietErrors = [];
  const parsed = parserInto(errors);
  const adoptedUpTo = adoptedUpToOf(await readJson(join(start, 'adopted.json')));
  const adopted = await parsed(join(start, 'direction.json'), 'start/direction.json', adoptedDirectionOf);
  for (const file of files) {
    const colorNumber = colorRoundNumberOf(file);
    const typographyNumber = typographyRoundNumberOf(file);
    const spacingNumber = spacingRoundNumberOf(file);
    const iconsNumber = iconsRoundNumberOf(file);
    const logoNumber = logoRoundNumberOf(file);
    if (colorNumber !== null) {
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
  const base = await baseOf(dirname(folder), basename(folder));
  const themesText = base === 'sdk' ? await readText(join(folder, THEMES_FILE)) : null;
  const hasColors = base !== 'sdk' || themesText !== null;
  const colors = hasColors
    ? await parsed(join(colorsFolderOf(folder), 'colors.json'), 'foundations/colors/colors.json', (text) =>
        adoptedPaletteOf(text, themesText),
      )
    : null;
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
  const dataErrors = [];
  const roundBase = readRoundBase(folder, dataErrors);
  const { pages, startRounds, furtherRounds } = await writtenSourcesOf(folder, { errors, quietErrors, roundBase });
  const placed = pages.filter(({ page }) => page.split).flatMap(({ page }) => page.components);
  for (const component of placed)
    component.pages = [...new Set(placed.filter(({ id }) => id === component.id).flatMap((same) => same.pages))];
  const splitStartPage = pages.find(({ id, page }) => id === START_PAGE_ID && page.split)?.page;
  const startPageEntry = pages.find((candidate) => candidate.id === START_PAGE_ID);
  const frameSectionIds = new Set(splitStartPage ? await splitFrameIdsOf(splitStartPage.free.html) : []);
  const { dataSets } = await roundBase;
  errors.push(...dataErrors);
  const { pagesWithBausteine } = await import('./bausteine.mjs');
  const readPages = pagesWithBausteine(folder, pages);
  const iconSvgs = await iconSvgsOf(folder, [...iconRounds, ...startRounds.map(lookIconsOf)], icons, errors);
  const byNumber = (a, b) => a.number - b.number;
  const logoSvgs = {};
  const drawn = async (path, label, key, required = true) => {
    const source = await readText(path);
    if (source === null) return required && errors.push(`${label} fehlt`);
    try {
      logoSvgs[key] = logo?.own && key === 'adopted' ? cleanSvgOf(source) : await logoSvgOf(source);
    } catch (error) {
      errors.push(`${label} ist ungültig: ${error.message}`);
    }
  };
  for (const round of logoRounds) {
    for (const choice of round.logos) {
      const key = `${round.number}:${choice.id}`;
      const file = logoFileOf(round.number, choice.id);
      await drawn(join(start, file), `start/${file}`, key);
      // Rounds up to the adopted one are never changed again, so one without a small drawing is left as it is.
      const isOpen = round.number > (adoptedUpTo.logo ?? 0);
      for (const drawing of LOGO_DRAWINGS) {
        const further = logoFileOf(round.number, choice.id, drawing);
        const required = drawing === 'small' && isOpen;
        await drawn(join(start, further), `start/${further}`, `${key}:${drawing}`, required);
      }
    }
  }
  if (logo) {
    await drawn(join(folder, 'assets', logo.file), `assets/${logo.file}`, 'adopted');
    for (const drawing of LOGO_DRAWINGS.filter((one) => logo[one])) {
      await drawn(join(folder, 'assets', logo[drawing]), `assets/${logo[drawing]}`, `adopted:${drawing}`);
    }
  }

  const brief = await readJson(join(start, 'brief.json'));
  const imageRecord = await parsed(join(folder, IMAGES_FILE), IMAGES_FILE, imageRecordOf);
  const images = imagesOf(readPages, imageRecord ?? {}, dataRowsOf(dataSets));
  const isDrawn = isStartPageDrawn(folder);
  const isAsking =
    !isDrawn && (await isAskingBesideOwnLogo(folder, await readJson(join(start, 'questions.json')).catch(() => null)));
  const { comments } = await readComments(folder);
  const readErrors = [...errors];

  return async ({ pageId: requestedPageId = null, knownPageIds = null, startedPages = [] } = {}) => {
    const errors = [...readErrors];
    const pendingPages = [];
    const newRoundsOf = new Map();
    for (const [id, rounds] of furtherRounds) {
      const own = await readJson(join(folder, pageFilesOf(id).page));
      if (!splitStartPage) continue;
      const dropped = (await readJson(join(folder, pageFilesOf(id).changes)))?.dropped ?? 0;
      const open = rounds.filter(({ number }) => number > Math.max(own?.round ?? 0, dropped));
      newRoundsOf.set(id, open);
      if (!own && open.length) pendingPages.push({ id, name: open.at(-1).name, rounds: open });
    }
    for (const { id, name } of splitStartPage ? startedPages : []) {
      if ([...pages, ...pendingPages].some((candidate) => candidate.id === id)) continue;
      newRoundsOf.set(id, []);
      pendingPages.push({ id, name, rounds: [] });
    }
    const listedIds = pageIdsOf([...pages, ...pendingPages].map((candidate) => candidate.id));
    const listedPages = listedIds.map(
      (id) =>
        pages.find((candidate) => candidate.id === id) ?? { ...pendingPages.find((c) => c.id === id), page: null },
    );
    const pageId = nextShownPageIdOf(listedPages, requestedPageId, knownPageIds);
    const pendingShown = pendingPages.find((candidate) => candidate.id === pageId) ?? null;
    const shownRounds = pendingShown?.rounds ?? newRoundsOf.get(pageId) ?? startRounds;
    const shownPage = pages.find((candidate) => candidate.id === pageId) ?? null;
    const page = shownPage?.page ?? null;
    const fromFrame = pageId === START_PAGE_ID ? [] : (startPageEntry?.sectionRounds ?? []);
    const sectionRounds = [
      ...(shownPage?.sectionRounds ?? []),
      ...fromFrame
        .filter((round) => roundKindOf(round) === 'section' && frameSectionIds.has(round.section))
        .map((round) => roundOnPageOf(round, pageId)),
    ];
    const isOnFrame = (round) => roundKindOf(round) === 'section' && frameSectionIds.has(round.section);
    const pageRoundsOf = (id) =>
      newRoundsOf.get(id) ??
      (id === START_PAGE_ID ? startRounds.filter(({ number }) => number > (adoptedUpTo.startseite ?? 0)) : []);
    const allOpenRoundsOf = (id) => [
      ...pageRoundsOf(id).map(({ number, variants }) => ({ kind: 'page', targetId: id, number, drawn: variants })),
      ...[
        ...(pages.find((candidate) => candidate.id === id)?.sectionRounds ?? []),
        ...(id === START_PAGE_ID ? [] : (startPageEntry?.sectionRounds ?? []).filter(isOnFrame)),
      ]
        .filter(({ open, direct }) => !open && !direct)
        .map((round) => ({
          kind: roundKindOf(round),
          targetId: round.section,
          number: round.number,
          drawn: round.alternatives,
          isShared: isOnFrame(round),
        })),
    ];
    const roundsOfPage = (id) => {
      const allOpenRounds = allOpenRoundsOf(id).map(({ drawn, isShared, ...round }) => ({
        ...round,
        count: drawn.filter(({ drawing }) => !drawing).length,
        ...(isShared ? { isShared } : {}),
      }));

      return { openRounds: newestRoundsOf(allOpenRounds), allOpenRounds };
    };
    const settled = [
      ...(shownPage?.settled ?? []),
      ...(pageId === START_PAGE_ID
        ? []
        : (startPageEntry?.settled ?? []).filter(
            (entry) => entry.kind === 'section' && frameSectionIds.has(entry.targetId),
          )),
    ];
    const splitAlternatives = splitAlternativesOf(sectionRounds);
    const roundImages = roundImagesOf(
      {
        layoutRounds: [
          ...shownRounds,
          ...splitAlternatives.map(({ number, ...variant }) => ({
            number,
            variants: pagesWithBausteine(folder, [variant], { split: true }),
          })),
        ],
      },
      imageRecord ?? {},
      dataRowsOf(dataSets),
      images,
    );
    const { sources, previews: imageUrls } = await imageAssetsOf(
      folder,
      imageRecord ?? {},
      [...images, ...roundImages],
      errors,
    );

    return {
      step: isAsking ? null : stepAfter({ isDrawn, hasStarted: !!adopted || logoRounds.length > 0, logo }),
      colorRounds: colorRounds.sort(byNumber),
      typographyRounds: typographyRounds.sort(byNumber),
      spacingRounds: spacingRounds.sort(byNumber),
      iconRounds: iconRounds.sort(byNumber),
      logoRounds: logoRounds.sort(byNumber),
      layoutRounds: shownRounds,
      adopted,
      colors,
      typography,
      spacing,
      icons,
      iconSvgs,
      logo,
      logoSvgs,
      page,
      pageId,
      pages: listedPages.map(({ id, name, page: pageOfId }) => ({
        id,
        name,
        page: pageOfId,
        ...roundsOfPage(id),
      })),
      openWishes: openWishesOf(brief),
      principles: principlesOf(brief),
      sectionRounds,
      frameSectionIds: [...frameSectionIds],
      directPages: pages.filter((one) => one.sectionRounds.some(({ direct }) => direct)).map(({ id }) => id),
      base,
      images: images.map((image) => ({ ...image, file: imageUrls[image.id] ? image.file : null })),
      imageIds: [...images, ...roundImages].map(({ id }) => id),
      imageUrls,
      designImageUrls: sources,
      dataSets: dataSetsOf(readPages, dataSets, errors),
      dataRows: dataRowsOf(dataSets),
      settled,
      comments,
      adoptedUpTo: newRoundsOf.has(pageId) ? { ...adoptedUpTo, startseite: 0 } : adoptedUpTo,
      errors: [...new Set(errors)],
      quietErrors: [...new Set(quietErrors)],
    };
  };
};

/** The state Studio shows for a product folder. Every page under `pages/` is read and checked; `pageId` asks for the page to show, and with `knownPageIds` (the page ids listed before) a page that newly appeared is shown instead. `startedPages` (`{ id, name }`) lists further pages being drawn that have no file yet. `onRead` gets the function that gives the state of any page from the same read. */
export async function startStateOf(folder, { onRead = () => undefined, ...options } = {}) {
  const stateFor = await productReadOf(folder);
  onRead(stateFor);

  return stateFor(options);
}
