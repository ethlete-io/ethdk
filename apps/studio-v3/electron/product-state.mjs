import { JSDOM } from 'jsdom';
import { existsSync } from 'node:fs';
import { readdir, readFile, realpath } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { readComments } from './comments.mjs';
import { adoptedPaletteOf, colorRoundNumberOf, paletteRoundOf } from './colors.mjs';
import { adoptedDirectionOf, directionRoundOf, roundNumberOf } from './directions.mjs';
import { dataRowsOf, dataSetsOf, readDataSets } from './data-sets.mjs';
import {
  componentsIn,
  componentUsesIn,
  composedFilesOf,
  ELEMENT_MARK,
  elementsIn,
  USE_MARK,
} from './composed-page.mjs';
import { COMPONENTS_DIR, ELEMENTS_DIR, startPageFilesIn } from './page-files.mjs';
import { freeAssetUrlsOf, IMAGES_FILE, imageAssetsOf, imageRecordOf, imagesOf, roundImagesOf } from './images.mjs';
import { adoptedIconsOf, iconRoundOf, iconsRoundNumberOf, iconSvgsOf } from './icons.mjs';
import { adoptedLogoOf, logoFileOf, logoRoundNumberOf, logoRoundOf, logoSvgOf } from './logo.mjs';
import {
  currentPageMarkedIn,
  FREE_PAGES_REFUSAL,
  FREE_SECTION_REFUSAL,
  frameOf,
  furtherPageFileOf,
  layoutRoundNumberOf,
  layoutRoundOf,
  roundFileIdOf,
  nextShownPageIdOf,
  pageFilesOf,
  pageIdsOf,
  pageOf,
  pageInFrameOf,
  pageRoleErrorsOf,
  partRefsOf,
  askedOf,
  settledAtOf,
  settleKeyOf,
  sectionRoundDirOf,
  newSectionRoundDirOf,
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
  storedPartsOf,
} from './parts.mjs';
import { laterStepOf } from './questions.mjs';
import { principlesOf } from './principles.mjs';
import { baseOf } from './sdk-base.mjs';
import { adoptedScaleOf, scaleRoundOf, spacingRoundNumberOf } from './spacing.mjs';
import { adoptedPairingOf, pairingRoundOf, typographyRoundNumberOf } from './typography.mjs';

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

/** The errors for each part ref that has no entry in `parts.json` (`stored.parts`). */
export const missingPartErrorsOf = (refs, stored) =>
  [...refs]
    .filter((ref) => !stored?.parts?.[ref])
    .map((ref) => `${PARTS_FILE} braucht einen Eintrag für das Teil "${ref}"`);

const DEVICES = ['desktop', 'phone'];

/** The html that shows component `id` alone on each device: the first use in `marked` (a composed page with every component root marked) that device shows by its nearest `data-only`, inside a bare copy of each ancestor so selectors that need its context still match; null on a device that shows no use. */
export const componentAloneOf = (marked, id, mark = USE_MARK) => {
  const { document } = new JSDOM(marked).window;
  const uses = [...document.querySelectorAll(`[${mark}]`)].filter((element) => element.getAttribute(mark) === id);
  const aloneOf = (use) => {
    let alone = use.cloneNode(true);
    for (let parent = use.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const bare = parent.cloneNode(false);
      bare.append(alone);
      alone = bare;
    }
    for (const element of [alone, ...alone.querySelectorAll(`[${USE_MARK}],[${ELEMENT_MARK}]`)]) {
      element.removeAttribute(USE_MARK);
      element.removeAttribute(ELEMENT_MARK);
    }

    return alone.outerHTML;
  };
  const shownOn = (use, device) => {
    const only = use.closest('[data-only]')?.getAttribute('data-only');

    return !DEVICES.includes(only) || only === device;
  };

  return Object.fromEntries(
    DEVICES.map((device) => {
      const use = uses.find((candidate) => shownOn(candidate, device));

      return [device, use ? aloneOf(use) : null];
    }),
  );
};

/** The one device a component shows on, from its html alone per device; undefined when it shows on both or none. */
export const componentOnlyOf = (alone) => {
  const shown = DEVICES.filter((device) => alone?.[device]);

  return shown.length === 1 ? shown[0] : undefined;
};

async function partsAloneIn(folder, files) {
  const data = await readJson(join(folder, files.page));
  const shell = await readText(join(folder, files.html));
  if (data?.composed !== true || data.pending === true || shell === null) {
    return { components: new Map(), elements: new Map() };
  }
  const components = await componentsIn(join(folder, COMPONENTS_DIR));
  const elements = await elementsIn(join(folder, ELEMENTS_DIR));
  const { html } = composedFilesOf(
    { shell, css: '', order: [], elements, components },
    { mark: true, markElements: true },
  );

  return {
    components: new Map(components.map(({ id }) => [id, componentAloneOf(html, id)])),
    elements: new Map(elements.map(({ id }) => [id, componentAloneOf(html, id, ELEMENT_MARK)])),
  };
}

export const designRootOf = (project) => join(project, '.ethlete', 'design');

export const readText = (path) => readFile(path, 'utf8').catch(() => null);

export const colorsFolderOf = (folder) => join(folder, 'foundations', 'colors');
export const typographyFolderOf = (folder) => join(folder, 'foundations', 'typography');
export const spacingFolderOf = (folder) => join(folder, 'foundations', 'spacing');
export const iconsFolderOf = (folder) => join(folder, 'foundations', 'icons');
export const logoFolderOf = (folder) => join(folder, 'foundations', 'logo');
const LOGO_HEADING = { weight: 700 };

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

export const ROUNDS_KEY_OF_STEP = {
  richtung: 'rounds',
  farben: 'colorRounds',
  schrift: 'typographyRounds',
  abstaende: 'spacingRounds',
  icons: 'iconRounds',
  logo: 'logoRounds',
  startseite: 'layoutRounds',
};

const roundWithCurrentPageOf = (round, pageId, name) => ({
  ...round,
  alternatives: round.alternatives.map((alternative) =>
    alternative.free
      ? { ...alternative, ...(alternative.component ? { component: { ...alternative.component, pageId } } : {}) }
      : {
          ...alternative,
          section: { ...alternative.section, html: currentPageMarkedIn(alternative.section.html, pageId, name) },
        },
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

const brokenComponentOf = (file, sentence, reason) => ({
  file,
  unknownElements: [],
  error: sentence,
  refusals: [`${sentence} Grund: ${reason.replace(/\s+/gu, ' ').trim()}`],
});

const freeDesignComponentOf = async (dir, id, html, names, root, sets, { split = false, body = null } = {}) => {
  const { freeDesignFilesOf, scaffoldDesignComponent, templateImportsOf } = await import('./design-component.mjs');
  const { expandStudioParts, partKindsOf } = await import('./studio-part-markup.mjs');
  const { designRefusalsOf } = await import('./design-refusals.mjs');
  const kindOf = partKindsOf(root);
  const { bausteineIn, scaffoldBausteine } = await import('./bausteine.mjs');
  const bausteine = split ? bausteineIn(root, basename(root)) : [];
  const parsed = templateImportsOf(html, `${id}.html`, { kindOf });
  const files = freeDesignFilesOf(id);
  if (parsed.error) {
    return brokenComponentOf(
      join(dir, files.source),
      'Die Vorlage ist fehlerhaft: ein Tag oder eine Klammer passt nicht.',
      parsed.error,
    );
  }
  const expanded = expandStudioParts(html, `${id}.html`, kindOf).html;
  const refusals = [
    ...designRefusalsOf(html, `${id}.html`, {
      kindOf,
      expanded,
      free: true,
      sets,
      bausteine: split ? bausteine : null,
    }),
    ...scaffoldBausteine(html, bausteine, { root, kindOf, sets }),
  ];
  const undrawn = parsed.unknownElements.filter((name) => name.startsWith('studio-'));
  if (!refusals.length && undrawn.length) {
    return brokenComponentOf(
      join(dir, files.source),
      'Studio kann ein Element dieser Seite nicht zeichnen.',
      `${undrawn.map((name) => `<${name}>`).join(', ')} kann Studio an dieser Stelle nicht zeichnen, zum Beispiel in einem <studio-part>; setz es außerhalb des Teils oder schreib die Stelle ohne dieses Element`,
    );
  }
  const read = scaffoldDesignComponent(dir, names, { root, files, kindOf, bausteine, body });
  if (read.error) {
    return brokenComponentOf(join(dir, files.source), 'Studio kann diese Seite nicht aufbauen.', read.error);
  }

  return {
    file: join(dir, files.source),
    unknownElements: read.unknownElements,
    ...(refusals.length ? { error: refusals.join('\n'), refusals } : {}),
  };
};

const designComponentOf = async (dir, names, root, sets) => {
  const { scaffoldDesignComponent } = await import('./design-component.mjs');
  const { designRefusalsOf } = await import('./design-refusals.mjs');
  const read = scaffoldDesignComponent(dir, names, { root });
  if (read.error) return { error: read.error };
  const html = await readText(join(dir, 'page.component.html'));
  const refusals = html === null ? [] : designRefusalsOf(html, 'page.component.html', { sets });

  return {
    files: { html, css: (await readText(join(dir, 'page.component.css'))) ?? '' },
    page: {
      file: join(dir, 'page.component.ts'),
      unknownElements: read.unknownElements,
      ...(refusals.length ? { error: refusals.join('\n'), refusals } : {}),
    },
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
const withSectionPreviewsOf = async (round, { folder, pageId, roundDir, page, contentAt, sets }) => {
  const { scaffoldSectionPreview } = await import('./section-preview.mjs');
  const { partKindsOf } = await import('./studio-part-markup.mjs');
  const kindOf = partKindsOf(folder);
  const product = basename(folder);

  return {
    ...round,
    alternatives: round.alternatives.map((alternative) => ({
      ...alternative,
      component: scaffoldSectionPreview({
        folder,
        product,
        pageId,
        roundDir,
        page,
        contentAt,
        round,
        alternative,
        kindOf,
        sets,
      }),
    })),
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
const withUnreadableOf = (round, broken, { section, number, after, folder, roundDir }) => {
  if (!broken.length) return round;
  const stubs = broken.map(({ id, text, lines }) => {
    const name = labelIn(text) || id;

    return {
      id,
      name,
      why: '',
      recommended: false,
      unreadable: true,
      section: { name },
      free: { html: '', css: '' },
      component: {
        file: join(folder, roundDir, `${id}.page.component.ts`),
        unknownElements: [],
        error: lines.join('\n'),
      },
    };
  });
  const alternatives = [...(round?.alternatives ?? []), ...stubs].sort((a, b) => a.id.localeCompare(b.id));

  return {
    ...(round ?? { section, replace: false, ...(after ? { after: true } : {}), number, note: '', replies: [] }),
    files: alternatives.length,
    alternatives,
  };
};

/** The alternatives of split pages in `sectionRounds` as `{ id, page }`, each page the alternative's own free html. */
const splitAlternativesOf = (sectionRounds) =>
  sectionRounds.flatMap((round) =>
    round.alternatives
      .filter(({ free }) => free)
      .map(({ id, name, free }) => ({ id, name, number: `${round.section}:${round.number}`, page: { free } })),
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
  const designSets = readDataSets(folder);
  const parsed = async (path, label, known, parse = known) => {
    const text = typeof known === 'string' || known === null ? known : await readText(path);
    if (text === null) return null;
    try {
      return parse(text);
    } catch (error) {
      errors.push(`${label} ist ungültig: ${error.message}`);
      return null;
    }
  };
  const quietErrors = [];
  const scaffolded = new Map();
  const framedVariantOf = async (roundDir, { id, html, css, start: framedBy, names }) => {
    const { writeFramedVariant } = await import('./further-files.mjs');
    const content = { html, css };
    try {
      const page = writeFramedVariant(folder, { roundDir, id, html, css, start: framedBy });
      const component = await freeDesignComponentOf(
        join(folder, roundDir),
        `${id}.page`,
        page.html,
        [...names, 'page'],
        folder,
        await designSets,
        { split: true, body: page.source },
      );

      return { content, html: page.html, css: page.css, component };
    } catch (error) {
      return { content, error: error.message };
    }
  };
  const roundFilesOf = async (
    roundDir,
    { free = false, split = false, incomplete = [], start: framedBy = null } = {},
  ) => {
    const roundFiles = [];
    for (const file of (await readdir(join(folder, roundDir)).catch(() => [])).sort()) {
      const id = roundFileIdOf(file);
      const text = id === null ? null : await readText(join(folder, roundDir, file));
      if (text === null) continue;
      if (!free && !split) {
        roundFiles.push({ id, text });
        continue;
      }
      const componentDir = join(folder, roundDir, id);
      if (
        !split &&
        (existsSync(join(componentDir, 'page.component.html')) || existsSync(join(componentDir, 'page.component.ts')))
      ) {
        const real = await realpath(componentDir).catch(() => componentDir);
        const names = [basename(folder), basename(dirname(roundDir)), basename(roundDir), id];
        const aliased = real !== join(await realpath(folder).catch(() => folder), roundDir, id);
        const component = aliased
          ? { error: 'Der Ordner liegt hinter einem Symlink' }
          : scaffolded.has(real)
            ? { error: `Der Ordner ist schon die Variante ${scaffolded.get(real)}` }
            : await designComponentOf(componentDir, names, folder, await designSets);
        if (!component.error) scaffolded.set(real, id);
        if (component.error) {
          const line = `${roundDir}/${id}/page.component.html ist ungültig: ${component.error}`;
          errors.push(line);
          quietErrors.push(line);
          continue;
        }
        roundFiles.push({ id, text, ...component.files, component: component.page });
        continue;
      }
      const html = await readText(join(folder, roundDir, `${id}.html`));
      const css = await readText(join(folder, roundDir, `${id}.css`));
      const missing = [
        html === null || html.trim() === '' ? `${id}.html ist ungültig: Die HTML-Datei fehlt oder ist leer` : null,
        css === null ? `${id}.css ist ungültig: Die CSS-Datei fehlt` : null,
      ].filter(Boolean);
      if (missing.length) {
        const lines = missing.map((line) => `${roundDir}/${line}`);
        errors.push(...lines);
        quietErrors.push(...lines);
        incomplete.push({ id, text, lines: missing });
        continue;
      }
      if (split) {
        roundFiles.push({ id, text, html, css });
        continue;
      }
      const names = [basename(folder), basename(dirname(roundDir)), basename(roundDir), id];
      if (framedBy) {
        roundFiles.push({ id, text, ...(await framedVariantOf(roundDir, { id, html, css, start: framedBy, names })) });
        continue;
      }
      const component = await freeDesignComponentOf(join(folder, roundDir), id, html, names, folder, await designSets);
      roundFiles.push({ id, text, html, css, component });
    }

    return roundFiles;
  };
  const variantErrorsOf = (roundDir, { round, errors: fileErrors }) => {
    const lines = fileErrors.map(({ id, message }) => `${roundDir}/${id}.json ist ungültig: ${message}`);
    errors.push(...lines);
    if (round) quietErrors.push(...lines);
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
  const refusals = [];
  let freeStart = false;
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
      if (!startPage?.split) throw new Error('Die Startseite ist noch nicht in Abschnitte aufgeteilt');
      const next = generator.generatedPageOf(folder, id, startPage.free);
      const read = pageOf(text, { id, ...next });
      generator.writeGeneratedPage(folder, id, next);
      generated = next;

      return read;
    };
    const page = shownPageOf(
      id === START_PAGE_ID ? folder : join(folder, files.dir),
      await parsed(join(folder, files.page), isGenerated ? files.dir : files.page, pageText, (text) =>
        id === START_PAGE_ID
          ? pageOf(text, { id, html: html ?? undefined, css: css ?? '' })
          : generator
            ? furtherOf(text)
            : furtherPageFileOf(text, { id, file: files.page }),
      ),
    );
    if (!page) continue;
    if (page.free && id === START_PAGE_ID) freeStart = true;
    const drawnHtml = generated?.html ?? html;
    if (page.free && !page.composed && drawnHtml !== null) {
      const { freePageNamesOf } = await import('./design-component.mjs');
      const component = await freeDesignComponentOf(
        join(folder, files.dir),
        'page',
        drawnHtml,
        freePageNamesOf(basename(folder), id),
        folder,
        await designSets,
        { split: stored?.split === true, body: generated?.source ?? null },
      );
      page.component = component;
      for (const reason of component.refusals ?? []) {
        const line = `${files.dir}/page.html ist ungültig: ${reason}`;
        errors.push(line);
        quietErrors.push(line);
      }
    }
    if (page.split) {
      const { splitComponentsIn } = await import('./bausteine.mjs');
      page.components = splitComponentsIn(folder, id, page.free.html);
      page.moves = (await import('./split-moves.mjs')).sectionMovesOf(folder, id);
    }
    if (page.composed) {
      const alone = await partsAloneIn(folder, files);
      page.elementAlone = Object.fromEntries(alone.elements);
      page.components = (await componentUsesIn(folder)).map((component) => {
        const shown = alone.components.get(component.id) ?? { desktop: null, phone: null };
        const only = componentOnlyOf(shown);

        return { ...component, alone: shown, ...(only ? { only } : {}) };
      });
    }
    const changes = await readJson(join(folder, files.changes));
    const settledAt = settledAtOf(changes);
    const asked = askedOf(changes);
    const inFrame = isGenerated ? (await import('./further-page.mjs')).frameIdsOf(startPage?.free?.html ?? '') : [];
    const sectionRounds = [];
    for (const dir of await readdir(join(folder, files.dir)).catch(() => [])) {
      const after = newSectionRoundDirOf(dir);
      const of = after ?? sectionRoundDirOf(dir);
      if (!of) continue;
      if (of.number <= (settledAt[settleKeyOf(of.section, Boolean(after))] ?? 0)) continue;
      if (page.free && !page.split) {
        if (!refusals.includes(FREE_SECTION_REFUSAL)) refusals.push(FREE_SECTION_REFUSAL);
        continue;
      }
      if (!page.sections.some((section) => section.id === of.section)) continue;
      const roundDir = `${files.dir}/${dir}`;
      let round = null;
      try {
        const incomplete = [];
        const roundFiles = await roundFilesOf(roundDir, { split: page.split, incomplete });
        const read = sectionRoundOf(roundFiles, {
          ...of,
          page,
          file: files.page,
          asked: after ? asked : asked.filter((section) => !inFrame.includes(section)),
          after: Boolean(after),
        });
        round =
          read.round && page.split
            ? await withSectionPreviewsOf(read.round, {
                folder,
                pageId: id,
                roundDir,
                page,
                contentAt: generated?.contentAt,
                sets: await designSets,
              })
            : read.round;
        if (page.split) {
          const refused = read.errors.map(({ id: brokenId, message }) => ({
            id: brokenId,
            text: roundFiles.find((file) => file.id === brokenId)?.text,
            lines: [`${brokenId}.json ist ungültig: ${message}`],
          }));
          round = withUnreadableOf(round, [...incomplete, ...refused], {
            ...of,
            after: Boolean(after),
            folder,
            roundDir,
          });
        }
        variantErrorsOf(roundDir, read);
      } catch (error) {
        errors.push(`${roundDir} ist ungültig: ${error.message}`);
      }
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
  const placed = pages.filter(({ page }) => page.split).flatMap(({ page }) => page.components);
  for (const component of placed)
    component.pages = [...new Set(placed.filter(({ id }) => id === component.id).flatMap((same) => same.pages))];
  const layoutRoundsOf = async (id, options) => {
    const files = pageFilesOf(id);
    const rounds = [];
    for (const dir of await readdir(join(folder, files.dir)).catch(() => [])) {
      const number = layoutRoundNumberOf(dir);
      if (number === null) continue;
      const roundDir = `${files.dir}/${dir}`;
      const roundFiles = await roundFilesOf(roundDir, {
        free: id === START_PAGE_ID || Boolean(options?.start),
        start: options?.start,
      });
      const read = layoutRoundOf(roundFiles, number, {
        frame: options?.frame,
        pageId: id,
      });
      variantErrorsOf(roundDir, read);
      if (read.round) rounds.push(withDesignComponentsOf(read.round, roundFiles));
    }

    return rounds.sort((a, b) => a.number - b.number);
  };
  const startRounds = await layoutRoundsOf(START_PAGE_ID);
  const frame = frameOf(pages.find((candidate) => candidate.id === START_PAGE_ID)?.page);
  const pendingPages = [];
  const newRoundsOf = new Map();
  const splitStartPage = pages.find(({ id, page }) => id === START_PAGE_ID && page.split)?.page;
  for (const id of pageIdsOf(await pageFolderNamesOf(folder))) {
    if (id === START_PAGE_ID) continue;
    if (splitStartPage) {
      const own = await readJson(join(folder, pageFilesOf(id).page));
      const rounds = await layoutRoundsOf(id, { start: splitStartPage.free });
      const open = rounds.filter(({ number }) => number > (own?.round ?? 0));
      newRoundsOf.set(id, open);
      if (!own && open.length) pendingPages.push({ id, name: open.at(-1).name, rounds: open });
      continue;
    }
    if (freeStart) {
      const own = await readJson(join(folder, pageFilesOf(id).page));
      if (own?.free === true && own.split === true) continue;
      if (!refusals.includes(FREE_PAGES_REFUSAL)) refusals.push(FREE_PAGES_REFUSAL);
      continue;
    }
    if (existsSync(join(folder, pageFilesOf(id).page))) {
      await layoutRoundsOf(id, { frame });
      continue;
    }
    const rounds = await layoutRoundsOf(id, { frame });
    if (rounds.length) pendingPages.push({ id, name: rounds.at(-1).name, rounds });
  }
  const listedIds = pageIdsOf([...pages, ...pendingPages].map((candidate) => candidate.id));
  const listedPages = listedIds.map(
    (id) => pages.find((candidate) => candidate.id === id) ?? { ...pendingPages.find((c) => c.id === id), page: null },
  );
  const pageId = nextShownPageIdOf(listedPages, requestedPageId, knownPageIds);
  const pendingShown = pendingPages.find((candidate) => candidate.id === pageId) ?? null;
  const shownRounds = pendingShown?.rounds ?? newRoundsOf.get(pageId) ?? startRounds;
  const shownPage = pages.find((candidate) => candidate.id === pageId) ?? null;
  const page =
    shownPage && pageId !== START_PAGE_ID ? pageInFrameOf(shownPage.page, frame, pageId) : (shownPage?.page ?? null);
  const startPageEntry = pages.find((candidate) => candidate.id === START_PAGE_ID);
  const splitStart = startPageEntry?.page.split ? startPageEntry.page : null;
  const frameSectionIds = new Set(
    splitStart ? await splitFrameIdsOf(splitStart.free.html) : (frame?.sections ?? []).map((section) => section.id),
  );
  const fromFrame = pageId === START_PAGE_ID ? [] : (startPageEntry?.sectionRounds ?? []);
  const sectionRounds = [
    ...(shownPage?.sectionRounds ?? []),
    ...fromFrame
      .filter((round) => frameSectionIds.has(round.section) && !(splitStart && round.after))
      .map((round) => roundWithCurrentPageOf(round, pageId, shownPage?.name ?? pendingShown?.name ?? pageId)),
  ];
  const settled = [
    ...(shownPage?.settled ?? []),
    ...(pageId === START_PAGE_ID
      ? []
      : (startPageEntry?.settled ?? []).filter(
          (entry) =>
            entry.kind !== 'part' && !(splitStart && entry.kind === 'new') && frameSectionIds.has(entry.targetId),
        )),
  ];
  const storedParts = await parsed(join(folder, PARTS_FILE), PARTS_FILE, storedPartsOf);
  const dataSets = await readDataSets(folder, errors);
  const { pagesWithBausteine } = await import('./bausteine.mjs');
  const readPages = pagesWithBausteine(folder, pages);
  const readPage = pagesWithBausteine(folder, [{ id: pageId, page }])[0].page;
  const parts = partRecordsOf(storedParts, readPage, readPages, dataRowsOf(dataSets));
  const refs = new Set(readPages.flatMap((candidate) => partRefsOf(candidate.page, candidate.sectionRounds)));
  errors.push(...missingPartErrorsOf(refs, storedParts));
  errors.push(
    ...new Set(
      readPages.flatMap((candidate) => pageRoleErrorsOf(candidate.page, candidate.sectionRounds, storedParts)),
    ),
  );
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

  const adoptedUpTo = adoptedUpToOf(await readJson(join(start, 'adopted.json')));
  const brief = await readJson(join(start, 'brief.json'));
  const imageRecord = await parsed(join(folder, IMAGES_FILE), IMAGES_FILE, imageRecordOf);
  const images = imagesOf(readPages, imageRecord ?? {}, dataRowsOf(dataSets));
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
      sectionRounds: sectionRounds.filter((round) => !round.alternatives.some(({ free }) => free)),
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
  const assetUrls = await freeAssetUrlsOf(folder, [
    ...pages.map((candidate) => candidate.page),
    ...splitAlternatives.map((alternative) => alternative.page),
    ...shownRounds.flatMap((round) => round.variants.map((variant) => variant.page)),
  ]);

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
    layoutRounds: shownRounds,
    adopted,
    colors,
    typography,
    spacing,
    icons,
    iconSvgs: await iconSvgsOf(folder, iconRounds, icons, errors),
    logo,
    logoSvgs,
    page,
    pageId,
    pages: listedPages.map(({ id, name, page: pageOfId }) => ({ id, name, page: pageOfId })),
    missingPages: freeStart && !splitStartPage ? [] : missingPagesOf(brief, await pageFolderNamesOf(folder)),
    principles: principlesOf(brief),
    sectionRounds,
    parts,
    base: await baseOf(dirname(folder), basename(folder)),
    partRounds: partRounds.sort((a, b) => a.partId.localeCompare(b.partId) || a.number - b.number),
    images: images.map((image) => ({ ...image, file: imageUrls[image.id] ? image.file : null })),
    imageUrls,
    assetUrls,
    designImageUrls: sources,
    dataSets: dataSetsOf(readPages, dataSets, errors),
    dataRows: dataRowsOf(dataSets),
    settled,
    comments: (await readComments(folder)).comments,
    adoptedUpTo: newRoundsOf.has(pageId) ? { ...adoptedUpTo, startseite: 0 } : adoptedUpTo,
    errors,
    quietErrors,
    refusals,
  };
}
