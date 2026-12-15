import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { COLOURS_PART, foundationOf, REQUIRED_FOUNDATIONS, requiredFoundationOf } from '../../src/app/foundations.mts';
import {
  firstPartFoundationsOf,
  firstPartSeedStylesOf,
  hasNoFirstPart,
  unsettledFirstPartFoundationsOf,
} from '../../server/first-part-foundations.mts';
import {
  directionSelectorOf,
  emptyDirectionSource,
  parentFolderOf,
  parentLookOf,
  partHashOf,
  sketchFoldersOf,
  SDK_PRODUCT,
  sketchDirOf,
  subdirectories,
  subSketchPieceSource,
} from '../../server/sketch-actions.mts';
import { elementCopiesOf, sharedControlStylesOf, unusedRestylesOf } from '../../server/element-copies.mts';
import { productAssetsOf, unusedFontFamiliesOf } from '../../server/product-assets.mts';
import { fontFamiliesOf } from '../../server/product-fonts.mts';
import { changedClickTargetPartsOf } from '../../server/reported-merges.mts';
import { drawingUtilityLines, productThemeTokenLines, themeCssModuleOf } from '../../server/product-theme.mts';
import { importLineOf, mergedNamesOf, mergedPartsOf, openPartsOf } from '../../server/merged-parts.mts';
import { directionSdkOf, overridePiecesOf } from '../../server/sdk-override-users.mts';
import { withSwitchesExport, withSwitchesStub } from '../../server/drawing-sort.mts';
import {
  boardEditLineOf,
  briefSdkLinesOf,
  buildsOnSdk,
  lookupLinesOf,
  lookupPart,
  sdkControlPartsOf,
} from '../part-lookup.mjs';
import { controlPartLinesOf } from '../../server/control-parts.mts';
import { colourGuidanceOf } from '../../server/colour-placeholders.mts';
import { coloursSeedOf, hasMergedColours, logoColourGuidance, pickedLogoOf } from '../../server/logo-colours.mts';
import { DIRECTION_ENTRY } from '../../server/sketch-store.mts';
import { PAGE_COLOUR_PREFIX, pageFoundationsOf } from '../../server/page-foundations.mts';
import { clickTargetKindsOf } from '../../server/click-targets.mts';
import { productWidthsLineOf, productWidthsOf } from '../../server/product-widths.mts';
import { printMergedParts } from './change.mjs';
import { subPartSwitchesOf } from './round.mjs';
import {
  PIECE_IMPORT_TEXT,
  agentCommand,
  describedText,
  layers,
  openSketchesOf,
  pieceOfDirection,
  piecedLayers,
  readyCommandOf,
  workspaceRoot,
  writeJson,
  waitHint,
} from './shared.mjs';
import { buildSampleDataLinesOf, sampleSetLinesOf } from './sample.mjs';
import { recordPlannedWork } from './work.mjs';

/** @import { CreateOptions, WorkOptions } from './shared.mjs' */

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} configFile
 */
export function createProduct(designRoot, product, configFile) {
  mkdirSync(join(designRoot, product), { recursive: true });
  if (existsSync(configFile)) {
    const config = JSON.parse(readFileSync(configFile, 'utf8'));
    const base = Object.values(config.products ?? {}).find((entry) => entry?.base)?.base ?? '@ethlete/components';
    writeJson(configFile, { ...config, products: { ...config.products, [product]: { base } } });
  }
  console.log(`Created product ${product}.`);
}

/** @param {CreateOptions} options */
export async function createSketch({ designRoot, project, product, layer, name, directions, parent, brief }) {
  if (!layer || !layers.includes(layer)) throw new Error(`--layer needs one of ${layers.join(', ')}.`);
  if (!name || !/^[a-z0-9]+(-[a-z0-9]+)*$/u.test(name))
    throw new Error('--name needs a kebab-case name such as header.');

  const sketch = `${layer}-${name}`;
  const target = `${layer}/${name}`;

  const briefText = brief === undefined ? undefined : describedText('brief', brief, 400);
  const widths = layer === 'pages' ? productWidthsOf(designRoot, product) : undefined;

  if (parent !== undefined && directions !== undefined)
    throw new Error('A sub-sketch starts with direction a: drop --directions.');
  if (parent !== undefined && !/^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?$/u.test(parent))
    throw new Error('--parent needs a part name, its target such as elements/header, or a sketch folder.');
  const merged = mergedNamesOf(designRoot, product).find((entry) => entry.part === target);
  if (merged && (parent === undefined || merged.isTheme))
    throw new Error(`${target} is merged: change it with edit --product ${product} --part ${target}.`);
  if (parent !== undefined) {
    const found = lookupPart(designRoot, product, name);
    if (found.kind === 'board') throw new Error(boardEditLineOf(found, name));
  }
  const look = parent === undefined ? undefined : parentLookOf(designRoot, product, parent);
  if (parent !== undefined && !look) {
    const exists =
      parentFolderOf(designRoot, product, parent) ||
      mergedNamesOf(designRoot, product).some((entry) => entry.part.replace('/', '-') === parent);
    if (!exists)
      throw new Error(
        `No sketch ${product}/${parent}: --parent takes a part name, its target or a sketch folder. ` +
          `Sketch folders: ${sketchFoldersOf(designRoot, product).join(', ') || 'none'}.`,
      );
    throw new Error(
      `Parent sketch ${product}/${parent} has no picked direction: the user picks a parent direction first.`,
    );
  }

  if (parent !== undefined) {
    const found = lookupPart(designRoot, product, name);
    if (found.kind === 'merged' || found.kind === 'theme')
      throw new Error(
        `${layer}/${name} is not missing: ${lookupLinesOf(found, name)[0]}. Use it instead of a sub-sketch.`,
      );
  }

  const keys = (look ? 'a' : (directions ?? 'a,b,c')).split(',');
  if (new Set(keys).size !== keys.length || keys.some((key) => !/^[a-z]$/u.test(key))) {
    throw new Error('--directions needs distinct lowercase letters separated by commas.');
  }

  const openSketches = openSketchesOf(designRoot, product);
  const isFirstSketch = !openSketches.length && !mergedNamesOf(designRoot, product).length;
  const sameTarget = openSketches.find((open) => open.target === target);
  if (sameTarget)
    throw new Error(
      `Sketch ${product}/${sameTarget.sketch} already exists and is open for ${target}: continue it, do not start a second one.`,
    );

  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const logo =
    target === COLOURS_PART && !look && buildsOnSdk(designRoot, product) && !hasMergedColours(designRoot, product)
      ? pickedLogoOf(designRoot, product)
      : null;
  const firstPartSeed = look
    ? undefined
    : firstPartFoundationsOf(designRoot, product).find(({ part }) => part === target);
  const pageSwitches = look ? await subPartSwitchesOf(designRoot, product, look.folder, target) : null;
  const themeLines = await productThemeTokenLines({
    designRoot,
    product,
    themeCssModule: themeCssModuleOf(resolve(project ?? process.cwd()), workspaceRoot),
  });
  mkdirSync(dirname(sketchDir), { recursive: true });
  try {
    mkdirSync(sketchDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'EEXIST')
      throw new Error(`Sketch ${product}/${sketch} already exists.`, { cause: error });
    throw error;
  }

  try {
    for (const key of keys) {
      const dir = join(sketchDir, key);
      mkdirSync(dir);
      writeFileSync(
        join(dir, DIRECTION_ENTRY),
        logo && key === keys[0]
          ? coloursSeedOf(directionSelectorOf(product, sketch, key), logo.colours)
          : !look
            ? emptyDirectionSource(
                directionSelectorOf(product, sketch, key),
                firstPartSeed && key === keys[0] ? firstPartSeedStylesOf(firstPartSeed) : undefined,
                directionSdkOf(designRoot, product),
              )
            : pageSwitches
              ? withSwitchesExport(subSketchPieceSource(look, product, sketch, key, target), pageSwitches)
              : withSwitchesStub(subSketchPieceSource(look, product, sketch, key, target)),
      );
    }

    const json = {
      target,
      status: 'in progress',
      createdAt: new Date().toISOString(),
      ...(briefText ? { brief: briefText } : {}),
      ...(look ? { parent: { sketch: look.folder, direction: look.direction } } : {}),
      rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
      variantInfo: Object.fromEntries(
        keys.map((key) => [
          key,
          { round: 'r1', note: '', ...(look ? { copyHash: partHashOf(join(sketchDir, key)) } : {}) },
        ]),
      ),
    };
    await recordPlannedWork({ designRoot, product }, { sketch, json });
    writeJson(join(sketchDir, 'sketch.json'), json);
  } catch (error) {
    rmSync(sketchDir, { recursive: true, force: true });
    throw error;
  }

  if (isFirstSketch)
    for (const { part } of REQUIRED_FOUNDATIONS.filter(
      ({ part, createdWithFirst }) => createdWithFirst && part !== target,
    )) {
      console.log(`A new product sets its logo with its first sketch: creating ${part} too, with three directions.`);
      const [partLayer = 'foundations', partName = ''] = part.split('/');
      await createSketch({ designRoot, project, product, layer: partLayer, name: partName });
    }

  console.log(`Created ${product}/${sketch} r1 for ${target}.`);
  if (briefText) {
    console.log(`Brief: ${JSON.stringify(briefText)}`);
    for (const line of briefSdkLinesOf(designRoot, product, briefText)) console.log(line);
  }
  if (widths) console.log(`Widths: ${productWidthsLineOf(widths)}; draw every direction in each of them.`);
  printNamedPieceRule(layer, !!look);
  printLayer(designRoot, product, layer, sketch);
  if (!printMergedParts(designRoot, product, { ownPart: target, parentPart: look?.target }))
    console.log('No merged parts yet: draw from the request alone.');
  console.log(
    themeLines.length
      ? `Theme tokens:\n${themeLines.join('\n')}\n${drawingUtilityLines(themeLines).join('\n')}`
      : `Theme tokens: ${noThemeHintOf(designRoot, product, target)}`,
  );
  printFoundationTokenHint(target);
  if (firstPartSeed)
    console.log(
      `Direction ${keys[0]} starts from the values of the picked ${firstPartSeed.from.part} ` +
        `(${Object.entries(firstPartSeed.values)
          .map(([token, value]) => `${token} ${value}`)
          .join(', ')}, from ${firstPartSeed.from.file}): keep them, and take the rest of the scale from that ` +
        'direction where it uses one.',
    );
  if (layer === 'pages' && !look) printPageFoundationsHint(designRoot, product);
  else if (layer !== 'foundations' && !look) printFirstPartValuesHint(designRoot, product);
  if (logo)
    console.log(
      `Direction ${keys[0]} starts from the colours of the picked logo ` +
        `(${logo.colours.map(({ name, value }) => `--logo-${name} ${value}`).join(', ')}): the surfaces from its ` +
        'background and text, the brand colour from its accent. Check the derived roles (elevations, muted and ' +
        'subtle text, borders, hover, status colours) and keep the logo colours as they are.',
    );
  printWebFonts(designRoot, product);
  if (layer !== 'foundations')
    for (const line of [...sampleSetLinesOf(designRoot, product), ...buildSampleDataLinesOf(designRoot, product)])
      console.log(line);
  if (buildsOnSdk(designRoot, product)) {
    console.log('The shells have et-button and et-input available.');
    for (const line of controlPartLinesOf(sdkControlPartsOf(designRoot))) console.log(line);
  }
  for (const { className, piece, importPath } of overridePiecesOf(designRoot, product))
    console.log(
      `${product} overrides ${className}: import { ${piece} } from '${importPath}' in its place, never ${className}.`,
    );
  if (!look) {
    console.log(
      `Look up each part before you draw it: ${agentCommand} lookup --product ${product} <part>...; ` +
        (buildsOnSdk(designRoot, product)
          ? "it searches the merged parts and the project's @ethlete/components: use a merged part; an SDK hit is an offer, use it if it fits. " +
            'Read more of an SDK component in node_modules/@ethlete/components/types/ethlete-components.d.ts: read the file with the Read tool; search it with grep (shell), never node -e.'
          : 'it searches the merged parts: use what it finds, never draw your own.'),
    );
    if (layer === 'pages')
      console.log(
        'Before any markup, list the visible blocks of the page (for example header, hero, card grid, footer) ' +
          'and run lookup for each block. ' +
          `Each block with no merged part${buildsOnSdk(designRoot, product) ? ' and no SDK hit' : ''} is its own part: ` +
          'draw whole pages first; these blocks become sub-sketches after the user picks a direction. ' +
          `You can name the blocks at ready: ready --product ${product} --sketch ${sketch} --blocks <layer>/<name>,... ` +
          '(a block is a part: components/<name> or elements/<name>, never pages/<name>) ' +
          '(every block of the page, also one a merged part or an SDK piece covers); after the pick wait prints the create --parent command of each block still missing.',
      );
    const isFirstPage =
      layer === 'pages' &&
      !openSketches.some(({ target: open }) => open.startsWith('pages/')) &&
      !mergedNamesOf(designRoot, product).some(({ part }) => part.startsWith('pages/'));
    if (isFirstPage) for (const line of missingLinesOf({ designRoot, product })) console.log(line);
  }
  console.log(
    'Do not open any other file under .ethlete/design or outside the project: it is older Studio data, not the design.',
  );
  if (look) {
    console.log(
      `Sub-sketch of ${product}/${parent} (${look.target}): direction a starts as ` +
        `a copy of ${look.isMerged ? `the merged ${look.target} (direction ${look.direction})` : `its picked direction ${look.direction}`}. ` +
        `Cut a in ${join(sketchDir, 'a', DIRECTION_ENTRY)} down to ${target} at once (keep the parent's look, drop everything that is not this part) and run describe for a, before the user sees the mode choice. ` +
        'Then the user chooses in Studio "So ausarbeiten" (work out a) or "Erst 3 Richtungen" (b, c and d start as copies of the cut-down a, and a stays as the parent version to compare against).',
    );
    const piece = pieceOfDirection(sketchDir, 'a');
    const host = look.isMerged
      ? `In the merged ${look.target} (${join(designRoot, product, look.target, DIRECTION_ENTRY)}, not a sketch direction)`
      : "In the parent's picked direction";
    console.log(
      piece
        ? `${host} replace the inline markup of this part with the piece: add ` +
            `\`import { ${piece.name} } from '@design/${layer}/${name}';\`, put ${piece.name} in its imports and ` +
            `<${piece.selector} /> where the markup was. The host then renders the child; a already exports ` +
            `${piece.name} with that tag, and every direction keeps both. Without that import the cell shows the child alone.`
        : `${host} replace the inline markup of this part with @design/${layer}/${name}: ` +
            `${PIECE_IMPORT_TEXT} The host then renders the child; every direction of the child keeps the piece's ` +
            'class name and tag. Without that import the cell shows the child alone.',
    );
    if (look.isMerged)
      console.log(
        `That file is the merged part: the change counts once saved, so run no ready for ${parent}, its sketch is gone.`,
      );
    if (pageSwitches)
      console.log(
        `The page's drawings sorted to ${target} give a its switches ${JSON.stringify(pageSwitches)}: ` +
          'keep each as an input of the piece, renamed to its real name when the cut-down part calls it differently.',
      );
    console.log(`Next: ${waitHint('run wait in the background')}; it prints the user's choice as work.`);
    return;
  }
  if (layer === 'pages' && keys.length > 1)
    console.log(
      `Draw ${keys[0]} fully, then run copy --product ${product} --sketch ${sketch} --from ${keys[0]} ` +
        `--to ${keys.slice(1).join(',')} and change only what differs. A page whose layout is given ` +
        `(legal text, an imprint, a list) needs one direction: create … --directions ${keys[0]}.`,
    );
  console.log(
    `Next: fill ${keys.join('/')} template and styles in ${sketchDir}, run describe for each direction, ` +
      `then run ${readyCommandOf(product, sketch)}, then ${waitHint('run wait in the background')}.`,
  );
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} [part]
 */
export function noThemeHintOf(designRoot, product, part) {
  const merged = mergedNamesOf(designRoot, product);
  if (merged.some(({ isTheme }) => isTheme)) return 'none available.';
  if (foundationOf(part)?.ownColours && !hasMergedColours(designRoot, product)) return logoColourGuidance;
  const sdk = buildsOnSdk(designRoot, product);
  const exportsLine = !sdk
    ? `declare its colours as plain --${product}-* custom properties in its styles`
    : 'export colorThemes: ColorTheme[] and surfaceThemes: SurfaceTheme[] (types from @ethlete/core), ' +
      'or export const themes = { colorThemes, surfaceThemes }; name each surface theme after its type and level: ' +
      '<type> at elevation 0, <type>-elevated at 1, <type>-elevated-<n> from 2, <type>-sunken at -1 ' +
      '(light, light-elevated, light-elevated-2)';
  const guidance = colourGuidanceOf(sdk, product);
  const colors = COLOURS_PART;

  return merged.some(({ part }) => part === colors)
    ? `${guidance} No merged part exports themes: run edit --product ${product} --part ${colors} and ` +
        `${exportsLine}; the user merges it, then tokens appear.`
    : `${guidance} No merged part exports themes: create ${colors} and ${exportsLine}; ` +
        'the user merges it, then tokens appear.';
}

/** @param {string} part */
export function printFoundationTokenHint(part) {
  const hint = requiredFoundationOf(part)?.tokensHint;
  if (hint) console.log(hint);
}

/**
 * @param {string} designRoot
 * @param {string} product
 */
function printFirstPartValuesHint(designRoot, product) {
  const unsettled = unsettledFirstPartFoundationsOf(designRoot, product);
  if (!unsettled.length) return;
  console.log(
    `${product} has no ${unsettled.join(', ')} yet: the SDK defaults apply, and nobody asks the user. ` +
      'A direction may propose its own values: declare them on its :host (--et-spacing, ' +
      '--et-radius-xs/sm/md/lg/xl/full, --et-font-family, --et-font-family-heading) and use them via var(). ' +
      `After the user picks, wait prints the create command of each of ${unsettled.join(', ')} the picked direction ` +
      'declares, which starts from its values. Never create them as a round of their own.',
  );
}

/**
 * @param {string} designRoot
 * @param {string} product
 */
function printPageFoundationsHint(designRoot, product) {
  const foundations = pageFoundationsOf(designRoot, product);
  if (!foundations.length) return;
  const parts = foundations.map(({ part }) => part).join(', ');
  console.log(
    `${product} has no ${parts} yet: every direction of this page proposes them on its :host and draws with them ` +
      `via var(): ${foundations.map(({ tokens }) => tokens.join(', ')).join('; ')}` +
      (foundations.some(({ part }) => part === COLOURS_PART)
        ? ` (${PAGE_COLOUR_PREFIX}* each a plain #rrggbb colour)`
        : '') +
      '. A font token names a Web fonts family listed below (or Inter), never a system font: Studio shows any other ' +
      'in a fallback. The directions may differ in them. ready refuses a direction without them. After the user picks a ' +
      'direction, Studio merges these foundations from its values; nobody asks the user, and you create none of ' +
      'them yourself.',
  );
}

/**
 * @param {string} designRoot
 * @param {string} product
 */
function printWebFonts(designRoot, product) {
  const productDir = join(designRoot, product);
  const families = fontFamiliesOf(productDir);
  console.log(
    `Web fonts: ${families.length ? `${families.join(', ')} (use them by family name in font-family)` : 'none'}. ` +
      `A new font: ${agentCommand} font --product ${product} --family "<Family>" [--weights 400,700] [--styles normal,italic] ` +
      'fetches an open-licence (OFL, Apache, MIT) Fontsource font into the product; never download one yourself. ' +
      `A bought or own font: put <Family>-<weight>-<style>.woff2 into ${join(productDir, 'assets', 'fonts')} ` +
      "or add it on Studio's assets board.",
  );
  printUnusedFonts(designRoot, product);
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} [except]
 */
export function printUnusedFonts(designRoot, product, except) {
  const unused = unusedFontFamiliesOf(designRoot, product).filter(
    (family) => family.toLowerCase() !== except?.toLowerCase(),
  );
  if (!unused.length) return;

  const families = new Set(unused);
  const files = productAssetsOf(designRoot, product)
    .filter(({ font }) => font && families.has(font.family))
    .map(({ path }) => path);
  console.log(
    `Unused fonts: ${unused.join(', ')} (no merged part or sketch uses them: ` +
      `remove them with ${agentCommand} asset-remove --product ${product} ${files.join(' ')}).`,
  );
}

/** @param {number} count @param {string} noun */
const countOf = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/**
 * What each product still lacks: foundations every product sets, merged parts with a click target but no
 * :hover or :focus-visible, merged parts that copy a merged element's look, and unused control restyles.
 * A hint only: nothing waits for it.
 * @param {WorkOptions & { waiting?: boolean }} options
 */
export function missingLinesOf({ designRoot, product, verbose = true, waiting = false }) {
  /** @type {Map<string, string[]>} */
  const statelessByProduct = new Map();
  const lines = (product ? [product] : subdirectories(designRoot)).flatMap((name) => {
    const merged = mergedNamesOf(designRoot, name);
    const open = openSketchesOf(designRoot, name);
    if (name === SDK_PRODUCT || (!merged.length && !open.length)) return [];

    const settled = new Set([...merged.map(({ part }) => part), ...open.map(({ target }) => target)]);
    const foundations = REQUIRED_FOUNDATIONS.filter(
      ({ part, listedWhenMissing }) => listedWhenMissing && !settled.has(part),
    ).map(({ part }) => part);
    const stateless = merged.flatMap(({ part, file, isTheme }) => {
      if (isTheme || !existsSync(file)) return [];
      const source = readFileSync(file, 'utf8');
      return !(source.includes(':hover') && source.includes(':focus-visible')) && clickTargetKindsOf(source).length
        ? [part]
        : [];
    });
    if (stateless.length) statelessByProduct.set(name, stateless);
    const firstPart =
      !foundations.length && hasMergedColours(designRoot, name) && hasNoFirstPart(designRoot, name)
        ? [
            `Next in ${name}: its first component or page. Run ${agentCommand} create --product ${name} ` +
              '--layer components --name <name> (or --layer pages). Spacing, radius and typography come from the ' +
              'direction the user picks; the SDK defaults apply until then.',
          ]
        : [];

    return [
      ...copyLinesOf(designRoot, name, verbose),
      ...(foundations.length
        ? [
            `Still missing in ${name} (a hint, nothing blocks on it): ` +
              `${verbose ? foundations.join(', ') : countOf(foundations.length, 'foundation')}. Next: ` +
              (verbose ? foundations : foundations.slice(0, 1))
                .map(
                  (part) => `${agentCommand} create --product ${name} --layer foundations --name ${part.split('/')[1]}`,
                )
                .join('; ') +
              '.',
          ]
        : []),
      ...firstPart,
    ];
  });

  const hints = waiting
    ? changedClickTargetPartsOf({ designRoot, product, partsByProduct: statelessByProduct })
    : statelessByProduct;
  for (const [name, parts] of hints) {
    lines.push(
      `Parts of ${name} with a click target but no :hover or :focus-visible (a hint, nothing blocks on it): ` +
        `${parts.join(', ')}. Next: ${agentCommand} edit --product ${name} --part <part> for each.`,
    );
  }
  return lines;
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {boolean} verbose
 */
function copyLinesOf(designRoot, product, verbose) {
  const parts = mergedPartsOf(designRoot, product).map(({ part, file }) => ({
    part,
    source: readFileSync(file, 'utf8'),
  }));
  /** @type {Map<string, string[]>} */
  const copiesByElement = new Map();
  for (const { element, part, selector } of elementCopiesOf(parts))
    copiesByElement.set(element, [...(copiesByElement.get(element) ?? []), `${part} (${selector})`]);
  const unused = unusedRestylesOf(parts);
  const shared = sharedControlStylesOf(parts);

  return [
    ...[...copiesByElement].map(
      ([element, copies]) =>
        `Merged parts of ${product} that still copy ${element} instead of using it (a hint, nothing blocks on it): ` +
        `${verbose ? copies.join(', ') : countOf(copies.length, 'part')}. ` +
        `Next: ${agentCommand} use-element --product ${product} --element ${element}.`,
    ),
    ...(unused.length
      ? [
          `Unused control restyles in ${product}, no template of the part uses the class (a hint, nothing blocks on it): ` +
            `${verbose ? unused.map(({ part, selector }) => `${part} (${selector})`).join(', ') : countOf(unused.length, 'part')}. ` +
            `Next: ${agentCommand} drop-restyles --product ${product}.`,
        ]
      : []),
    ...shared.map(
      ({ selector, parts: users }) =>
        `${selector} styles the control the same way in ${verbose ? users.join(', ') : `${users.length} parts`}: ` +
        'one product-wide style in every part ' +
        `(a hint, nothing blocks on it). Next: ${agentCommand} share-style --product ${product} --selector '${selector}'.`,
    ),
  ];
}

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} layer
 * @param {string} sketch
 */
function printLayer(designRoot, product, layer, sketch) {
  const parts = mergedNamesOf(designRoot, product)
    .map(({ part }) => part)
    .filter((part) => part.startsWith(`${layer}/`));
  const open = openPartsOf(designRoot, product, sketch);

  console.log(`Merged ${layer} parts: ${parts.length ? parts.join(', ') : 'none'}.`);
  if (!open.length) {
    console.log('Open parts (sketches not merged yet): none.');
    return;
  }
  console.log(`Open parts (sketches not merged yet), import one instead of drawing it again: ${PIECE_IMPORT_TEXT}`);
  for (const part of open) {
    const named = part.exports.filter(({ isDefault }) => !isDefault);
    for (const partExport of named.length ? named : part.exports)
      console.log(`  ${part.part} (sketch ${part.sketch}) ${partExport.name}: ${importLineOf(part, partExport)}`);
  }
}

/** @param {string} layer @param {boolean} [isSubSketch] */
export function printNamedPieceRule(layer, isSubSketch = false) {
  if (!isSubSketch && !piecedLayers.includes(layer)) return;
  console.log(
    `Other parts reuse this ${layer} part: export its reusable piece as a named component class beside the board, ` +
      "e.g. for a logo the mark alone: @Component({ selector: 'et-logo-mark', ... }) export class LogoMark {}. " +
      'The default export stays the board and shows the piece through its tag; other parts import the piece by name.',
  );
}
