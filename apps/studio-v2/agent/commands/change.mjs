import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createJiti } from 'jiti';
import { join, resolve } from 'node:path';
import {
  chooseSubSketchMode,
  designRootOf,
  directionKeysOf,
  directionSelectorOf,
  editSelectorOf,
  emptyDirectionSource,
  notesDirOf,
  notesOf,
  discardedChangesFileOf,
  discardedChangesOf,
  openPartNotesOf,
  partHashOf,
  readJson,
  SDK_MERGED_DIR,
  SDK_PRODUCT,
  sdkRootOf,
  sketchDirOf,
  subdirectories,
  withBoardSelector,
  writeFileMaking,
} from '../../server/sketch-actions.mts';
import {
  elementCopiesOf,
  restyleRulesOf,
  sharedControlStylesOf,
  unusedRestylesOf,
  withoutRestyles,
} from '../../server/element-copies.mts';
import { productThemeTokenLines, scaleVarsOfPart, themeCssModuleOf } from '../../server/product-theme.mts';
import { firstPartSeedStylesOf } from '../../server/first-part-foundations.mts';
import { requiredFoundationOf } from '../../server/foundations.mts';
import {
  importLineOf,
  mergedNamesOf,
  mergedPartUsersOf,
  mergedPartsOf,
  namedPieceIn,
  partImportPathOf,
  sdkImportLineOf,
} from '../../server/merged-parts.mts';
import { writeNamedPiece } from '../../server/named-piece.mts';
import { isSameProject } from '../../server/part-cases.mts';
import {
  beginRebuild,
  publishRebuild,
  rebuildStateOf,
  startRebuildRound,
  writeRebuildVerdicts,
} from '../../server/part-rebuild.mts';
import {
  buildsOnSdk,
  SDK_BASE,
  sdkComponentsOf,
  sdkTemplateOf,
  sdkUsageMarkupOf,
  sdkUsageTagOf,
} from '../part-lookup.mjs';
import { rebuildVerdictsOf } from '../../server/cell-picture.mts';
import { overrideSdkComponent } from '../../server/sdk-override.mts';
import { directionSdkOf } from '../../server/sdk-override-users.mts';
import { DIRECTION_ENTRY } from '../../server/sketch-store.mts';
import { containerWidthsOf } from '../../server/container-widths.mts';
import { timeStep } from '../../server/step-times.mts';
import { noThemeHintOf, printFoundationTokenHint, printNamedPieceRule } from './create.mjs';
import { sortStepOf } from './round.mjs';
import {
  NEW_STATE_SWITCH_TEXT,
  PIECE_IMPORT_TEXT,
  agentCommand,
  changeContainerTextOf,
  describeCommandOf,
  deleteOldLayoutSketch,
  describeThenOf,
  newControlTextOf,
  openSketchesOf,
  partsChangeNextOf,
  readyCommandOf,
  readyStepOf,
  requireName,
  shellArgumentOf,
  workspaceRoot,
  writeJson,
  writeText,
} from './shared.mjs';
import { recordPlannedWork, writePlanned } from './work.mjs';

/** @import { EditOptions, SdkChangeOptions, SketchJson, WorkOptions } from './shared.mjs' */

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} part
 * @param {string[]} [quotedNotes] the user's notes, quoted directly above the hint
 */
export function sdkChangeHintOf(designRoot, product, part, quotedNotes = []) {
  if (!buildsOnSdk(designRoot, product)) return '';
  const used = sdkComponentsOf(designRoot, product, part);
  if (!used.length) return '';
  const names = used.map(({ name }) => name);
  const listed = used.map(({ selector, className }) => (className ? `${selector} (${className})` : selector));
  const quote = quotedNotes.length ? `The user's note: ${quotedNotes.join(', ')}\n` : '';
  return (
    `${quote}SDK components in ${product}/${part}: ${listed.join(', ')}. ` +
    `If this note asks to change ${used.map(({ selector }) => selector).join(' or ')} in the SDK, run sdk-change first; ` +
    `otherwise work the change in the product. ${agentCommand} sdk-change --product ${product} ` +
    `--part ${part} --component ${names.length === 1 ? names[0] : `<one of ${names.join(', ')}>`}`
  );
}

/** @param {string} name */
const sdkPieceNameOf = (name) =>
  `Sdk${name
    .split('-')
    .map((word) => (word[0] ?? '').toUpperCase() + word.slice(1))
    .join('')}`;

/**
 * @param {import('../part-lookup.mjs').SdkComponentUse} found
 * @param {string} sdkRoot
 */
const sdkPieceSourceOf = (found, sdkRoot) => {
  const piece = sdkPieceNameOf(found.name);
  if (found.isDirective)
    return {
      angular: ['Directive'],
      sdk: [found.className ?? ''],
      other: [],
      source: `@Directive({ selector: '${found.selector}' })\nexport class ${piece} extends ${found.className} {}\n`,
    };
  const copied = sdkTemplateOf(sdkRoot, found.className ?? '');
  const lines = copied?.importLines ?? [];
  const sdkNames = lines
    .filter((line) => line.endsWith("'@ethlete/components';"))
    .flatMap(
      (line) =>
        /\{([^}]*)\}/u
          .exec(line)?.[1]
          ?.split(',')
          .map((entry) => entry.trim()) ?? [],
    );
  return {
    angular: ['Component'],
    sdk: [found.className ?? '', ...sdkNames],
    other: lines.filter((line) => !line.endsWith("'@ethlete/components';")),
    source: `@Component({
  selector: '${found.selector}',
  template: \`${copied?.template ?? '<ng-content />'}\`,
  imports: [${copied?.names.join(', ') ?? ''}],
})
export class ${piece} extends ${found.className} {}
`,
  };
};

/**
 * The SDK direction: a named piece that extends the SDK class under its own selector, so a product renders it with the
 * class's inputs, and a default export that shows it.
 * @param {string} selector
 * @param {import('../part-lookup.mjs').SdkComponentUse} found
 * @param {string} markup
 * @param {string} sdkRoot
 */
const sdkDirectionSource = (selector, found, markup, sdkRoot) => {
  const show = (/** @type {string} */ imports) => `@Component({
  selector: '${selector}',
  template: \`${markup}\`,
  imports: [${imports}],
  styles: \`:host { display: block; }\`,
})
export default class DirectionComponent {}
`;
  if (!found.className) return `import { Component } from '@angular/core';\n\n${show('')}`;
  const piece = sdkPieceSourceOf(found, sdkRoot);
  const angular = [...new Set(['Component', ...piece.angular])].sort();
  return [
    `import { ${angular.join(', ')} } from '@angular/core';`,
    ...piece.other,
    `import { ${[...new Set(piece.sdk)].join(', ')} } from '@ethlete/components';`,
    '',
    piece.source,
    show(sdkPieceNameOf(found.name)),
  ].join('\n');
};

/** @param {SdkChangeOptions} options */
export async function sdkChange({ designRoot, project, product, part, component }) {
  if (!buildsOnSdk(designRoot, product))
    throw new Error(
      `sdk-change needs "base": "${SDK_BASE}" for ${product} in ${join(designRoot, 'config.json')}: ` +
        'without it the product does not build on the SDK, so work the change in the product only.',
    );
  const sdkRoot = sdkRootOf();
  if (!sdkRoot)
    throw new Error(
      'sdk-change needs an SDK checkout: the user picks one in Studio under "SDK-Checkouts". ' +
        'Without it, work the change in the product only.',
    );
  const sdkDesign = designRootOf(sdkRoot);
  if (!existsSync(join(sdkDesign, SDK_PRODUCT)))
    throw new Error(`The SDK checkout ${sdkRoot} has no .ethlete/design/${SDK_PRODUCT}: pick another one in Studio.`);
  if (product === SDK_PRODUCT) throw new Error('--product needs the product whose part uses the SDK component.');
  const merged = mergedNamesOf(designRoot, product).map((entry) => entry.part);
  if (!part || !merged.includes(part))
    throw new Error(`--part needs a merged part of ${product}: ${merged.join(', ') || 'none merged yet'}.`);
  const used = sdkComponentsOf(designRoot, product, part);
  const found = used.find(({ name }) => name === component);
  if (!found)
    throw new Error(
      `--component needs an SDK component ${part} uses: ${used.map(({ name }) => name).join(', ') || 'it uses none'}.`,
    );

  const [layer = '', name = ''] = part.split('/');
  const changeSketch = `${layer}-${name}`;
  const changeFile = join(sketchDirOf(designRoot, product, changeSketch), 'sketch.json');
  const change = /** @type {SketchJson | null} */ (existsSync(changeFile) ? readJson(changeFile) : null);
  if (!change?.change || change.change.part !== part)
    throw new Error(`No open change of ${part}: run ${agentCommand} edit --product ${product} --part ${part} first.`);
  if (change.waitsFor)
    throw new Error(
      `${product}/${changeSketch} already waits for ${change.waitsFor.product}/${change.waitsFor.sketch}.`,
    );

  const sketch = `components-${found.name}`;
  const sketchDir = sketchDirOf(sdkDesign, SDK_PRODUCT, sketch);
  if (existsSync(sketchDir)) throw new Error(`SDK sketch ${SDK_PRODUCT}/${sketch} already exists: finish it first.`);

  const projectRoot = resolve(project ?? process.cwd());
  const tag = `et-${found.name}`;
  const markup =
    sdkUsageMarkupOf(readFileSync(join(designRoot, product, part, DIRECTION_ENTRY), 'utf8'), found.name) ??
    (found.selector.trim().startsWith(tag) ? `<${tag}></${tag}>` : `<div ${tag}></div>`);
  const themeLines = await productThemeTokenLines({
    designRoot,
    product,
    themeCssModule: themeCssModuleOf(projectRoot, workspaceRoot),
  });
  const keys = ['a', 'b', 'c'];
  for (const key of keys)
    writeFileMaking(
      join(sketchDir, key, DIRECTION_ENTRY),
      sdkDirectionSource(directionSelectorOf(SDK_PRODUCT, sketch, key), found, markup, sdkRoot),
    );
  writeJson(join(sketchDir, 'sketch.json'), {
    target: `components/${found.name}`,
    status: 'in progress',
    createdAt: new Date().toISOString(),
    sdkFor: { project: projectRoot, product, part, sketch: changeSketch },
    rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
    variantInfo: Object.fromEntries(keys.map((key) => [key, { round: 'r1', note: '' }])),
  });
  writeJson(changeFile, { ...change, waitsFor: { product: SDK_PRODUCT, sketch } });

  const texts = new Map(notesOf(designRoot, product).map(({ id, note }) => [id, note.text]));
  const hasNote = change.change.notes.length > 0;
  console.log(
    `Created SDK sketch ${SDK_PRODUCT}/${sketch} for components/${found.name} in ${sketchDir}: a, b and c start as ` +
      `today's ${found.selector}${found.className ? ` (${found.className})` : ''} as ${product}/${part} uses it.`,
  );
  console.log(`The product change ${product}/${changeSketch} waits for it until the user merges it in Studio.`);
  for (const id of change.change.notes)
    console.log(`The user's note on ${part}: ${JSON.stringify(texts.get(id) ?? '')}`);
  if (found.inputs.length) console.log(`Inputs today: ${found.inputs.join(', ')}.`);
  console.log(
    themeLines.length
      ? `Theme tokens (${product}):\n${themeLines.join('\n')}`
      : `Theme tokens: ${noThemeHintOf(designRoot, product)}`,
  );
  console.log(
    `Next: draw a, b and c as clearly different ways to change ${found.selector}` +
      `${hasNote ? ' for the note' : ''}, in the look of ${product}; keep its inputs and add an input only for ` +
      `a state the ${hasNote ? 'note' : 'change'} brings. ` +
      (found.className
        ? `Draw the change in ${sdkPieceNameOf(found.name)} (selector ${found.selector}, extends ` +
          `${found.className}): its template and its own :host styles; the default export only shows it. `
        : '') +
      `Then ${describeThenOf(SDK_PRODUCT, sketch, readyCommandOf(SDK_PRODUCT, sketch))}.`,
  );
}

/** @typedef {{ designRoot: string; product: string; component?: string; reason?: string }} OverrideOptions */

/**
 * The agent's override of an inherited SDK component: allowed only from the user's open note on it, its text the reason.
 * @param {OverrideOptions} options
 */
export function overrideCommand({ designRoot, product, component = '', reason = '' }) {
  const part = `components/${component}`;
  if (!reason.trim())
    throw new Error(
      `override needs --reason: the text of the user's open note on ${part}. The user starts an override in Studio.`,
    );
  const result = overrideSdkComponent({ designRoot, product, part, reason, by: 'agent', write: writeFileMaking });
  if (!result.ok) throw new Error(`override refused: ${result.reason}`);
  console.log(
    `Created override ${product}/${result.sketch} of ${part}: direction a extends the installed SDK class with its ` +
      `template and styles. Change it there for the user's note ${JSON.stringify(reason.trim())}. The user merges it in Studio.`,
  );
}

/**
 * Creates a change of several merged parts in one sketch: direction a, b, ... is a copy of each part, and one merge
 * writes them all.
 * @param {{ designRoot: string; product: string; sketch: string; title: string; parts: string[]; transform?: (part: string, source: string) => string; created?: { part: string; styles: string } }} options
 */
function createPartsChange({ designRoot, product, sketch, title, parts, transform, created }) {
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  if (existsSync(sketchDir)) throw new Error(`Sketch ${product}/${sketch} already exists: finish it first.`);
  const changedPartsOf = (/** @type {string} */ open) => {
    const json = /** @type {SketchJson} */ (readJson(join(sketchDirOf(designRoot, product, open), 'sketch.json')));
    return json.change?.parts?.map((entry) => entry.part) ?? [];
  };
  const openTargets = new Set(
    openSketchesOf(designRoot, product).flatMap((entry) => [entry.target, ...changedPartsOf(entry.sketch)]),
  );
  const open = parts.filter((part) => openTargets.has(part));
  const free = parts.filter((part) => !openTargets.has(part));
  if (!free.length) throw new Error(`Finish the open sketch of ${open.join(', ')} first.`);
  if (open.length)
    console.log(`Left out, each has an open sketch: ${open.join(', ')}. Finish it, then run this command again.`);

  /** @type {{ part: string; direction: string; created?: boolean }[]} */
  const changed = free.map((part, index) => ({ part, direction: String.fromCharCode(97 + index) }));
  for (const { part, direction } of changed) {
    cpSync(join(designRoot, product, part), join(sketchDir, direction), { recursive: true });
    const entry = join(sketchDir, direction, DIRECTION_ENTRY);
    const source = readFileSync(entry, 'utf8');
    const selector = directionSelectorOf(product, sketch, direction);
    writeText(entry, withBoardSelector(transform ? transform(part, source) : source, selector));
  }
  if (created) {
    const direction = String.fromCharCode(97 + changed.length);
    mkdirSync(join(sketchDir, direction), { recursive: true });
    writeText(
      join(sketchDir, direction, DIRECTION_ENTRY),
      emptyDirectionSource(
        directionSelectorOf(product, sketch, direction),
        created.styles,
        directionSdkOf(designRoot, product),
      ),
    );
    changed.push({ part: created.part, direction, created: true });
  }
  const target = `changes/${sketch}`;
  writeJson(join(sketchDir, 'sketch.json'), {
    target,
    status: 'in progress',
    createdAt: new Date().toISOString(),
    rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
    variantInfo: Object.fromEntries(changed.map(({ direction }) => [direction, { round: 'r1', note: '' }])),
    mode: 'work-out',
    change: { part: target, title, notes: [], parts: changed },
  });

  return { sketchDir, changed };
}

/** @param {string} name */
const titleCaseOf = (name) =>
  name
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

const controlOf = (/** @type {string} */ selector) => /^\[(?:et-)?([\w-]+)\]/u.exec(selector)?.[1] ?? 'control';

const controlNameOf = (/** @type {string} */ selector) => titleCaseOf(controlOf(selector));

/** @param {{ designRoot: string; product: string; element?: string }} options */
export function useElement({ designRoot, product, element = '' }) {
  const parts = mergedPartsOf(designRoot, product).map(({ part, file }) => ({
    part,
    source: readFileSync(file, 'utf8'),
  }));
  const copies = elementCopiesOf(parts).filter((copy) => copy.element === element);
  if (!copies.length) {
    const elements = [...new Set(elementCopiesOf(parts).map((copy) => copy.element))];
    throw new Error(
      `No merged part of ${product} copies ${element || '--element'}. Elements with copies: ${elements.join(', ') || 'none'}.`,
    );
  }
  const name = element.split('/')[1] ?? element;
  const sketch = `uses-${name}`;
  const { sketchDir, changed } = createPartsChange({
    designRoot,
    product,
    sketch,
    title: `${titleCaseOf(name)} statt Kopien`,
    parts: [...new Set(copies.map(({ part }) => part))],
  });
  const piece = namedPieceIn(join(designRoot, product, element, DIRECTION_ENTRY));
  const use = piece
    ? `<${piece.selector}> (import { ${piece.name} } from '${partImportPathOf(element)}')`
    : `${element} (import it from '${partImportPathOf(element)}')`;

  console.log(`Created change ${product}/${sketch}: one direction per merged part that copies ${element}.`);
  for (const { part, direction } of changed) {
    const selectors = copies.filter((copy) => copy.part === part).map((copy) => copy.selector);
    console.log(`  ${direction}: ${part}, copies ${element} as ${selectors.join(', ')}`);
  }
  console.log(
    `Next: in each direction in ${sketchDir}, use ${use} in place of the copied class and drop the copied rule; ` +
      `keep everything else as merged. Then ${partsChangeNextOf(product, sketch)}`,
  );
}

/** @param {{ designRoot: string; product: string }} options */
export function dropRestyles({ designRoot, product }) {
  const parts = mergedPartsOf(designRoot, product).map(({ part, file }) => ({
    part,
    source: readFileSync(file, 'utf8'),
  }));
  const unused = unusedRestylesOf(parts);
  if (!unused.length) throw new Error(`No merged part of ${product} has an unused control restyle.`);
  const selectorsOf = (/** @type {string} */ part) =>
    unused.filter((entry) => entry.part === part).map(({ selector }) => selector);
  const sketch = 'drop-restyles';
  const controls = [...new Set(unused.map(({ selector }) => controlNameOf(selector)))];
  const { sketchDir, changed } = createPartsChange({
    designRoot,
    product,
    sketch,
    title:
      controls.length === 1
        ? `Ungenutzte ${controls[0]}-Stile entfernen`
        : `Ungenutzte Stile von ${controls.join(', ')} entfernen`,
    parts: [...new Set(unused.map(({ part }) => part))],
    transform: (part, source) => withoutRestyles(source, selectorsOf(part)),
  });
  const kept = changed.filter(({ part, direction }) =>
    selectorsOf(part).some((selector) =>
      readFileSync(join(sketchDir, direction, DIRECTION_ENTRY), 'utf8').includes(selector),
    ),
  );

  console.log(`Created change ${product}/${sketch}: one direction per merged part, its unused restyles removed.`);
  for (const { part, direction } of changed)
    console.log(`  ${direction}: ${part}, drops ${selectorsOf(part).join(', ')}`);
  for (const { part, direction } of kept)
    console.log(`  ${direction}: ${part} still holds ${selectorsOf(part).join(', ')}: remove the rule by hand.`);
  console.log(`Next: ${partsChangeNextOf(product, sketch)}`);
}

/** @param {{ designRoot: string; product: string }} options */
export async function surfaceNames({ designRoot, product }) {
  // Workaround: libs/studio is "type": "commonjs", so Node cannot load its ESM-syntax .ts files directly.
  /** @type {typeof import('../../../../libs/studio/src/lib/design/system/surface-names.ts')} */
  const { literalSurfaceThemesOf, surfaceRenamesOf, withSurfaceNames } = await createJiti(import.meta.url).import(
    '../../../../libs/studio/src/lib/design/system/surface-names.ts',
  );
  const merged = mergedNamesOf(designRoot, product).filter(({ file }) => existsSync(file));
  const themeParts = merged.filter(({ isTheme }) => isTheme);
  const renames = themeParts.flatMap(({ file }) =>
    surfaceRenamesOf(literalSurfaceThemesOf(readFileSync(file, 'utf8'))),
  );
  if (!renames.length)
    throw new Error(
      `Every surface theme of ${product} is named after its type and level (or declares its name, type or ` +
        'elevation by a value this command cannot read).',
    );
  const users = merged
    .filter(({ isTheme }) => !isTheme)
    .filter(({ file }) => {
      const source = readFileSync(file, 'utf8');
      return withSurfaceNames(source, renames) !== source;
    });
  const sketch = 'surface-names';
  const { sketchDir, changed } = createPartsChange({
    designRoot,
    product,
    sketch,
    title: 'Flächen-Themen nach Typ und Stufe benennen',
    parts: [...themeParts, ...users].map(({ part }) => part),
    transform: (_, source) => withSurfaceNames(source, renames),
  });

  console.log(`Created change ${product}/${sketch}: each surface theme takes the SDK name of its level.`);
  for (const { name, to } of renames) console.log(`  ${name} -> ${to}`);
  for (const { part, direction } of changed)
    console.log(`  ${direction}: ${part}${themeParts.some((entry) => entry.part === part) ? ', the themes' : ''}`);
  console.log(
    `Next: check each direction in ${sketchDir} still draws as merged; a name this command could not read stays ` +
      `as it is, rename it by hand. Then ${partsChangeNextOf(product, sketch)}`,
  );
}

/** @param {{ designRoot: string; product: string; selector?: string }} options */
export function shareStyle({ designRoot, product, selector }) {
  const parts = mergedPartsOf(designRoot, product).map(({ part, file }) => ({
    part,
    source: readFileSync(file, 'utf8'),
  }));
  const styles = sharedControlStylesOf(parts);
  const style = selector ? styles.find((entry) => entry.selector === selector) : styles.length === 1 ? styles[0] : null;
  if (!style)
    throw new Error(
      `${selector ? `No two merged parts of ${product} share ${selector}.` : 'Name the style with --selector.'} ` +
        `Shared control restyles: ${styles.map((entry) => `'${entry.selector}' (${entry.parts.join(', ')})`).join(', ') || 'none'}.`,
    );
  const className = style.selector.split('.')[1] ?? '';
  const element = `elements/${className}-${controlOf(style.selector)}`;
  if (existsSync(join(designRoot, product, element))) throw new Error(`${element} already exists: pick another name.`);
  const source = parts.find(({ part }) => part === style.parts[0])?.source ?? '';
  const sketch = `shares-${element.split('/')[1]}`;
  const { sketchDir, changed } = createPartsChange({
    designRoot,
    product,
    sketch,
    title: `${controlNameOf(style.selector)}-Stil .${className} in einem Element`,
    parts: style.parts,
    transform: (_, partSource) => withoutRestyles(partSource, [style.selector]),
    created: { part: element, styles: restyleRulesOf(source, style.selector).join('\n') },
  });
  const made = changed.find((entry) => entry.created);

  console.log(`Created change ${product}/${sketch}: ${style.selector} moves out of every part into ${element}.`);
  for (const { part, direction } of changed)
    console.log(`  ${direction}: ${part}${part === element ? ', new, holds the rule' : `, drops ${style.selector}`}`);
  console.log(
    `Next: in ${made ? join(sketchDir, made.direction) : sketchDir}, export ${element} as a component that renders the ` +
      `styled control and takes what its users pass (text, link, variant); in each other direction use it in place of ` +
      `the control with class ${className}. Then ${partsChangeNextOf(product, sketch)}`,
  );
}

/** @param {EditOptions} options */
export async function editPart({ designRoot, product, part, way = 'fix' }) {
  if (way !== 'fix' && way !== 'directions') throw new Error('--way takes fix or directions.');
  const mergedNames = mergedNamesOf(designRoot, product);
  const merged = mergedNames.map((entry) => entry.part);
  const isTheme = mergedNames.some((entry) => entry.part === part && entry.isTheme);
  if (!part || !merged.includes(part))
    throw new Error(`--part needs a merged part of ${product}: ${merged.join(', ') || 'none merged yet'}.`);

  const [layer = '', name = ''] = part.split('/');
  const sketch = `${layer}-${name}`;
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  deleteOldLayoutSketch(designRoot, product, sketch);
  const stillDiscarded = discardedChangesOf(designRoot, product).filter((entry) => entry.part !== part);
  if (stillDiscarded.length !== discardedChangesOf(designRoot, product).length)
    writeJson(discardedChangesFileOf(designRoot, product), stillDiscarded);
  if (existsSync(sketchDir)) throw new Error(`Sketch ${product}/${sketch} already exists: finish it first.`);
  const containers = await timeStep('measure container widths', () => containerWidthsOf(designRoot, product, part));

  cpSync(join(designRoot, product, part), join(sketchDir, 'a'), { recursive: true });
  const entry = join(sketchDir, 'a', DIRECTION_ENTRY);
  const source = readFileSync(entry, 'utf8');
  const valuesOnly = ['foundations/spacing', 'foundations/radius'].includes(part);
  const tokens = requiredFoundationOf(part)?.fromFirstPart;
  const values = Object.fromEntries(
    Object.entries(scaleVarsOfPart(join(designRoot, product, part, DIRECTION_ENTRY))).filter(
      ([name]) => !tokens || tokens.test(name),
    ),
  );
  const selector = editSelectorOf(product, sketch, source);
  writeText(
    entry,
    valuesOnly
      ? emptyDirectionSource(selector, firstPartSeedStylesOf({ part, values }), directionSdkOf(designRoot, product))
      : withBoardSelector(source, selector),
  );
  const notes = openPartNotesOf(designRoot, product, part);
  const addressedAt = new Date().toISOString();
  for (const { id, note } of notes)
    writeJson(join(notesDirOf(designRoot, product), `${id}.json`), {
      ...note,
      addressed: { by: 'agent', reason: 'edit', addressedAt },
    });
  const json = {
    target: part,
    status: 'in progress',
    createdAt: addressedAt,
    rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
    variantInfo: { a: { round: 'r1', note: '', copyHash: partHashOf(join(sketchDir, 'a')) } },
    change: { part, notes: notes.map(({ id }) => id), ...(containers.length ? { containers } : {}) },
  };
  await timeStep('record planned work', () => recordPlannedWork({ designRoot, product }, { sketch, json }));
  writeJson(join(sketchDir, 'sketch.json'), json);

  console.log(
    `Created edit sketch ${product}/${sketch} for the merged part ${part}: direction a is ${valuesOnly ? 'its values without the drawing' : 'a copy of it'}.`,
  );
  for (const { note } of notes) console.log(`The user's note on ${part}: ${JSON.stringify(note.text)}`);
  const containerText = changeContainerTextOf(containers);
  if (containerText) console.log(containerText);
  const sdkHint = timeStep('sdk hint', () => sdkChangeHintOf(designRoot, product, part));
  if (sdkHint) console.log(`${sdkHint}.`);
  printFoundationTokenHint(part);
  if (!isTheme) printNamedPieceRule(layer);
  timeStep('print merged parts', () => printMergedParts(designRoot, product, { ownPart: part }));
  const asked = notes.map(({ note }) => JSON.stringify(note.text)).join(', ');
  const sortStep = await timeStep('sort step', () => sortStepOf(designRoot, product, sketch, json));
  if (sortStep) console.log(sortStep);
  const directions = way === 'directions';
  if ((notes.length || directions) && !readJson(join(sketchDir, 'sketch.json')).mode) {
    /** @type {[string, string | Buffer][]} */
    const writes = [];
    const chosen = chooseSubSketchMode({
      designRoot,
      product,
      sketch,
      mode: directions ? 'three-directions' : 'work-out',
      write: (file, content) => writes.push([file, content]),
      byAgent: true,
    });
    if (!chosen.ok) throw new Error(chosen.reason);
    await writePlanned({ designRoot, product }, sketch, writes);
  }
  const chosenJson = /** @type {SketchJson} */ (readJson(join(sketchDir, 'sketch.json')));
  const keys = directionKeysOf(sketchDir, chosenJson);
  console.log(
    !notes.length && !directions
      ? `Next: edit a in ${sketchDir}. ${readyStepOf(sketchDir, json, product, sketch)} The user merges it in Studio.`
      : directions
        ? `Next: draw ${keys.join(', ')} in ${sketchDir} as clearly different ways to ` +
          `${asked ? `apply the user's notes ${asked}` : `change ${part}`} ` +
          `(each starts as the merged ${part}); run ${describeCommandOf(product, sketch)} for each. ` +
          `${newControlTextOf(product)} ${NEW_STATE_SWITCH_TEXT} ${readyStepOf(sketchDir, chosenJson, product, sketch)} ` +
          'The user picks one in Studio.'
        : `Next: apply the user's notes ${asked} to direction a in ${join(sketchDir, 'a')} now. ` +
          `${newControlTextOf(product)} ${NEW_STATE_SWITCH_TEXT} ${readyStepOf(sketchDir, chosenJson, product, sketch)} ` +
          'The user merges it in Studio.',
  );
}

/**
 * @param {string} part
 * @param {{ isDefault: boolean }[]} exports
 */
const isFoundationsBoard = (part, exports) =>
  part.startsWith('foundations/') && exports.every(({ isDefault }) => isDefault);

/**
 * @param {string} designRoot
 * @param {string | undefined} product
 * @param {{ ownPart?: string, parentPart?: string, verbose?: boolean }} [options]
 */
export function printMergedParts(designRoot, product, { ownPart, parentPart, verbose = true } = {}) {
  const parts = (product ? [product] : subdirectories(designRoot)).flatMap((name) =>
    piecedPartsOf(designRoot, name)
      .filter(({ part, exports }) => part !== ownPart && !isFoundationsBoard(part, exports))
      .map((part) => ({ product: name, part })),
  );

  const withPieces = parts.filter(({ part }) => part.exports.some(({ isDefault }) => !isDefault));
  if (!verbose) {
    console.log(`${withPieces.length} merged parts with pieces: run lookup <name> for the import line`);
    return withPieces.length > 0;
  }
  if (!parts.length) return false;
  console.log(`Merged parts to reuse, where each one appears: ${PIECE_IMPORT_TEXT}`);
  for (const { product: name, part } of withPieces)
    for (const partExport of part.exports.filter(({ isDefault }) => !isDefault))
      console.log(`  ${name}/${part.part} ${partExport.name}: ${importLineOf(part, partExport)}`);
  const changingUsers = new Map(
    [...new Set(parts.map(({ product: name }) => name))].map((name) => [
      name,
      changeUsersOf(designRoot, name, ownPart),
    ]),
  );
  const boardsOnly = parts.filter(
    ({ product: name, part }) =>
      part.part !== parentPart &&
      part.exports.every(({ isDefault }) => isDefault) &&
      !changingUsers.get(name)?.has(part.part),
  );
  for (const { product: name, part } of boardsOnly)
    console.log(
      `  ${name}/${part.part} has no named piece, nothing to import: only when a user note asks to reuse it, run ` +
        `edit --product ${name} --part ${part.part} and apply the note "give it inputs for use on <page or parent>"; ` +
        'the user merges the edit; never a sub-sketch.',
    );
  return true;
}

/**
 * The user parts of every shared part with an open change: they take the change through their import, so no edit of
 * them is invited while it is open.
 * @param {string} designRoot
 * @param {string} product
 * @param {string | undefined} ownPart
 */
function changeUsersOf(designRoot, product, ownPart) {
  const changing = new Set(ownPart ? [ownPart] : []);
  for (const { part } of mergedNamesOf(designRoot, product))
    if (openPartNotesOf(designRoot, product, part).length) changing.add(part);
  for (const sketch of subdirectories(join(designRoot, product, 'sketches'))) {
    const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
    const part = existsSync(file) ? /** @type {SketchJson} */ (readJson(file)).change?.part : undefined;
    if (part) changing.add(part);
  }
  if (!changing.size) return new Set();
  const usersByPart = mergedPartUsersOf(designRoot, product);
  return new Set([...changing].flatMap((part) => usersByPart.get(part) ?? []));
}

/**
 * @param {string} designRoot
 * @param {string} product
 */
export function piecedPartsOf(designRoot, product) {
  const parts = mergedPartsOf(designRoot, product);
  return parts.filter((part) => writeNamedPiece(product, part)).length ? mergedPartsOf(designRoot, product) : parts;
}

/**
 * @param {WorkOptions} options
 * @returns {{ sdkDesign: string; sketches: string[] } | null}
 */
export function sdkSketchesFor({ designRoot, product, project }) {
  const sdkRoot = sdkRootOf();
  if (!sdkRoot || product === SDK_PRODUCT) return null;
  const sdkDesign = designRootOf(sdkRoot);
  const projectRoot = resolve(project ?? process.cwd());
  const sketches = subdirectories(join(sdkDesign, SDK_PRODUCT, 'sketches')).filter((sketch) => {
    const file = join(sketchDirOf(sdkDesign, SDK_PRODUCT, sketch), 'sketch.json');
    const sdkFor = existsSync(file) ? /** @type {SketchJson} */ (readJson(file)).sdkFor : undefined;
    return (
      !!sdkFor &&
      isSameProject(sdkFor.project, projectRoot) &&
      (product ? sdkFor.product === product : existsSync(join(designRoot, sdkFor.product)))
    );
  });
  return { sdkDesign, sketches };
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} part
 * @param {NonNullable<SketchJson['sdkMerged']>} sdkMerged
 */
export const sdkMergedTextOf = (designRoot, product, part, sdkMerged) => {
  const sdkRoot = sdkRootOf();
  const file = sdkRoot && join(designRootOf(sdkRoot), SDK_PRODUCT, SDK_MERGED_DIR, sdkMerged.target, DIRECTION_ENTRY);
  const importLine = file && sdkImportLineOf(file, sdkMerged.target);
  const name = sdkMerged.target.split('/')[1] ?? '';
  const used = sdkComponentsOf(designRoot, product, part).find((entry) => entry.name === name);
  const partFile = join(designRoot, product, part, DIRECTION_ENTRY);
  const tag = existsSync(partFile) ? sdkUsageTagOf(readFileSync(partFile, 'utf8'), name) : null;
  const usage = importLine?.startsWith('import {')
    ? (used?.className ? ` in place of ${used.className}` : '') +
      (tag ? `; keep the markup of ${part}: ${tag}` : '') +
      (used?.inputs.length ? ` (inputs ${used.inputs.join(', ')})` : '')
    : '';
  return (
    `The SDK change ${SDK_PRODUCT}/${sdkMerged.sketch} is merged as merged-v2 ${sdkMerged.target}` +
    (file ? ` in ${file}` : '') +
    (importLine ? `; the after direction uses it with ${importLine}${usage}` : '')
  );
};

/**
 * @param {string} designRoot
 * @param {string} owner
 * @param {string} part
 * @param {string} note
 */
export function rebuildStepOf(designRoot, owner, part, note) {
  const state = rebuildStateOf(designRoot, owner, note);
  const command = `rebuild --product ${owner} --part ${part} --note ${note}`;
  if (state.kind === 'published') {
    const next = `rebuild-round --product ${owner} --part ${part} --note ${note}`;
    return {
      next,
      detail:
        `Its rebuild is published as revision ${state.revision} (${state.file}). ` +
        `Start round 1 on it: run ${agentCommand} ${next}.`,
    };
  }
  if (state.kind === 'draft') {
    const next = `${command} --publish ${shellArgumentOf(state.map)}`;
    return {
      next,
      detail:
        `Its rebuild draft is in ${state.dir}: finish the after board and map every old case in ${state.map}, ` +
        `then run ${agentCommand} ${command} --publish ${state.map}.`,
    };
  }

  return {
    next: command,
    detail: `First rebuild the part after its real inputs, before round 1: run ${agentCommand} ${command}.`,
  };
}

/** @param {{ designRoot: string; product: string; part?: string; note?: string; publish?: string }} options */
export async function rebuildPart({ designRoot, product, part, note, publish }) {
  if (!part || !/^[\w.-]+\/[\w.-]+$/u.test(part)) throw new Error('--part needs <layer>/<name>.');
  requireName('note', note);
  const id = /** @type {string} */ (note);
  const command = `${agentCommand} rebuild --product ${product} --part ${part} --note ${id}`;

  if (publish) {
    const result = publishRebuild(designRoot, product, part, id, resolve(publish));
    if (!result.ok) {
      for (const problem of result.problems) console.log(`- ${problem}`);
      throw new Error(
        `The rebuild map has ${result.problems.length} problem(s): fix them and run ${command} --publish ${publish} again.`,
      );
    }
    const { revision, cases, consumer } = result.rebuild;
    console.log(
      `Published revision ${revision} of the rebuild of ${product}/${part} in ${result.file}: ` +
        `${cases.length} old cases mapped.`,
    );
    const verdicts = await rebuildVerdictsOf(
      designRootOf(consumer.project),
      { owner: product, part, consumer: consumer.product },
      revision,
      cases.map(({ id }) => id),
    );
    if (writeRebuildVerdicts(designRoot, product, id, revision, verdicts)) {
      const entries = Object.values(verdicts);
      const count = (/** @type {string} */ verdict) => entries.filter((entry) => entry.verdict === verdict).length;
      const reasons = [...new Set(entries.flatMap(({ reason }) => (reason ? [reason] : [])))];
      console.log(
        `Studio compared every pair: ${count('unchanged')} unchanged, ${count('changed')} changed, ` +
          `${count('unknown')} unknown${reasons.length ? ` (${reasons.slice(0, 3).join('; ')})` : ''}. ` +
          'The user sees them before round 1; no verdict blocks a step.',
      );
    }
    console.log(`Next: ${rebuildStepOf(designRoot, product, part, id).detail}`);
    return;
  }

  const draft = beginRebuild(sdkRootOf(), designRoot, product, part, id);
  console.log(
    `Rebuild draft of ${product}/${part} in ${draft.dir}; the old board is copied to ${join(draft.dir, 'before')}.`,
  );
  console.log(`Old inputs over ${draft.inventory.cases.length} cases: ${draft.inputValues.join('; ')}.`);
  console.log(
    `Draw the after board in ${draft.after}: the base form is one input(), every other real input is a switch ` +
      'for each base form (export const switches), and the colour comes from the theme, never from an input. ' +
      "An interaction() input gets each case's interaction: force it with forceInteraction(markup, interaction) " +
      'from @design-system, or Studio cannot compare that case. ' +
      `Themes: surface ${draft.inventory.themes.surface.join(', ') || 'none'}; color ${draft.inventory.themes.color.join(', ') || 'none'}.`,
  );
  console.log(
    `Map every old case in ${draft.map}: inputs of the after board, the interaction and the theme ` +
      '({ surface, color }, null = default). Keep every old case; a split into a new part waits.',
  );
  console.log(`Next: run ${command} --publish ${draft.map}.`);
}

/** @param {{ designRoot: string; product: string; part?: string; note?: string }} options */
export function startRound1({ designRoot, product, part, note }) {
  if (!part || !/^[\w.-]+\/[\w.-]+$/u.test(part)) throw new Error('--part needs <layer>/<name>.');
  requireName('note', note);
  const { sketch, sketchDir, json, revision, text } = startRebuildRound(
    designRoot,
    product,
    part,
    /** @type {string} */ (note),
  );
  const scope = /** @type {NonNullable<SketchJson['scope']>} */ (json.scope);
  const { surface, color } = scope.theme;
  console.log(
    `Created round 1 ${product}/${sketch} on revision ${revision} of the rebuild of ${part}: ` +
      `directions a, b and c in ${sketchDir} start as its after board.`,
  );
  console.log(
    `Base forms (${scope.forms.length}), each distinct set of inputs and theme the rebuild maps an old case to:`,
  );
  for (const line of baseFormLinesOf(scope)) console.log(line);
  console.log(
    `Scope: case ${scope.caseId} in theme surface ${surface ?? 'default'}, color ${color ?? 'default'}; ` +
      `the note touches ${scope.touches.join(', ')}.`,
  );
  console.log(
    `Next: draw a, b and c as clearly different ways to apply the note ${JSON.stringify(text)} to every base form ` +
      'at that state; keep every input and switch of the after board. ' +
      `Then ${describeThenOf(product, sketch, readyCommandOf(product, sketch))}.`,
  );
}

/** @param {import('../../server/sketch-actions.mts').SketchJson['scope']} scope */
export const baseFormLinesOf = (scope) =>
  (scope?.forms ?? []).map(
    ({ inputs, caseId, theme }) =>
      `- ${JSON.stringify(inputs)} in surface ${theme.surface ?? 'default'}, color ${theme.color ?? 'default'} ` +
      `(case ${caseId})`,
  );
