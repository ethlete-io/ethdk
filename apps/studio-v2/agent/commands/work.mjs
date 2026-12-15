import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, watch } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  combinesWidths,
  designRootOf,
  directionKeysOf,
  isLayoutV2Sketch,
  lastRoundOf,
  mergedDirectionOf,
  notesOf,
  awaitedBlocksOf,
  discardedChangesOf,
  openChildrenOf,
  openNotesOf,
  openPartNotesOf,
  parentHostOf,
  partHashOf,
  readJson,
  roundOf,
  SDK_PRODUCT,
  sdkRootOf,
  sketchDirOf,
  subdirectories,
  writeFileMaking,
  writeNote,
  writePartNote,
  notesOwnerOf,
} from '../../server/sketch-actions.mts';
import {
  recordReportedLines,
  recordReportedMerges,
  recordReportedWork,
  reportedLinesOf,
  reportedMergesOf,
  reportedWorkOf as toldWorkOf,
} from '../../server/reported-merges.mts';
import { productThemeEntriesOf } from '../../server/product-theme.mts';
import { importLineOf, mergedNamesOf, mergedPartsOf, openEditSketchOf } from '../../server/merged-parts.mts';
import { caseContextOf, caseTextOf, sdkCaseNotesFor } from '../../server/part-cases.mts';
import { inheritedSdkComponentOf } from '../../server/sdk-override.mts';
import { buildsOnSdk, sdkComponentsOf, sdkControlPartsOf } from '../part-lookup.mjs';
import { controlPartLinesOf } from '../../server/control-parts.mts';
import { checkedPartsOf, mergedChangeTextOf, needsThemeContrastRecheck } from '../../server/sketch-checking.mts';
import {
  accentThemeOf,
  colourGuidanceOf,
  colourPlaceholdersOf,
  withColourRolesSwapped,
} from '../../server/colour-placeholders.mts';
import { cssOf } from '../../server/source-css.mts';
import { userLanguageLineOf } from '../../server/user-language.mts';
import { COLOURS_PART, foundationOf } from '../../src/app/foundations.mts';
import { hasMergedColours, logoColourGuidance, logoColoursOf, pickedLogoOf } from '../../server/logo-colours.mts';
import { jsonText } from '../../server/http.mts';
import { DIRECTION_ENTRY } from '../../server/sketch-store.mts';
import { firstPartFoundationsOf } from '../../server/first-part-foundations.mts';
import { productWidthsLineOf, productWidthsOf } from '../../server/product-widths.mts';
import {
  baseFormLinesOf,
  editPart,
  piecedPartsOf,
  printMergedParts,
  rebuildStepOf,
  sdkChangeHintOf,
  sdkMergedTextOf,
  sdkSketchesFor,
  themeTokensTextOf,
} from './change.mjs';
import { missingLinesOf } from './create.mjs';
import { buildSampleDataLinesOf, sampleSetLinesOf } from './sample.mjs';
import { newCaseHomeTextOf, pageAxesTextOf, sortLinesOf, subPartImportsTextOf, subPartStepOf } from './round.mjs';
import {
  COST_MAX,
  DESCRIPTION_MAX,
  NEW_STATE_SWITCH_TEXT,
  PIECE_IMPORT_TEXT,
  UNREADY,
  addressedCommandOf,
  agentCommand,
  changeContainerTextOf,
  clickTargetTextOf,
  describeArgsOf,
  describeThenOf,
  keptPieceLineOf,
  namedControlsOf,
  newControlTextOf,
  openSketchesOf,
  ownPartTextOf,
  pieceOfDirection,
  projectRootAbove,
  readyCommandOf,
  readyStepOf,
  shellArgumentOf,
  undescribedKeysOf,
  waitHint,
} from './shared.mjs';

/** @import { PlannedSketch, SketchJson, WorkEntry, WorkOptions } from './shared.mjs' */
/** @import { NoteFile } from '../../server/sketch-actions.mts' */

/**
 * Marks the work keys `told` of the design root as told to the agent, so no later `wait` wakes for them.
 * @param {WorkOptions} options
 * @param {Iterable<string>} told
 * @param {string[]} [planned] keys a write the command is about to make adds; they count as current already
 */
export async function recordToldWork(options, told, planned = []) {
  const keys = [...told, ...planned].filter((key) => !key.startsWith(UNREADY));
  const current = new Set([...(await openWork({ ...options, product: undefined })).keys(), ...planned]);
  recordReportedWork(options.designRoot, keys, current);
}

/**
 * Marks the work keys `planned` adds to its own sketch and its parent as told, before the command writes its
 * sketch.json: a `wait` running in parallel must never see them untold.
 * @param {{ designRoot: string; product: string }} options
 * @param {PlannedSketch} planned
 */
export async function recordPlannedWork({ designRoot, product }, planned) {
  const work = new Map();
  const parent = planned.json.parent?.sketch;
  for (const sketch of [planned.sketch, ...(parent ? [parent] : [])])
    await addSketchWork(work, { designRoot, product, sketch, planned });
  await recordToldWork({ designRoot, product }, [], [...work.keys()]);
}

/**
 * Makes the writes of a sketch action, the sketch.json last and only after its work keys were marked told.
 * @param {{ designRoot: string; product: string }} options
 * @param {string} sketch
 * @param {[string, string | Buffer][]} writes
 */
export async function writePlanned(options, sketch, writes) {
  const file = join(sketchDirOf(options.designRoot, options.product, sketch), 'sketch.json');
  for (const [path, content] of writes) if (path !== file) writeFileMaking(path, content);
  const json = writes.filter(([path]) => path === file).at(-1)?.[1];
  if (json === undefined) return;
  await recordPlannedWork(options, { sketch, json: JSON.parse(String(json)) });
  writeFileMaking(file, json);
}

/**
 * @param {string} label
 * @param {string[]} keys
 * @param {string} asked
 * @param {string} part
 * @param {NonNullable<SketchJson['scope']>} scope
 */
const roundScopeTextOf = (label, keys, asked, part, scope) => {
  const state = scope.touches.find((touch) => touch.startsWith('interaction:'))?.slice('interaction:'.length) ?? 'rest';

  return (
    `Change ${label} mode three-directions: draw ${keys.join(', ')} as clearly different ways to apply the user's ` +
    `notes ${asked} to every base form at the state ${state} (each starts as the after board of the rebuild of ` +
    `${part}) and run describe for each. Base forms (${scope.forms.length}):\n${baseFormLinesOf(scope).join('\n')}\n` +
    `Draw each base form in the theme of its own case, not in the theme of the noted case ${scope.caseId}. `
  );
};

/** @param {WorkOptions} options */
function briefLinesOf({ designRoot, product }) {
  return (product ? [product] : subdirectories(designRoot)).flatMap((name) =>
    subdirectories(join(designRoot, name, 'sketches')).flatMap((sketch) => {
      const file = join(sketchDirOf(designRoot, name, sketch), 'sketch.json');
      if (!existsSync(file)) return [];
      const { brief, target } = /** @type {SketchJson} */ (readJson(file));
      if (!brief) return [];
      const widths = target?.startsWith('pages/')
        ? `; widths ${productWidthsLineOf(productWidthsOf(designRoot, name))}, draw every direction in each of them`
        : '';
      return [`Brief of ${name}/${sketch} (${target}) ${JSON.stringify(brief)}${widths}.`];
    }),
  );
}

/**
 * @param {WorkOptions} options
 * @returns {Promise<Map<string, WorkEntry>>}
 */
export async function openWork(options) {
  const { designRoot, product } = options;
  const work = new Map();

  for (const name of product ? [product] : subdirectories(designRoot)) {
    for (const { part } of mergedNamesOf(designRoot, name)) {
      const notes = openPartNotesOf(designRoot, name, part);
      if (!notes.length) continue;

      const usedControls = buildsOnSdk(designRoot, name)
        ? sdkComponentsOf(designRoot, name, part).map(({ name: control }) => `et-${control}`)
        : [];

      for (const { id, note } of notes) {
        if (caseContextOf(note)) {
          const { next, detail } = rebuildStepOf(designRoot, name, part, id);
          work.set(`part note ${name} ${id}`, {
            next,
            detail: `Note on the merged part ${name}/${part} ${id} ${JSON.stringify(note.text)}${caseTextOf(note)}. ${detail}`,
          });
          continue;
        }
        const candidates = [...new Set([...namedControlsOf([note.text]), ...usedControls])];
        const next = `lookup --product ${name} ${[part, ...candidates].join(' ')}`;
        const sdkHint = sdkChangeHintOf(designRoot, name, part, [note]);
        work.set(`part note ${name} ${id}`, {
          next,
          detail:
            `Note on the merged part ${name}/${part} ${id} ${JSON.stringify(note.text)}${caseTextOf(note)}: ` +
            `first run ${agentCommand} ${next}. ` +
            `Then run ${agentCommand} edit --product ${name} --part ${part} --way fix when the note says ` +
            'clearly what to change, or --way directions when it leaves the way open.' +
            (sdkHint ? `\nAfter edit: ${sdkHint}` : ''),
        });
      }
    }

    const notedParts = new Set(
      notesOf(designRoot, name)
        .filter(({ note }) => !note.sketch && !note.addressed && !note.resolved)
        .map(({ note }) => note.part),
    );
    for (const part of notedParts) {
      if (!inheritedSdkComponentOf(designRoot, name, part)) continue;
      for (const { id, note } of openPartNotesOf(designRoot, name, part)) {
        const next = `override --product ${name} --component ${part.split('/')[1]} --reason ${shellArgumentOf(note.text)}`;
        work.set(`inherited part note ${name} ${id}`, {
          next,
          detail:
            `Note on the inherited SDK component ${name}/${part} ${id} ${JSON.stringify(note.text)}: run ` +
            `${agentCommand} ${next}; it starts the override sketch with the note as its reason.`,
        });
      }
    }

    for (const { part, reason, at } of discardedChangesOf(designRoot, name))
      work.set(`discarded change ${name} ${part} ${at}`, {
        once: true,
        next: `lookup --product ${name} ${part}`,
        detail:
          `The user discarded the change of the merged part ${name}/${part}: ${JSON.stringify(reason)}. ` +
          'The part is unchanged. Do not redraw it; if the reason names a different change, ' +
          `run ${agentCommand} edit --product ${name} --part ${part} for it.`,
      });

    for (const sketch of subdirectories(join(designRoot, name, 'sketches')))
      await addSketchWork(work, { designRoot, product: name, sketch, verbose: options.verbose });

    const logo =
      !hasMergedColours(designRoot, name) &&
      !openSketchesOf(designRoot, name).some(({ target }) => target === COLOURS_PART)
        ? pickedLogoOf(designRoot, name)
        : null;
    if (logo) {
      const next = `create --product ${name} --layer foundations --name colors --directions a`;
      work.set(`logo colours ${name} ${logo.key}`, {
        next,
        detail:
          `The user picked the logo of ${name}, and the product has no colours yet: build ${COLOURS_PART} from its ` +
          `colours (${logo.colours.map(({ name: role, value }) => `--logo-${role} ${value}`).join(', ')}). ` +
          `Run ${agentCommand} ${next}; derive the other roles from these colours, then describe and ready it. ` +
          'The user merges it.',
      });
    }

    for (const { part, values, from } of firstPartFoundationsOf(designRoot, name)) {
      const next = `create --product ${name} --layer foundations --name ${part.split('/')[1]} --directions a`;
      work.set(`first part foundation ${name} ${part} ${from.key}`, {
        next,
        detail:
          `The user picked ${name}/${from.part}, which declares its own ${part.split('/')[1]} ` +
          `(${Object.entries(values)
            .map(([token, value]) => `${token} ${value}`)
            .join(', ')}), and the product has no ${part} yet: run ${agentCommand} ${next}; it starts from these ` +
          'values. Describe and ready it; the user merges it, and from then on the values are fixed.',
      });
    }
  }

  const sdk = sdkSketchesFor(options);
  if (sdk)
    for (const sketch of sdk.sketches)
      await addSketchWork(work, { designRoot: sdk.sdkDesign, product: SDK_PRODUCT, sketch, verbose: options.verbose });
  const consumes = (/** @type {string} */ name) => (product ? name === product : existsSync(join(designRoot, name)));
  for (const { id, note, consumer } of sdk
    ? sdkCaseNotesFor(sdk.sdkDesign, options.project ?? process.cwd(), consumes)
    : []) {
    const { next, detail } = rebuildStepOf(sdk?.sdkDesign ?? '', SDK_PRODUCT, note.part, id);
    work.set(`sdk part note ${id}`, {
      next,
      detail: `Note from ${consumer} on the SDK part ${SDK_PRODUCT}/${note.part} ${id} ${JSON.stringify(note.text)}${caseTextOf(note)}. ${detail}`,
    });
  }

  return work;
}

/**
 * @param {string} label
 * @param {string} target
 * @param {{ entry: string; importPath: string }} host
 * @param {{ name: string; selector: string | null } | null} piece
 */
function hostSwapTextOf(label, target, { entry, importPath }, piece) {
  return (
    `Sub-sketch ${label}: its parent draws it inline. In ${entry} replace the inline markup of ${target} with ` +
    `'${importPath}': ${PIECE_IMPORT_TEXT}` +
    (piece?.selector
      ? ` Here: \`import { ${piece.name} } from '${importPath}';\`, ${piece.name} in its imports, <${piece.selector} />.`
      : '') +
    ' Draw nothing else in the sub-sketch before that: wait hands out its work once the parent imports it.'
  );
}

/**
 * @param {string} label
 * @param {string} round
 * @param {string} dir
 * @param {SketchJson} json
 * @param {Record<string, string> | undefined} widths
 */
function combineTextOf(label, round, dir, json, widths) {
  const key = directionKeysOf(dir, json).find((candidate) => roundOf(json, candidate) === round);
  if (!widths || !key) return '';
  const picks = Object.entries(widths).map(([width, pick]) => `${width} from ${pick} (${join(dir, pick)})`);
  return (
    ` Combine ${label} ${round}: make direction ${key} from the user's picks per width, ${picks.join(', ')}; ` +
    `${key} starts as a copy of ${json.variantInfo?.[key]?.from}. ` +
    `Keep one page: draw ${key} for every width with container queries, and follow the notes.`
  );
}

/**
 * @param {string} label
 * @param {string} round
 * @param {string} dir
 * @param {SketchJson} json
 */
function combinedWorkOutTextOf(label, round, dir, json) {
  const key = json.direction?.variant;
  const from = key ? json.variantInfo?.[key]?.from : undefined;
  if (!combinesWidths(json) || json.mode !== 'work-out' || !key || !from || roundOf(json, key) !== round) return '';
  return ` Work out ${label} ${round}: draw only direction ${key}, a copy of the combined ${from}; draw no other direction.`;
}

/**
 * The adaptation of a ready sketch whose base changed under it: Studio rendered its cases again and some differ.
 * @param {string} label
 * @param {string} dir
 * @param {SketchJson} json
 */
function adaptTextOf(label, dir, json) {
  const recheck = json.recheck;
  if (json.status !== 'checking' || !recheck || recheck.adaptedAt) return '';
  const fixedColours = recheck.fixedColours ?? [];
  const contrast = needsThemeContrastRecheck(json);
  if (!recheck.changed.length && !recheck.unresolved.length && !fixedColours.length && !contrast) return '';
  const key = mergedDirectionOf(dir, json);
  if (!key) return '';
  const product = label.split('/')[0];
  const sketch = label.split('/').slice(1).join('/');
  const contrastText = contrast
    ? 'Keep the theme classes and run ready to check contrast against the merged colours. '
    : '';
  if (!recheck.changed.length && !recheck.unresolved.length) {
    if (!fixedColours.length)
      return (
        `Colours merged ${label}: ${contrastText}` +
        'The sketch stays checking until the user clicks "Gesehen, wieder bereit" in Studio.'
      );
    return (
      `Colours merged ${label}: the user merged the colours, and direction ${key} in ${join(dir, key)} still draws ` +
      `fixed colours ${fixedColours.join(', ')}. Replace each with the theme token of its role (the Theme tokens ` +
      `block of wait names them) and keep the look otherwise. ${contrastText}${join(dir, `${key}.before`)} keeps the direction as ` +
      `it was (do not edit it). Then run ready --product ${product} --sketch ${sketch}. After that ready the sketch ` +
      `stays checking until the user clicks "Gesehen, wieder bereit" in Studio; only then can it merge.`
    );
  }
  const cases = [
    ...(recheck.changed.length ? [`changed cases ${recheck.changed.join(', ')}`] : []),
    ...(recheck.unresolved.length ? [`cases that no longer render ${recheck.unresolved.join(', ')}`] : []),
  ].join('; ');
  const part = [...new Set(checkedPartsOf(json).map((checked) => checked.part))].join(' and ');
  const change = mergedChangeTextOf(dir, json);
  return (
    `Base changed ${label}: ${part ? `the user merged a change of ${part}, which this sketch uses` : 'a merged part this sketch uses changed'}; ` +
    `Studio rendered it again: ${cases}.${change ? `\n${change}\n` : ' '}Adapt direction ${key} in ${join(dir, key)} ` +
    `only where this change requires it, so these cases keep the look the user made ready, on the new base; touch no ` +
    `look the change does not touch. ${contrastText}${join(dir, `${key}.before`)} keeps the direction as it was ` +
    `(do not edit it): the user sees before and after per changed case. Then run ready --product ${label.split('/')[0]} ` +
    `--sketch ${label.split('/').slice(1).join('/')}. After that ready the sketch stays checking until the user clicks ` +
    `"Gesehen, wieder bereit" in Studio; only then can it merge, so never tell the user it can merge before that.`
  );
}

/**
 * @param {Map<string, WorkEntry>} work
 * @param {{ designRoot: string, product: string, sketch: string, verbose?: boolean, planned?: PlannedSketch }} options
 */
async function addSketchWork(work, { designRoot, product: name, sketch, verbose, planned }) {
  const dir = sketchDirOf(designRoot, name, sketch);
  const file = join(dir, 'sketch.json');
  const isPlanned = planned?.sketch === sketch;
  if (!isPlanned) {
    if (!existsSync(file)) return;
    if (!isLayoutV2Sketch(dir)) return;
  }

  const json = isPlanned ? planned.json : /** @type {SketchJson} */ (readJson(file));
  const label = `${name}/${sketch}`;
  const known = new Set(work.keys());
  const containerText = changeContainerTextOf(json.change?.containers);
  const host = parentHostOf(designRoot, name, json);
  if (host && !host.importsChild) {
    work.set(`host ${label} ${host.entry}`, {
      detail: hostSwapTextOf(label, json.target ?? '', host, pieceOfDirection(dir, 'a')),
    });
    return;
  }
  const adaptText = adaptTextOf(label, dir, json);
  const ready = readyCommandOf(name, sketch);
  const describe = describeArgsOf(name, sketch, '"<key>"');
  if (adaptText) work.set(`adapt ${label} ${json.recheck?.checkedAt}`, { next: ready, detail: adaptText });
  const request = json.roundRequest;
  if (request) {
    const round = lastRoundOf(json);
    const keys = directionKeysOf(dir, json).filter((key) => roundOf(json, key) === round);
    const directions = keys.map((key) =>
      json.variantInfo?.[key]?.from ? `${key} from ${json.variantInfo[key].from}` : key,
    );
    const texts = new Map(notesOf(designRoot, name).map(({ id, note }) => [id, note.text]));
    const notes = request.comments.map((id) => `${id} ${JSON.stringify(texts.get(id) ?? '')}`);
    const addressed = addressedCommandOf(name, sketch, round);
    const requested = notesOf(designRoot, name).filter(({ id }) => request.comments.includes(id));
    const moreDirections =
      json.mode === 'work-out' && keys.length < 3 && requested.some(({ note }) => note.sketch?.whole)
        ? `. When a note asks for more variants or options, first run ${agentCommand} round --product ${name} ` +
          `--sketch ${sketch} --directions: it widens ${round} to three directions for the user to pick from, never ` +
          'several options in one direction'
        : '';
    work.set(`round ${label} ${round} ${request.requestedAt}`, {
      own: request.by === 'agent',
      steps: [
        { text: `Fill the new directions: ${keys.map((key) => join(dir, key)).join(', ')}` },
        ...keys.map((key) => describeArgsOf(name, sketch, key)),
      ],
      next: addressed,
      detail:
        `Round request ${label} ${round} directions ${directions.join(', ')} notes ${notes.join(', ')}. ` +
        `Folders ${keys.map((key) => join(dir, key)).join(', ')}: fill the new directions; ` +
        describeThenOf(name, sketch, addressed) +
        (containerText ? `. ${containerText}` : '') +
        combineTextOf(label, round, dir, json, request.widths) +
        combinedWorkOutTextOf(label, round, dir, json) +
        moreDirections,
    });
  }

  const unready = json.status !== 'ready' && json.status !== 'checking';
  const subParts = json.change && json.mode && unready ? subPartStepOf(designRoot, name, sketch, json) : null;
  const newCaseHome = await newCaseHomeTextOf(designRoot, name, sketch, json);
  for (const [key, entry] of subParts?.creates ?? []) work.set(key, entry);
  if (subParts?.waits.length) {
    work.set(`mode ${label} change waits ${subParts.waits.join(' ')}`, {
      detail:
        `Change ${label} mode ${json.mode} waits for its open sub-sketches ${subParts.waits.join(', ')}: the user merges ` +
        'each in Studio, alone, before the page is worked out. Until then change the page only where a sub-sketch line ' +
        'asks for its import.',
    });
  } else if (json.change && json.mode && unready) {
    const keys = directionKeysOf(dir, json);
    const notes = new Map(notesOf(designRoot, name).map(({ id, note }) => [id, note]));
    const changeNotes = json.change.notes.map(
      (id) => /** @type {Pick<NoteFile, 'text' | 'by'>} */ (notes.get(id) ?? { text: '' }),
    );
    const asked = changeNotes.map(({ text }) => JSON.stringify(text)).join(', ');
    const askedBy = notesOwnerOf(changeNotes);
    const picked = json.mode === 'work-out' ? json.direction?.variant : undefined;
    const workKey = keys.find((key) => roundOf(json, key) === lastRoundOf(json)) ?? 'a';
    const workFrom = json.variantInfo?.[workKey]?.from;
    const importsMerged = subParts?.merged.length && !subParts.creates.length ? subParts.merged : [];
    const pageAxes = json.mode === 'work-out' ? pageAxesTextOf(json) : '';
    work.set(
      `mode ${label} ${json.mode}${picked ? ` ${picked}` : json.mode === 'work-out' && workKey !== 'a' ? ` ${workKey}` : ''}${json.sdkMerged ? ` sdk ${json.sdkMerged.at}` : ''}` +
        (importsMerged.length ? ` sub-parts ${importsMerged.join(' ')}` : '') +
        (pageAxes && json.axes ? ` axes ${json.axes.rows} ${json.axes.columns ?? ''}`.trimEnd() : ''),
      {
        next: json.waitsFor || request ? undefined : json.mode === 'work-out' ? ready : describe,
        detail:
          (json.mode === 'work-out' ? `${finishTextOf(name, sketch)} ` : '') +
          (picked
            ? `Change ${label} mode work-out: the user picked direction ${picked}: work out only direction ${picked} ` +
              `in ${join(dir, picked)}${asked ? ` for ${askedBy} ${asked}` : ''}; draw no other direction. `
            : json.mode === 'work-out'
              ? `Change ${label} mode work-out: ${asked ? `apply ${askedBy} ${asked} to` : 'work out'} ` +
                `direction ${workKey} in ${join(dir, workKey)} ` +
                (workFrom
                  ? `(${workKey} starts as a copy of ${workFrom}). `
                  : `(${workKey} starts as the merged ${json.change.part}). `)
              : json.scope
                ? roundScopeTextOf(label, keys, asked, json.change.part, json.scope)
                : `Change ${label} mode three-directions: draw ${keys.filter((key) => roundOf(json, key) === lastRoundOf(json)).join(', ')} as clearly different ` +
                  `${asked ? `ways to apply ${askedBy} ${asked}` : 'ways to change it'} ` +
                  `(each starts as the merged ${json.change.part}) and run describe for each. `) +
          (containerText ? `${containerText} ` : '') +
          (json.change.override
            ? `It overrides the SDK's ${json.change.override.className} (@ethlete/components ` +
              `${json.change.override.sdkVersion}) for the user's reason ${JSON.stringify(json.change.override.reason)}: ` +
              'a holds it as the Sdk piece with the installed template and styles; change only that piece. '
            : '') +
          `Keep every input and switch the part has. ${asked ? `${newControlTextOf(name, [asked])} ` : ''}${NEW_STATE_SWITCH_TEXT} ` +
          `${newCaseHome ? `${newCaseHome} ` : ''}${pageAxes ? `${pageAxes} ` : ''}Studio ` +
          'shows the merged part before and the direction after side by side, and on ready lists only the ' +
          `switch cases whose render changes. ${readyStepOf(dir, json, name, sketch)}` +
          (json.waitsFor
            ? ` It waits for the SDK change ${json.waitsFor.product}/${json.waitsFor.sketch}: the user merges it first.`
            : json.sdkMerged
              ? ` ${sdkMergedTextOf(designRoot, name, json.change.part, json.sdkMerged)}: draw the after state with it.`
              : sdkChangeHintOf(designRoot, name, json.change.part, changeNotes)
                ? `\n${sdkChangeHintOf(designRoot, name, json.change.part, changeNotes)}.`
                : '') +
          (importsMerged.length ? `\n${subPartImportsTextOf(designRoot, name, importsMerged)}` : '') +
          (json.mode === 'work-out' ? clickTargetTextOf(join(dir, workKey, DIRECTION_ENTRY)) : ''),
      },
    );
  } else if (json.change && json.sdkMerged && unready) {
    work.set(`sdk merged ${label} ${json.sdkMerged.at}`, {
      detail:
        `Change ${label}: ${sdkMergedTextOf(designRoot, name, json.change.part, json.sdkMerged)}. The user now ` +
        'chooses in Studio how the change goes on; keep wait running, it hands out the choice.',
    });
  } else if (json.mode === 'work-out' && combinesWidths(json) && unready) {
    const picked = json.direction?.variant ?? 'a';
    work.set(`mode ${label} combined work-out ${picked}`, {
      next: request ? undefined : ready,
      detail:
        `${finishTextOf(name, sketch)} Page ${label} mode work-out: work out only the combined direction ${picked} in ${join(dir, picked)}, ` +
        'one page for every width with container queries; draw no other direction. ' +
        readyStepOf(dir, json, name, sketch),
    });
  } else if (json.mode === 'work-out' && !json.parent && unready) {
    const openChildren = openChildrenOf(designRoot, name, sketch, planned);
    const picked = json.direction?.variant ?? 'a';
    const ownPart = json.target?.split('@')[0];
    const imports =
      verbose && !openChildren.length
        ? piecedPartsOf(designRoot, name)
            .filter(({ part }) => part !== ownPart)
            .flatMap((part) => {
              const pieces = part.exports.filter(({ isDefault }) => !isDefault);
              return pieces.length
                ? pieces.map((partExport) => `${part.part} ${partExport.name}: ${importLineOf(part, partExport)}`)
                : [
                    `${part.part}: a board only, no piece to import; if the parent draws it, keep that drawing and ` +
                      'open no edit of it: only a user note asks for one; never a sub-sketch',
                  ];
            })
        : [];
    if (openChildren.length)
      work.set(`mode ${label} parent waits ${openChildren.join(' ')}`, {
        detail:
          `Parent ${label} mode work-out waits for its open sub-sketches ${openChildren.join(', ')}: ` +
          'the user merges each in Studio before the parent is worked out.',
      });
    else
      work.set(`mode ${label} parent work-out`, {
        next: request ? undefined : ready,
        detail:
          `${finishTextOf(name, sketch)} Parent ${label} mode work-out: every sub-sketch is ${json.discarded?.length ? 'merged or discarded' : 'merged'}. Work out the picked direction ${picked} ` +
          `in ${join(dir, picked)}: replace each inline drawing of a merged part by an import of it, ` +
          'declare `export const switches` only for states the part itself has as inputs, never for a state ' +
          'of a part it imports (colour is never a switch); a part with no state of its own declares no ' +
          `switches. ${readyStepOf(dir, json, name, sketch)}` +
          (imports.length ? ` Merged parts:${imports.map((line) => `\n  ${line}`).join('')}` : ''),
      });
  } else if (json.mode && unready) {
    const keys = directionKeysOf(dir, json);
    const target = json.target?.split('@')[0];
    const board = mergedPartsOf(designRoot, name).some(({ part }) => part === target);
    const start = board
      ? `it starts as the merged board of ${target}: keep its look`
      : 'it is already cut down to this part: keep it as is';
    const keep = keptPieceLineOf(dir);
    work.set(`mode ${label} ${json.mode}`, {
      next: request ? undefined : json.mode === 'work-out' ? ready : describe,
      detail:
        json.mode === 'work-out'
          ? `${finishTextOf(name, sketch)} Sub-sketch ${label} mode work-out: work out direction a in ${join(dir, 'a')} ` +
            `(${start}). Export the part as a named ` +
            'component class, the piece the parent imports; the default export is the board and shows the ' +
            'piece through its tag. Give the piece every state it can have as input()s, pass them through ' +
            'the board, and list each one with its values in the `export const switches` stub ' +
            '(colour is never a switch). Studio shows one switch per key; ready refuses while a combination fails to render. ' +
            readyStepOf(dir, json, name, sketch)
          : `Sub-sketch ${label} mode three-directions: draw ${keys.filter((key) => key !== 'a').join(', ')} as clearly ` +
            `different directions, each in its folder in ${dir}, in the parent's look (each starts as a copy of a; ` +
            `leave a as it is, the parent's version to compare against: ${start})` +
            `${keep ? `; ${keep}` : ''}. ` +
            readyStepOf(dir, json, name, sketch),
    });
  }

  const picked = json.direction?.variant ?? '<key>';
  if (unready)
    for (const { name: part, reason, at } of json.discarded ?? []) {
      const next =
        `describe --product ${name} --sketch ${sketch} --direction ${picked} ` +
        `--description "<the proposal, at most ${DESCRIPTION_MAX} characters>" ` +
        `--cost "<what building it takes, at most ${COST_MAX} characters>"`;
      work.set(`discarded ${label} ${part} ${at}`, {
        next,
        detail:
          `Discarded ${part} of ${label}: ${JSON.stringify(reason)}. If the reason keeps the part's job, name that ` +
          `job in a few words (for example: search), run ${agentCommand} lookup --product ${name} --instead-of ${part} <job words> ` +
          'and propose the SDK control it finds; never a new part, a text link or plain text. If the reason drops ' +
          'the job, propose the parent without it. Before you draw, put the proposal where the user sees it in Studio: ' +
          'run this one command on its own, never chained with another command: ' +
          `${agentCommand} ${next}, both in the user's language. ` +
          'Then redraw the parent as proposed: change only what the discard touches and keep the rest of the ' +
          `picked direction ${picked} as it is.`,
      });
    }

  const awaited = awaitedBlocksOf(designRoot, name, sketch, json);
  const awaitedDirection = json.direction?.variant ?? mergedDirectionOf(dir, json);
  if (awaitedDirection && awaited && 'blocks' in awaited)
    for (const block of awaited.blocks) {
      const [layer, blockName = ''] = block.split('/');
      const next = `create --product ${name} --parent ${sketch} --layer ${layer} --name ${blockName}`;
      const repeats = awaited.repeats?.[block];
      const why = repeats
        ? `direction ${awaitedDirection} of ${label} draws ${repeats} by hand: one ${block} draws the item once, and the merge waits for that sub-sketch`
        : `the block ${block} has no merged part${buildsOnSdk(designRoot, name) ? ' and no SDK hit' : ''}`;
      const lead = json.direction
        ? `The user picked direction ${awaitedDirection} of ${label}`
        : `Sub-sketch ${label} is ready`;
      work.set(`pick ${label} ${json.direction?.decidedAt ?? awaitedDirection} ${block}`, {
        next,
        detail:
          `${lead}: ${why}. Run ${agentCommand} create --product ${name} ` +
          `--parent ${sketch} --layer ${layer} --name ${blockName}: it draws the block from the markup of the picked ` +
          `direction ${awaitedDirection} (${join(dir, awaitedDirection)}).`,
      });
    }

  if (json.direction && awaited && 'unnamed' in awaited) {
    const picked = json.direction.variant;
    work.set(`pick ${label} ${json.direction.decidedAt}`, {
      next: `create --product ${name} --parent ${sketch} --layer "<elements|components>" --name "<block>"`,
      detail:
        `The user picked direction ${picked} of ${label}. Name the loose blocks of direction ${picked} ` +
        `(${join(dir, picked)}) and run ${agentCommand} create --product ${name} --parent ${sketch} ` +
        '--layer <elements|components> --name <block> for each; a block is an element or a component, never a page.',
    });
  }

  const open = openNotesOf(designRoot, name, json);
  const unpickedWidths = json.widthPicks
    ? productWidthsOf(designRoot, name)
        .map((width) => width.name)
        .filter((width) => !json.widthPicks?.[width])
    : [];
  if (open.length && !request && unpickedWidths.length) {
    work.set(`start ${label} ${open.map(({ id }) => id).join(' ')} widths ${unpickedWidths.join(' ')}`, {
      detail:
        `Round ${label} waits for the user: pick a direction for ${unpickedWidths.join(' and ')} in Studio; ` +
        'round refuses until every width has a pick. Tell the user, start no round.',
    });
  } else if (open.length && !request && open.some(({ note }) => note.sketch?.whole && note.sketch.round)) {
    const roundCommand = `round --product ${name} --sketch ${sketch}`;
    const from = open.every(({ note }) => note.sketch?.round) ? ' --from "<directions the note names>"' : '';
    const moreDirections =
      json.mode === 'work-out'
        ? `; when the note asks for more variants or options, run ${agentCommand} ${roundCommand} --directions ` +
          'instead: it draws three directions for the user to pick from, never several options in one direction'
        : '';
    work.set(`start ${label} ${open.map(({ id }) => id).join(' ')}`, {
      next: `${roundCommand}${from}`,
      detail: `Start round ${label} for the whole-sketch note: ${agentCommand} ${roundCommand}${from}${moreDirections}`,
    });
  } else if (open.length && !request) {
    work.set(`start ${label} ${open.map(({ id }) => id).join(' ')}`, {
      detail:
        `Notes on ${label} collected: the user starts the round with "Neue Runde" in Studio. Run round yourself ` +
        'only when the user agrees to one in chat, with --note and their words; otherwise start no round and ' +
        'change no direction until wait reports the round request.',
    });
  }

  const roundKey = request && `round ${label} ${lastRoundOf(json)} ${request.requestedAt}`;
  const carriedHints = new Set();
  for (const { id, note } of open) {
    const hints =
      `${newControlTextOf(name, [note.text])} ${ownPartTextOf(name, sketch, id, Boolean(json.direction))}` +
      (newCaseHome ? ` ${newCaseHome}` : '');
    if (request?.comments.includes(id)) {
      carriedHints.add(hints);
      work.set(`note ${label} ${id}`, { detail: '' });
      continue;
    }
    const noted = note.sketch?.round ? '-' : (note.sketch?.variant ?? '-');
    const round = note.sketch?.round ?? roundOf(json, noted);
    const folders = (noted === '-' ? directionKeysOf(dir, json).filter((key) => roundOf(json, key) === round) : [noted])
      .map((key) => join(dir, key))
      .join(', ');
    const width = note.width ? ` at ${note.width}` : '';
    work.set(`note ${label} ${id}`, {
      detail:
        `Note ${label} ${round} ${id} direction ${noted}${width} folder ${folders} ${JSON.stringify(note.text)}. ` +
        hints,
    });
  }
  const roundEntry = roundKey && work.get(roundKey);
  if (roundEntry && carriedHints.size) roundEntry.detail += `. ${[...carriedHints].join(' ')}`;

  const ownWork = [...work.keys()].some((key) => !known.has(key));
  if (json.status === 'in progress' && !json.mode && !request && !json.direction && !json.change && !ownWork) {
    const stubs = directionKeysOf(dir, json).filter((key) => {
      const entry = join(dir, key, DIRECTION_ENTRY);
      return existsSync(entry) && readFileSync(entry, 'utf8').includes('template: ``');
    });
    work.set(`${UNREADY}${label}`, {
      next: undescribedKeysOf(dir, json).length ? describe : ready,
      detail:
        `Still open, Studio waits: ${label}: ` +
        (stubs.length
          ? `draw ${stubs.join(', ')} in ${dir}. ${readyStepOf(dir, json, name, sketch)}`
          : readyStepOf(dir, json, name, sketch).replace(/^Then r/u, 'R')),
    });
  }
}

/**
 * True when an open sketch of the product is the parent of the merged part or draws a tag named like it, so its
 * agent needs the part's import line.
 * @param {string} designRoot
 * @param {string} product
 * @param {string} part
 * @param {string | undefined} parent
 */
function openSketchUsesPart(designRoot, product, part, parent) {
  const leaf = part.split('/').pop() ?? part;
  const tag = new RegExp(`(?<![\\w-])${leaf}(?![\\w-])`, 'u');
  return openSketchesOf(designRoot, product).some(({ sketch, target }) => {
    if (parent && target === parent) return true;
    const dir = sketchDirOf(designRoot, product, sketch);
    const json = /** @type {SketchJson} */ (readJson(join(dir, 'sketch.json')));
    return directionKeysOf(dir, json).some((key) => {
      const entry = join(dir, key, DIRECTION_ENTRY);
      return existsSync(entry) && tag.test(readFileSync(entry, 'utf8'));
    });
  });
}

/**
 * One line per merged part of the product (every product without one), keyed by its merge time, so `wait` wakes on
 * a new merge or a re-merge: of a part an open sketch uses, or of the product colours.
 * @param {WorkOptions} options
 * @returns {Map<string, WorkEntry>}
 */
function mergesOf({ designRoot, product }) {
  return new Map(
    (product ? [product] : subdirectories(designRoot)).flatMap((name) =>
      mergedNamesOf(designRoot, name).map(({ part, variant, round, mergedAt, parent, decidedBy }) => [
        `merged ${name} ${part} ${mergedAt ?? ''}`,
        {
          merge: true,
          ...(openSketchUsesPart(designRoot, name, part, parent)
            ? { next: `lookup --product ${name} ${part}` }
            : decidedBy === 'user'
              ? {}
              : { own: true }),
          detail:
            `Merged ${name}/${part.replace('/', '-')}` +
            (variant ? ` from direction ${variant}${round ? ` (${round})` : ''}` : ''),
        },
      ]),
    ),
  );
}

/** @param {WorkOptions} options */
const allMergeIdsOf = (options) => new Set(mergesOf({ ...options, product: undefined }).keys());

/** @param {string} part @param {string} css @returns {string | null} */
const colourEditTextOf = (part, css) => {
  const placeholders = colourPlaceholdersOf(css);
  if (placeholders.length) {
    const swaps = placeholders.map(({ token, label }) => `${token} → ${label}`).join(', ');
    return `Ersetze die neutralen Platzhalter durch die Farbrollen des Produkts (${swaps}).`;
  }
  const logoColours = foundationOf(part)?.ownColours
    ? logoColoursOf(css).filter(({ value }) => !value.includes('var(--'))
    : [];
  if (!logoColours.length) return null;
  const own = logoColours.map(({ name, value }) => `--logo-${name} ${value}`).join(', ');
  return `Ersetze die eigenen Logo-Farben durch die Farbrollen des Produkts (${own}).`;
};

/**
 * Swaps the placeholders and own logo colours of a merged part that name one colour role, in place, and records the new
 * content hash; leaves the part alone while a sketch edits it.
 * @param {{ designRoot: string; product: string; part: string; file: string }} options
 */
function swapColourRolesOf({ designRoot, product, part, file }) {
  const source = readFileSync(file, 'utf8');
  const colorsFile = join(designRoot, product, COLOURS_PART, DIRECTION_ENTRY);
  const swapped = withColourRolesSwapped(source, {
    ownColours: !!foundationOf(part)?.ownColours,
    accentTheme: existsSync(colorsFile) ? accentThemeOf(readFileSync(colorsFile, 'utf8')) : undefined,
  });
  if (swapped === source) return;

  writeFileMaking(file, swapped);
  const mergedFile = join(designRoot, product, 'merged.json');
  const merged = readJson(mergedFile);
  const entry = merged[part];
  if (entry && typeof entry === 'object')
    writeFileMaking(mergedFile, jsonText({ ...merged, [part]: { ...entry, hash: partHashOf(dirname(file)) } }));
}

/** @param {string} folder */
const sketchFilesIn = (folder) =>
  existsSync(folder)
    ? readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
    : [];

/** @param {string} dir */
function swapSketchColourRoles(dir) {
  const file = join(dir, 'sketch.json');
  const json = /** @type {SketchJson & { readyAt?: string }} */ (readJson(file));
  const keys = directionKeysOf(dir, json);
  const variantInfo = { ...json.variantInfo };
  const folders = [...keys, 'shared'].map((key) => ({ key, files: sketchFilesIn(join(dir, key)) }));
  const readyAt = json.readyAt ? Date.parse(json.readyAt) : Infinity;
  const refreshReady =
    json.status === 'ready' && folders.every(({ files }) => files.every((path) => statSync(path).mtimeMs <= readyAt));
  let latestWrite = 0;
  let copiesChanged = false;

  for (const { key, files } of folders) {
    const edits = files
      .filter((path) => /\.(?:[cm]?[jt]s|html|css|scss|less|sass|svg)$/u.test(path))
      .flatMap((path) => {
        const source = readFileSync(path, 'utf8');
        const swapped = withColourRolesSwapped(source, { ownColours: false });
        return source === swapped ? [] : [{ path, swapped }];
      });
    if (!edits.length) continue;

    const folder = join(dir, key);
    const info = variantInfo[key];
    const untouchedCopy = info?.copyHash && info.copyHash === partHashOf(folder);
    for (const { path, swapped } of edits) {
      writeFileMaking(path, swapped);
      latestWrite = Math.max(latestWrite, statSync(path).mtimeMs);
    }
    if (untouchedCopy) {
      variantInfo[key] = { ...info, copyHash: partHashOf(folder) };
      copiesChanged = true;
    }
  }

  if (copiesChanged || (latestWrite && refreshReady)) {
    writeFileMaking(
      file,
      jsonText({
        ...json,
        ...(copiesChanged ? { variantInfo } : {}),
        ...(latestWrite && refreshReady ? { readyAt: new Date(Math.ceil(latestWrite)).toISOString() } : {}),
      }),
    );
  }
}

/** @param {WorkOptions} options @returns {Promise<WorkEntry[]>} */
export async function placeholderEditsOf({ designRoot, product }) {
  const work = [];
  for (const name of product ? [product] : subdirectories(designRoot)) {
    const merged = mergedNamesOf(designRoot, name);
    if (!merged.some(({ isTheme }) => isTheme)) continue;

    for (const { sketch } of openSketchesOf(designRoot, name))
      swapSketchColourRoles(sketchDirOf(designRoot, name, sketch));

    for (const { part, file, isTheme } of merged) {
      if (isTheme || !existsSync(file)) continue;
      const sketch = openEditSketchOf(designRoot, name, part);
      if (!sketch) swapColourRolesOf({ designRoot, product: name, part, file });
      const source = readFileSync(file, 'utf8');
      const noteSource = sketch ? withColourRolesSwapped(source, { ownColours: false }) : source;
      const text = colourEditTextOf(part, cssOf(noteSource).join('\n'));
      if (!text) continue;

      if (sketch) {
        const json = /** @type {SketchJson} */ (readJson(join(sketchDirOf(designRoot, name, sketch), 'sketch.json')));
        const alreadyNoted = notesOf(designRoot, name).some(
          ({ id, note }) =>
            note.part === part &&
            note.text === text &&
            (json.change?.notes.includes(id) ||
              (note.sketch && note.sketch.target === json.target && note.sketch.createdAt === json.createdAt)),
        );
        if (alreadyNoted) continue;
        const result = writeNote({
          designRoot,
          product: name,
          sketch,
          text,
          on: { round: lastRoundOf(json) },
          write: writeFileMaking,
          by: 'studio',
        });
        if (!result.ok) throw new Error(result.reason);
      } else {
        if (!openPartNotesOf(designRoot, name, part).some(({ note }) => note.text === text)) {
          const result = writePartNote({ designRoot, product: name, part, text, write: writeFileMaking, by: 'studio' });
          if (!result.ok) throw new Error(result.reason);
        }
        await editPart({ designRoot, product: name, part });
      }
      work.push({ detail: `After the colour merge in ${name}/${part}: ${text}` });
    }
  }
  return work;
}

/**
 * The merge lines of the product no earlier `wait` or `open` printed, marked as told.
 * @param {WorkOptions} options
 */
export function unreportedMergesOf(options) {
  const all = allMergeIdsOf(options);
  const reported = reportedMergesOf(options.designRoot, all);
  const fresh = [...mergesOf(options)].filter(([id]) => !reported.has(id));
  recordReportedMerges(
    options.designRoot,
    fresh.map(([id]) => id),
    all,
  );
  return fresh;
}

/**
 * Workaround: on Linux, Node 24's `fs.watch(dir, { recursive: true })` reports the first atomic rename-over of a
 * file and none of the later ones (nodejs/node recursive watch gap), so every directory gets its own watcher.
 * Delete this once Node reports repeated renames of one file.
 * @param {string} root
 * @param {() => void} onChange
 * @param {(error: unknown) => void} onError
 */
function watchTree(root, onChange, onError) {
  /** @type {Map<string, import('node:fs').FSWatcher>} */
  const watchers = new Map();
  let closed = false;

  /** @param {string} dir */
  const drop = (dir) => {
    watchers.get(dir)?.close();
    watchers.delete(dir);
  };

  /** @param {string} dir */
  const add = (dir) => {
    if (closed || watchers.has(dir)) return;
    try {
      const watcher = watch(dir, () => {
        scan(dir);
        onChange();
      });
      watcher.on('error', (error) => {
        if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') onError(error);
        drop(dir);
      });
      watchers.set(dir, watcher);
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') onError(error);
      return;
    }
    scan(dir);
  };

  /** @param {string} dir */
  const scan = (dir) => {
    try {
      for (const entry of readdirSync(dir, { withFileTypes: true }))
        if (entry.isDirectory()) add(join(dir, entry.name));
    } catch {
      drop(dir);
    }
  };

  add(root);
  return {
    close() {
      closed = true;
      for (const watcher of watchers.values()) watcher.close();
    },
  };
}

/**
 * @param {WorkOptions & { timeout?: string }} options
 * @returns {Promise<Map<string, WorkEntry>>}
 */
export async function waitForWork(options) {
  const timeout = options.timeout === undefined ? undefined : Number(options.timeout) * 1000;
  if (timeout !== undefined && !(timeout >= 1 && timeout <= 2_147_483_647)) {
    throw new Error('--timeout needs a positive number of seconds within the timer range.');
  }

  const reported = reportedMergesOf(options.designRoot, allMergeIdsOf(options));
  const workAndMerges = async () => {
    const merges = [...mergesOf(options)].filter(([id]) => !reported.has(id));
    return new Map([...(await openWork(options)), ...merges]);
  };
  return new Promise((resolveWait, reject) => {
    let done = false;
    let checking = false;
    let checkAgain = false;
    const sdkRoot = sdkRootOf();
    const sdkDesign = sdkRoot && options.product !== SDK_PRODUCT ? join(designRootOf(sdkRoot), SDK_PRODUCT) : null;
    const watchers = [
      options.designRoot,
      ...(sdkDesign && !sdkDesign.startsWith(options.designRoot) ? [sdkDesign] : []),
    ].map((root) => watchTree(root, check, (error) => finish(undefined, error)));
    const timer = timeout === undefined ? undefined : setTimeout(() => finish(), timeout);
    console.error('Waiting for new round requests or notes.');
    check();

    /**
     * @param {Map<string, WorkEntry>} [work]
     * @param {unknown} [error]
     */
    function finish(work = new Map(), error) {
      done = true;
      clearTimeout(timer);
      for (const watcher of watchers) watcher.close();
      if (error) reject(error);
      else resolveWait(work);
    }

    function check() {
      if (done) return;
      if (checking) {
        checkAgain = true;
        return;
      }
      checking = true;
      workAndMerges()
        .then(async (work) => {
          const told = toldWorkOf(options.designRoot);
          const untold = [...work].filter(([id]) => !told.has(id) && !id.startsWith(UNREADY));
          if (!untold.some(([, entry]) => !entry.own)) return;
          const still = await workAndMerges();
          const merged = [...mergesOf(options)].filter(([id]) => !reported.has(id) && !told.has(id));
          const fresh = [...new Map([...untold.filter(([id]) => still.has(id)), ...merged])];
          if (!fresh.some(([, entry]) => !entry.own)) return;
          recordReportedMerges(
            options.designRoot,
            fresh.map(([id]) => id),
            allMergeIdsOf(options),
          );
          await recordToldWork(
            options,
            fresh.map(([id]) => id),
          );
          finish(new Map(fresh));
        })
        .catch((error) => {
          if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') finish(undefined, error);
        })
        .finally(() => {
          checking = false;
          if (!checkAgain) return;
          checkAgain = false;
          check();
        });
    }
  });
}

/**
 * @param {string} product
 * @param {string} sketch
 */
function finishTextOf(product, sketch) {
  return `Finish with ${readyCommandOf(product, sketch)} (Studio waits on it).`;
}

/**
 * @param {Map<string, WorkEntry>} work
 * @param {Map<string, WorkEntry>} [shown]
 */
export function stillOpenWorkOf(work, shown = new Map()) {
  return [...work]
    .filter(([key, { next }]) => next && !shown.has(key))
    .flatMap(([key, { next, detail }]) => {
      if (key.startsWith(UNREADY)) return [{ next, detail }];
      const [, product, sketch] = /^mode ([^/\s]+)\/(\S+) (?:combined |parent )?work-out(?: |$)/u.exec(key) ?? [];
      return product && sketch
        ? [{ next, detail: `Still open, Studio waits: ${product}/${sketch}: run ${next} when done.` }]
        : [];
    });
}

/**
 * @param {object} output
 * @param {WorkOptions} output.options
 * @param {WorkEntry[]} output.work
 * @param {WorkEntry[]} [output.stillOpen]
 * @param {boolean} [output.timedOut]
 * @param {boolean} [output.waiting]
 */
export async function printWork({ options, work, stillOpen = [], timedOut = false, waiting = false }) {
  const steps = [...work, ...stillOpen].flatMap(({ steps = [], next }) => (next ? [...steps, next] : steps));
  const commands = [...new Map(steps.map((step) => [typeof step === 'string' ? step : step.text, step])).values()];
  const project = options.project && resolve(options.project);
  const projectArg =
    project && project !== projectRootAbove(process.cwd()) ? ` --project ${shellArgumentOf(project)}` : '';
  console.log(
    userLanguageLineOf(options.designRoot, options.product ? [options.product] : subdirectories(options.designRoot)),
  );
  if (commands.length) console.log('Do now:');
  for (const [index, command] of commands.entries())
    console.log(
      typeof command === 'string'
        ? `${index + 1}. ${agentCommand} ${command}${projectArg}`
        : `${index + 1}. ${command.text}`,
    );
  console.log(`Then: ${waitHint('re-arm wait in the background')}`);

  const quiet = waiting && !options.verbose;
  const toldLines = quiet ? reportedLinesOf(options.designRoot) : new Set();
  const currentLines = new Set();
  let skipped = 0;
  const isNew = (/** @type {string} */ text) => {
    const id = createHash('sha1').update(text).digest('hex').slice(0, 16);
    const fresh = !currentLines.has(id) && !toldLines.has(id);
    currentLines.add(id);
    if (!fresh) skipped++;
    return fresh;
  };
  const printOnce = (/** @type {string} */ text) => {
    if (!quiet || isNew(text)) console.log(text);
  };
  for (const { detail } of stillOpen) if (!quiet || isNew(detail)) console.log(detail);
  for (const { detail } of work) if (detail) console.log(detail);
  if (!work.length) console.log(timedOut ? 'Timed out waiting for new work.' : 'No open round requests or notes.');
  else printMergedParts(options.designRoot, options.product, { verbose: options.verbose ?? false });
  for (const line of briefLinesOf(options)) printOnce(line);
  if (work.length || stillOpen.length)
    for (const name of options.product ? [options.product] : subdirectories(options.designRoot))
      for (const line of [
        ...sampleSetLinesOf(options.designRoot, name),
        ...buildSampleDataLinesOf(options.designRoot, name),
        ...(buildsOnSdk(options.designRoot, name) ? controlPartLinesOf(sdkControlPartsOf(options.designRoot)) : []),
      ])
        printOnce(line);
  for (const line of await sortLinesOf(options)) console.log(line);
  const afterMerge = work.some(({ merge }) => merge);
  for (const line of missingLinesOf({ ...options, verbose: !waiting || (options.verbose ?? false), waiting }))
    if (isNew(line) || !quiet || afterMerge) console.log(line);
  if (waiting) {
    const { designRoot, product } = options;
    for (const name of product ? [product] : subdirectories(designRoot)) {
      if (!productThemeEntriesOf(designRoot, name).length) {
        printOnce(`${name}: ${colourGuidanceOf(buildsOnSdk(designRoot, name), name)} ${logoColourGuidance}`);
        continue;
      }
      const themeTokens = await themeTokensTextOf(designRoot, name);
      if (themeTokens) printOnce(themeTokens);
    }
  }
  if (!quiet) return;
  recordReportedLines(options.designRoot, currentLines);
  if (skipped) console.log(`${skipped} hints as before (brief, rules, open work): wait --verbose prints them again.`);
}
