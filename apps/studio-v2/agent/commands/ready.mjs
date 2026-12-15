import { transformAngularFileSync } from '@oxc-angular/vite/api';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isFolderName } from '../../server/http.mts';
import {
  copyDirectionFiles,
  designRootOf,
  directionKeysOf,
  isDrawn,
  lastRoundOf,
  mergedDirectionOf,
  readJson,
  roundOf,
  sketchDirOf,
  undrawnBlocksOf,
  writeFileMaking,
} from '../../server/sketch-actions.mts';
import { themeCssModuleOf, themeVarsOf } from '../../server/product-theme.mts';
import { layoutOf, switchFailuresOf } from '../../server/sketch-clipped.mts';
import { markReady, readyKeysOf } from '../../server/sketch-ready.mts';
import { startTypeErrorsOf, templateCheckOf, typeErrorsOf } from '../../server/sketch-typecheck.mts';
import { READY_CHECKS } from '../../server/ready-checks.mts';
import { startTemplateCheckOf } from '../../server/template-check-worker.mts';
import { caseFrameWidthOf } from '../../src/app/case-frame.mts';
import { cellPicturesOf, unchangedUsersOf, unshownTextOf } from '../../server/cell-picture.mts';
import { contactSheetsOf, shownFileOf, sheetPicturesOf } from '../../server/contact-sheet.mts';
import { DIRECTION_ENTRY } from '../../server/sketch-store.mts';
import { unsetPieceVarMessagesOf } from '../../server/unset-piece-vars.mts';
import { timeStep } from '../../server/step-times.mts';
import { userLanguageLineOf } from '../../server/user-language.mts';
import { productWidthsOf, standsAtProductWidths } from '../../server/product-widths.mts';
import { privateStudioFor } from '../../server/private-studio.mts';
import {
  COST_MAX,
  DESCRIBE_PICTURE_WAIT,
  DESCRIPTION_MAX,
  describeCommandOf,
  describedText,
  layers,
  undescribedKeysOf,
  workspaceRoot,
  writeJson,
  writeText,
  waitHint,
} from './shared.mjs';

/** @import { CopyOptions, DescribeOptions, ReadyOptions, SketchJson } from './shared.mjs' */

/** @param {CopyOptions} options */
export function copyDirection({ designRoot, product, sketch, from, to }) {
  const label = `${product}/${sketch}`;
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const file = join(sketchDir, 'sketch.json');
  if (!existsSync(file)) throw new Error(`Sketch ${label} does not exist.`);

  const json = /** @type {SketchJson} */ (readJson(file));
  const last = lastRoundOf(json);
  const open = directionKeysOf(sketchDir, json).filter((key) => roundOf(json, key) === last);
  if (!from || !open.includes(from))
    throw new Error(`--from needs a direction of ${label} round ${last}: ${open.join(', ')}.`);
  if (!isDrawn(sketchDir, from))
    throw new Error(`Direction ${from} of ${label} is empty: draw it first, then copy it.`);

  const targets = (to ?? '').split(',').filter(Boolean);
  const unknown = targets.filter((key) => key === from || !open.includes(key));
  if (!targets.length || unknown.length)
    throw new Error(
      `--to needs other directions of ${label} round ${last}: ${open.filter((key) => key !== from).join(', ')}.`,
    );
  const drawn = targets.filter((key) => isDrawn(sketchDir, key));
  if (drawn.length)
    throw new Error(`${drawn.join(', ')} of ${label} already drawn: copy only into empty directions, edit the rest.`);

  for (const key of targets) copyDirectionFiles({ sketchDir, source: from, key, write: writeFileMaking });
  console.log(`Copied ${from} to ${targets.join(', ')} in ${sketchDir}.`);
  console.log(`Next: change only what differs in ${targets.join(', ')}, then run describe for each direction.`);
}

/** @param {DescribeOptions} options */
export async function describeDirection({ designRoot, product, sketch, direction, description, cost }) {
  const label = `${product}/${sketch}`;
  const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  if (!existsSync(file)) throw new Error(`Sketch ${label} does not exist.`);

  const json = /** @type {SketchJson} */ (readJson(file));
  const keys = directionKeysOf(dirname(file), json);
  if (!direction || !keys.includes(direction))
    throw new Error(`--direction needs a direction of ${label}: ${keys.join(', ')}.`);
  const text = describedText('description', description, DESCRIPTION_MAX);
  const effort = describedText('cost', cost, COST_MAX);

  const info = json.variantInfo?.[direction] ?? { round: roundOf(json, direction) };
  writeJson(file, {
    ...json,
    variantInfo: { ...json.variantInfo, [direction]: { ...info, description: text, cost: effort } },
  });

  console.log(`Described ${label} ${direction}.`);
  const entry = join(dirname(file), direction, DIRECTION_ENTRY);
  if (existsSync(entry))
    for (const message of unsetPieceVarMessagesOf(direction, readFileSync(entry, 'utf8')))
      console.log(`${message} ready verweigert das.`);
  if (existsSync(entry)) {
    const typeError = typeErrorsOf([entry]).get(entry);
    const typeCheck = READY_CHECKS.find(({ id }) => id === 'type-error');
    const runTypeCheck = typeCheck && 'run' in typeCheck ? typeCheck.run : undefined;
    for (const line of runTypeCheck?.(
      /** @type {never} */ ({ key: direction, typeError }),
      /** @type {never} */ ({}),
    ) ?? [])
      console.log(`${typeof line === 'string' ? line : line.message} ready verweigert das.`);
  }
  const { lines } = await cellPictureLinesOf(designRoot, product, sketch, [direction], { wait: DESCRIBE_PICTURE_WAIT });
  for (const { text } of lines) console.log(text);
  console.log('Next: describe the other directions of the round, or run wait or ready.');
}

/**
 * The frame width the round gives a component or element cell that has none of its own; null for other sketches.
 * @param {string} designRoot
 * @param {string} product
 * @param {SketchJson | undefined} json
 */
function caseWidthOf(designRoot, product, json) {
  if (!/^(components|elements)\//u.test(json?.target ?? '')) return null;
  return caseFrameWidthOf(productWidthsOf(designRoot, product).map(({ width }) => width));
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} sketch
 * @param {string[]} directions
 * @param {{ everyWidth?: boolean, wait?: number, openPrivate?: () => Promise<import('../../server/running-studio.mts').RunningStudio> }} [options]
 */
async function cellPictureLinesOf(
  designRoot,
  product,
  sketch,
  directions,
  { everyWidth = false, wait, openPrivate } = {},
) {
  const sketchFile = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  const stored = existsSync(sketchFile) ? /** @type {SketchJson} */ (readJson(sketchFile)) : undefined;
  // Must run before the pictures: Studio hides the round of a ready change sketch, so no cell would be found.
  if (stored?.status === 'ready') {
    writeJson(sketchFile, { ...stored, status: 'in progress', readyAt: undefined });
    console.log(`${product}/${sketch} is no longer ready: ready sets it again once the checks pass.`);
  }
  const json = existsSync(sketchFile) ? /** @type {SketchJson} */ (readJson(sketchFile)) : undefined;
  const studioDesignRoot = json?.sdkFor ? designRootOf(json.sdkFor.project) : designRoot;
  const widths =
    everyWidth && json && (json.target?.startsWith('pages/') || standsAtProductWidths(json))
      ? productWidthsOf(designRoot, product)
      : [];
  const { pictures, unshown, problems, missing, failed } = await cellPicturesOf(
    designRoot,
    product,
    sketch,
    directions,
    studioDesignRoot,
    widths,
    wait,
    caseWidthOf(designRoot, product, json),
    openPrivate,
  );

  const lines = [];
  for (const { direction, width, file, overflow, switchCase, unforced, board, tiles } of pictures) {
    const cell = `${width ? `${direction} at ${width.name} ${width.width} x ${width.height}` : direction}${switchCase ? ` with ${switchCase}` : ''}${board ? `, board ${board}` : ''}`;
    lines.push({
      text: tiles
        ? `Picture of cell ${cell} as Studio renders it now, cut into ${tiles.length} stacked parts so each reads at full width. Open every part, top to bottom, and check together they show your description: ${tiles.join(', ')}.`
        : `Picture of cell ${cell} as Studio renders it now: ${file}. Open it and check it shows your description.`,
      picture: true,
    });
    if (unforced)
      lines.push({
        text: `State ${unforced} is not applied in cell ${cell}: no element carries data-et-force for it and the picture equals the start. Give the click target of the part its state through the interaction switch, then run ready again.`,
      });
    if (width && overflow.length)
      lines.push({ text: `Overflow in cell ${cell}: ${overflow.join('; ')}, wider than the ${width.width}px frame.` });
  }
  for (const cell of unshown) lines.push({ text: unshownTextOf(cell) });
  for (const { direction, problem } of problems)
    lines.push({
      text: `Problem in cell ${direction}: ${problem.replace(/\.$/u, '')}. Fix it in the direction, ready refuses it.`,
    });
  if (missing) lines.push({ text: `No picture of the cell: ${missing}.` });

  return { pictures, problems, lines, failure: failed ? missing : null, pictured: !missing };
}

/**
 * @param {string} product
 * @param {string} sketch
 * @param {import('../../server/cell-picture.mts').CellPicture[]} pictures
 */
function startContactSheets(product, sketch, pictures) {
  const first = pictures[0];
  if (!first) return null;
  const { pictures: labelled } = sheetPicturesOf(
    pictures.map(({ direction, width, file, switchCase, unforced, board }) => ({
      label: `${width ? `${direction} ${width.name} ${width.width}` : direction}${switchCase ? ` ${switchCase}` : ''}${board ? ` ${board}` : ''}`,
      group: direction,
      scope: width?.name ?? '',
      switchCase,
      keep: !!unforced,
      caption:
        [width ? `${width.name} ${width.width}` : '', switchCase ?? '', board ?? ''].filter(Boolean).join(' ') ||
        'start',
      file,
    })),
  );
  const prefix = join(dirname(first.file), `${product}-${sketch}`);
  const shownFile = shownFileOf(prefix);
  const shownBefore = existsSync(shownFile) ? readFileSync(shownFile) : null;
  const sheets = contactSheetsOf(labelled, prefix);
  sheets.catch(() => undefined);
  return {
    sheets,
    labels: labelled.map(({ label }) => label),
    unseen: async () => {
      await sheets.catch(() => undefined);
      if (shownBefore) writeFileSync(shownFile, shownBefore);
      else rmSync(shownFile, { force: true });
    },
  };
}

/** @param {ReturnType<typeof startContactSheets>} started */
async function printSheets(started) {
  if (!started) return { sheets: 0, covered: false };
  try {
    const sheets = await started.sheets;
    for (const [index, { file, labels }] of sheets.entries())
      console.log(`Contact sheet ${index + 1} of ${sheets.length} (${labels.join(', ')}): ${file}`);
    const onSheets = new Set(sheets.flatMap(({ labels }) => labels));
    const unchanged = started.labels.filter((label) => !onSheets.has(label));
    if (unchanged.length)
      console.log(`No new contact sheet for cells unchanged since their last sheet: ${unchanged.join(', ')}.`);
    return { sheets: sheets.length, covered: true };
  } catch (error) {
    console.log(`No contact sheet: ${error instanceof Error ? error.message.split('\n')[0] : error}.`);
    return { sheets: 0, covered: false };
  }
}

/**
 * @param {string} sketchDir
 * @param {string} product
 * @param {string} sketch
 */
function requireDescriptions(sketchDir, product, sketch) {
  const file = join(sketchDir, 'sketch.json');
  if (!existsSync(file)) return;

  const missing = undescribedKeysOf(sketchDir, /** @type {SketchJson} */ (readJson(file)));
  if (!missing.length) return;

  throw new Error(
    `Direction ${missing.join(', ')} has no description and cost. Run for each: ${describeCommandOf(product, sketch)}.`,
  );
}

/**
 * Stores the blocks of a page, the parts the user's pick turns into sub-sketches. A pages sketch made by create names them
 * at its first ready; `none` records a page without blocks.
 * @param {string} sketchDir
 * @param {string} product
 * @param {string} sketch
 * @param {string | undefined} blocks
 */
function recordBlocks(sketchDir, product, sketch, blocks) {
  const file = join(sketchDir, 'sketch.json');
  if (!existsSync(file)) return;
  const json = /** @type {SketchJson} */ (readJson(file));
  if (blocks === undefined) return;
  const names = blocks === 'none' ? [] : blocks.split(',');
  for (const block of names) {
    const [layer = '', name = '', ...rest] = block.split('/');
    if (!layers.includes(layer) || !name || rest.length || !isFolderName(name))
      throw new Error(`--blocks needs <layer>/<name> entries separated by commas, or none: got ${block}.`);
  }
  const pages = names.filter((block) => block.startsWith('pages/'));
  if (pages.length)
    throw new Error(
      `--blocks names ${pages.join(', ')}: a block of a page is a part, never a page. Name it ` +
        `${pages.map((block) => `components/${block.slice('pages/'.length)}`).join(', ')} (or elements/<name>).`,
    );
  if (new Set(names).size !== names.length) throw new Error('--blocks names a block twice.');
  writeJson(file, { ...json, blocks: names });
}

/**
 * @param {string} sketchFile
 * @param {string} studioDesignRoot
 * @param {string} product
 * @param {string} sketch
 * @param {import('../../server/running-studio.mts').RunningStudio} [running]
 */
async function recordUnchangedUsers(sketchFile, studioDesignRoot, product, sketch, running) {
  const json = /** @type {SketchJson} */ (readJson(sketchFile));
  delete json.unchangedUsers;
  writeJson(sketchFile, json);
  if (!json.scope && !json.change?.parts?.length && !mergedDirectionOf(dirname(sketchFile), json)) return;

  const unchanged = await unchangedUsersOf(studioDesignRoot, product, sketch, running);
  if (!unchanged?.length) return;
  writeJson(sketchFile, { .../** @type {SketchJson} */ (readJson(sketchFile)), unchangedUsers: unchanged });
  console.log(`Studio folds ${unchanged.length} users that look the same before and after: ${unchanged.join(', ')}.`);
}

/** @param {string[]} files */
const timedTypeCheckOf = (files) => {
  const collect = timeStep('start type check', () => startTypeErrorsOf(files));

  return () => timeStep('wait for type check', collect);
};

/** @param {ReadyOptions} options */
export async function markSketchReady({ designRoot, project, product, sketch, blocks, verbose }) {
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  requireDescriptions(sketchDir, product, sketch);
  recordBlocks(sketchDir, product, sketch, blocks);
  const compileErrorOf = (/** @type {string} */ direction) => {
    const entry = join(sketchDir, direction, DIRECTION_ENTRY);

    if (!existsSync(entry)) return null;

    return timeStep(
      `compile ${direction}`,
      () => transformAngularFileSync(readFileSync(entry, 'utf8'), entry).errors[0]?.message ?? null,
    );
  };
  const sketchFile = join(sketchDir, 'sketch.json');
  const json = /** @type {SketchJson | null} */ (existsSync(sketchFile) ? readJson(sketchFile) : null);
  const studioDesignRoot = json?.sdkFor ? designRootOf(json.sdkFor.project) : designRoot;
  await using privateStudio = privateStudioFor(studioDesignRoot, json?.sdkFor && resolve(designRoot, '../..'));
  const checkedFiles = json
    ? readyKeysOf(sketchDir, json)
        .map((key) => join(sketchDir, key, DIRECTION_ENTRY))
        .filter((entry) => existsSync(entry))
    : [];
  const isChecked = (/** @type {string[]} */ files) =>
    files.length === checkedFiles.length && files.every((file, index) => file === checkedFiles[index]);
  const startedTemplateCheck = checkedFiles.length ? startTemplateCheckOf(checkedFiles) : null;
  const collectStartedTypeErrors = checkedFiles.length ? timedTypeCheckOf(checkedFiles) : null;
  const picturedAt = Date.now();
  const { pictures, problems, lines, failure, pictured } = json
    ? await timeStep('cell pictures', () =>
        cellPictureLinesOf(designRoot, product, sketch, readyKeysOf(sketchDir, json), {
          everyWidth: true,
          openPrivate: privateStudio.open,
        }),
      )
    : { pictures: [], problems: [], lines: [], failure: null, pictured: false };
  const themeProject = json?.sdkFor?.project ?? project ?? process.cwd();
  const sheets = startContactSheets(product, sketch, pictures);
  const templateCheck = await timeStep('wait for template check', () => startedTemplateCheck);
  const themeVars = await themeVarsOf(themeCssModuleOf(resolve(themeProject), workspaceRoot));
  const result = timeStep('ready checks', () =>
    markReady({
      designRoot,
      product,
      sketch,
      verbose: verbose ?? false,
      compileErrorOf,
      layoutOf: (/** @type {string} */ direction) =>
        timeStep(`layout ${direction}`, () => layoutOf(designRoot, product, sketch, direction, picturedAt)),
      switchFailuresOf: (/** @type {string} */ direction) =>
        timeStep(`switches ${direction}`, () => switchFailuresOf(designRoot, product, sketch, direction, picturedAt)),
      drawnProblemsOf: pictured
        ? (/** @type {string} */ direction) =>
            problems.filter((problem) => problem.direction === direction).map(({ problem }) => problem)
        : undefined,
      pictureFailure: failure && `Ready refused because Studio could not check the drawing. ${failure}`,
      typeErrorsOf: (/** @type {string[]} */ files) => timedTypeCheckOf(files)(),
      startTypeErrorsOf: (/** @type {string[]} */ files) =>
        collectStartedTypeErrors && isChecked(files) ? collectStartedTypeErrors : timedTypeCheckOf(files),
      templateCheckOf: (/** @type {string[]} */ files) =>
        templateCheck && isChecked(files) ? templateCheck : timeStep('template check', () => templateCheckOf(files)),
      themeVars,
      write: writeText,
    }),
  );

  if (!result.ok) {
    await sheets?.unseen();
    throw new Error([result.reason, ...(result.hints ?? []).map((hint) => `Hinweis: ${hint}`)].join('\n'));
  }

  console.log(userLanguageLineOf(designRoot, [product]));
  console.log(`Marked ${product}/${sketch} ready.`);
  if (json?.change?.part)
    await timeStep('unchanged users', async () =>
      recordUnchangedUsers(sketchFile, studioDesignRoot, product, sketch, await privateStudio.opened()),
    );
  console.log(`Next: ${waitHint('keep wait running in the background')} for notes on the ready sketch.`);
  const undrawn = json ? undrawnBlocksOf(designRoot, product, json) : [];
  if (undrawn.length)
    console.log(
      `Not finished: ${product}/${sketch} cannot merge until its blocks ${undrawn.join(', ')} are drawn as ` +
        'sub-sketches and ready. Tell the user the page is ready to pick, never that it is finished: after the pick, ' +
        `wait names each block to create with --parent ${sketch}.`,
    );
  const printed = await timeStep('contact sheets', () => printSheets(sheets));
  if (printed.sheets)
    console.log(
      'Open every contact sheet above and check each cell on it before you tell the user the sketch is ready.',
    );
  for (const { text, picture } of lines) if (verbose || !printed.covered || !picture) console.log(text);
  const knownHints = new Set(result.knownHints);
  for (const hint of result.hints) if (verbose || !knownHints.has(hint)) console.log(`Hinweis: ${hint}`);
  if (!verbose && knownHints.size) console.log(`${knownHints.size} bekannte Hinweise: ready --verbose`);
}
