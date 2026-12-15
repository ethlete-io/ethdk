import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, join, relative } from 'node:path';
import {
  changeSkipsModeChoice,
  type DiscardedPart,
  mergedPartUsersOf,
  mergedUserUpdatesOf,
  openChangesUsedBy,
  partImportPathOf,
  partUserUpdatesOf,
  sdkImportPathOf,
} from './merged-parts.mts';
import { jsonText } from './http.mts';
import { pascalCaseOf, writeNamedPiece } from './named-piece.mts';
import { exportsThemes } from './product-theme.mts';
import { productWidthsOf } from './product-widths.mts';
import { SDK_BASE } from './sdk-base.mts';
import { inheritedSdkComponentOf, overrideSdkComponent, type SdkOverride } from './sdk-override.mts';
import {
  type OverridePiece,
  overridePiecesOf,
  overrideUpdatesIn,
  overrideUserUpdatesOf,
} from './sdk-override-users.mts';
import { lookupPart } from '../agent/part-lookup.mjs';
import { repeatedClickTargetsOf } from './click-targets.mts';
import type { SketchScope } from '../src/app/sketch.types.ts';
import type { Recheck } from './sketch-recheck.mts';
import type { CheckedPart } from './sketch-checking.mts';

export type SketchJson = {
  target?: string;
  status?: string;
  recheck?: Recheck;
  checkingFor?: CheckedPart & { also?: CheckedPart[] };
  deferredThemeContrast?: true;
  createdAt?: string;
  brief?: string;
  /** `widths`: the picks per width a combined round made its one direction from. */
  rounds?: { key: string; title?: string; note?: string; widths?: Record<string, string> }[];
  variantInfo?: Record<
    string,
    {
      round?: string;
      note?: string;
      from?: string;
      copyHash?: string;
      description?: string;
      cost?: string;
      /** The hints the last ready pass printed for this direction. */
      readyHints?: string[];
      drawnProblems?: string[];
      /** `partHashOf` the direction when `drawnProblems` were found; the problems are stale once it differs. */
      drawnProblemsHash?: string;
    }
  >;
  direction?: { variant: string; decidedAt: string };
  /** The direction picked in each round a later round followed; the last round's pick is `direction`. */
  picks?: Record<string, string>;
  /** The direction picked per product width of a page, keyed by width name; a whole pick in `direction` clears it. */
  widthPicks?: Record<string, string>;
  blocks?: string[];
  unchangedUsers?: string[];
  /** `widths`: the picks per width the round's one direction combines. */
  roundRequest?: { requestedAt: string; comments: string[]; widths?: Record<string, string>; by?: 'agent' };
  parent?: { sketch: string; direction: string };
  mode?: SubSketchMode;
  /** Set when `edit` chose work-out itself: once a is ready, Tom may still keep it or ask for three directions. */
  wayOpen?: true;
  change?: {
    part: string;
    title?: string;
    notes: string[];
    containers?: { user: string; width: number | null }[];
    /** A change of several merged parts at once: each part's after is the direction folder named beside it. */
    parts?: ChangedPart[];
    override?: { className: string; reason: string; sdkVersion: string };
  };
  scope?: SketchScope;
  /** The two inputs a scoped work-out lays its cases out on; `@theme` names the theme axis. */
  axes?: { rows: string; columns?: string };
  sdkFor?: { project: string; product: string; part: string; sketch?: string };
  waitsFor?: { product: string; sketch: string };
  sdkMerged?: { sketch: string; target: string; at: string };
  discarded?: { name: string; reason: string; at: string }[];
};

export type ChangedPart = { part: string; direction: string; created?: boolean };

export type SubSketchMode = 'work-out' | 'three-directions';

export const SUB_SKETCH_MODES: readonly SubSketchMode[] = ['work-out', 'three-directions'];

export type NoteFile = {
  part: string;
  state: string;
  size: string;
  point?: { x: number; y: number };
  /** The width column of the cell the note was written in: a product width name or a container width key. */
  width?: string;
  sketch?: { target: string; variant: string; createdAt?: string; whole?: true; round?: string };
  text: string;
  createdAt: string;
  by?: 'studio';
  addressed?: { by: 'user' | 'agent'; reason: string; addressedAt: string; round?: string };
  resolved?: { by: 'user'; resolvedAt: string };
};

export type NoteOn = { round: string } | { direction: string; point?: { x: number; y: number }; width?: string };

export type ActionResult = { ok: true } | { ok: false; reason: string };

export type OwnWrite = (file: string, content: string | Buffer) => void;

const DIRECTION_KEY = /^[a-z]$/u;

export const designRootOf = (projectRoot: string) => join(projectRoot, '.ethlete', 'design');

export const SDK_PRODUCT = 'sdk';

export const SDK_MERGED_DIR = 'merged-v2';

export { sdkRootOf } from './sdk-checkouts.mts';

export const sketchDirOf = (designRoot: string, product: string, sketch: string) =>
  join(designRoot, product, 'sketches', sketch);

export const notesDirOf = (designRoot: string, product: string) => join(designRoot, product, 'comments');

export const readJson = <T,>(file: string): T => {
  const text = readFileSync(file, 'utf8');

  try {
    return JSON.parse(text) as T;
  } catch (error) {
    throw new SyntaxError(`${file}: ${error instanceof Error ? error.message : String(error)} (${text.length} chars)`, {
      cause: error,
    });
  }
};

const isMissingFile = (error: unknown) => error instanceof Error && 'code' in error && error.code === 'ENOENT';

/** True for an error from a design file another process removes, copies or rewrites while it is read. */
export const isMidWriteError = (error: unknown) =>
  error instanceof SyntaxError ||
  isMissingFile(error) ||
  (error instanceof Error && 'code' in error && error.code === 'EACCES');

const entriesOf = (path: string) => {
  try {
    return readdirSync(path);
  } catch (error) {
    if (isMissingFile(error)) return [];
    throw error;
  }
};

export const subdirectories = (path: string) =>
  entriesOf(path).filter((name) => statSync(join(path, name), { throwIfNoEntry: false })?.isDirectory() ?? false);

export const isLayoutV2Sketch = (sketchDir: string) =>
  subdirectories(sketchDir).some((key) => existsSync(join(sketchDir, key, 'direction.component.ts')));

export const directionKeysOf = (sketchDir: string, json: SketchJson) =>
  [
    ...new Set([
      ...Object.keys(json.variantInfo ?? {}),
      ...subdirectories(sketchDir).filter((key) => DIRECTION_KEY.test(key)),
    ]),
  ].sort();

const firstRoundKey = 'r1';

export const directionSelectorOf = (product: string, sketch: string, key: string) =>
  `et-variant-${product}-${sketch}-${key}`.replace(/[^a-z0-9-]/giu, '-').toLowerCase();

/** The tag a merged part's board keeps across merges, so user code never names a sketch selector. */
export const partBoardSelectorOf = (product: string, part: string) =>
  `et-${product}-${basename(part)}-board`.replace(/[^a-z0-9-]/giu, '-').toLowerCase();

const CLICK_TARGET = ":is(a, button, summary, [tabindex]:not([tabindex='-1'])):not([class^='et-'], [class*=' et-'])";

const DIRECTION_BASE_STYLES = `
    :host { display: block; container-type: inline-size; }
    ${CLICK_TARGET}:hover { filter: brightness(0.92); }
    ${CLICK_TARGET}:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
    ${CLICK_TARGET}:active { filter: brightness(0.84); }
  `;

const SWITCHES_STUB = 'export const switches = {} as const;';

const BASE_SDK_CLASSES = ['ButtonComponent', 'InputComponent'];

const directionSdkImportsOf = (overrides: readonly OverridePiece[]) => {
  const pieces = BASE_SDK_CLASSES.map((name) => overrides.find(({ className }) => className === name));
  const sdkNames = BASE_SDK_CLASSES.filter((_, index) => !pieces[index]);

  return {
    lines: [
      ...(sdkNames.length ? [`import { ${sdkNames.join(', ')} } from '${SDK_BASE}';`] : []),
      ...pieces.flatMap((piece) => (piece ? [`import { ${piece.piece} } from '${piece.importPath}';`] : [])),
    ],
    names: BASE_SDK_CLASSES.map((name, index) => pieces[index]?.piece ?? name),
  };
};

export const emptyDirectionSource = (
  selector: string,
  styles = DIRECTION_BASE_STYLES,
  sdk: boolean | readonly OverridePiece[] = true,
) => {
  const imports = sdk === false ? null : directionSdkImportsOf(sdk === true ? [] : sdk);

  return `import { Component } from '@angular/core';
${imports ? `${imports.lines.join('\n')}\n` : ''}
@Component({
  selector: '${selector}',
  template: \`\`,${imports ? `\n  imports: [${imports.names.join(', ')}],` : ''}
  styles: \`${styles}\`,
})
export default class DirectionComponent {}

${SWITCHES_STUB}
`;
};

export const sketchFoldersOf = (designRoot: string, product: string) =>
  subdirectories(join(designRoot, product, 'sketches')).filter((folder) =>
    existsSync(join(sketchDirOf(designRoot, product, folder), 'sketch.json')),
  );

/** The sketch folder a `--parent` value names: the folder itself, its target `layer/part`, or the part alone. */
export const parentFolderOf = (designRoot: string, product: string, parent: string) => {
  const folders = sketchFoldersOf(designRoot, product);
  if (folders.includes(parent)) return parent;

  return (
    folders.find((folder) => {
      const target = sketchJsonOf(designRoot, product, folder)?.json.target;

      return target === parent || target?.endsWith(`/${parent}`);
    }) ?? null
  );
};

/**
 * The parent's picked direction and its source, the look every direction of a sub-sketch starts from. A change or
 * sub-sketch Tom let work out without a pick gives its one worked-out direction.
 */
export const parentLookOf = (designRoot: string, product: string, parentName: string) => {
  const parent = parentFolderOf(designRoot, product, parentName) ?? parentName;
  const found = sketchJsonOf(designRoot, product, parent);
  const merged = found ? null : mergedPartOfSketch(designRoot, product, parent);
  const direction = found ? mergedDirectionOf(sketchDirOf(designRoot, product, parent), found.json) : merged?.variant;
  const entry = found
    ? direction && join(sketchDirOf(designRoot, product, parent), direction, 'direction.component.ts')
    : merged && join(designRoot, product, merged.part, 'direction.component.ts');
  const target = found ? found.json.target : merged?.part;

  if (!direction || !entry || !target || !existsSync(entry)) return null;

  const source = readFileSync(entry, 'utf8');

  return {
    folder: parent,
    target,
    direction,
    isMerged: !found,
    selector: /selector:\s*['"`]([^'"`]+)['"`]/u.exec(source)?.[1],
    styles: /styles:\s*`([^`]*)`/u.exec(source)?.[1] ?? '',
    source,
  };
};

export const ownLookOf = (entry: string) => {
  if (!existsSync(entry)) return null;

  const source = readFileSync(entry, 'utf8');

  return { selector: /selector:\s*['"`]([^'"`]+)['"`]/u.exec(source)?.[1], styles: '', source };
};

export const subSketchDirectionSource = (
  look: { selector?: string; styles: string; source: string },
  product: string,
  sketch: string,
  key: string,
  sdk = true,
) => {
  const selector = directionSelectorOf(product, sketch, key);

  if (!look.selector) return emptyDirectionSource(selector, look.styles, sdk);

  const encapsulation =
    /^[ \t]*encapsulation\s*:\s*ViewEncapsulation\.(\w+)\s*,?[ \t]*\r?\n/mu.exec(look.source) ??
    /[ \t]*\bencapsulation\s*:\s*ViewEncapsulation\.(\w+)\s*,?/u.exec(look.source);
  const shared = !!encapsulation && encapsulation[1] !== 'Emulated';
  const source = encapsulation ? look.source.replace(encapsulation[0], '') : look.source;
  const ownSelector = new RegExp(`(?<![\\w-])${look.selector.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(?![\\w-])`, 'gu');
  const copy = source.replace(ownSelector, (_, at: number) =>
    shared && !/selector\s*:\s*['"`]$/u.test(source.slice(0, at)) ? ':host' : selector,
  );

  return /\bViewEncapsulation\b/u.test(copy.replace(/^import[^;]*;/gmu, ''))
    ? copy
    : copy.replace(
        /import\s*\{([^}]*)\}\s*from\s*(['"])@angular\/core\2;/u,
        (_, names: string, quote: string) =>
          `import { ${names
            .split(',')
            .map((name) => name.trim())
            .filter((name) => name && name !== 'ViewEncapsulation')
            .join(', ')} } from ${quote}@angular/core${quote};`,
      );
};

/** The tag of the named piece a sub-sketch of `part` exports, the same in every direction and after the merge. */
export const pieceSelectorOf = (product: string, part: string) =>
  `et-${product}-${basename(part)}`.replace(/[^a-z0-9-]/giu, '-').toLowerCase();

export const pieceClassOf = (part: string) => pascalCaseOf(basename(part));

/**
 * A sub-sketch direction of `part`: the parent's look as the named piece the parent imports, shown by the board.
 * A look that already exports a named class stays as `subSketchDirectionSource` gives it.
 */
export const subSketchPieceSource = (
  look: { selector?: string; styles: string; source: string },
  product: string,
  sketch: string,
  key: string,
  part: string,
) => {
  const source = subSketchDirectionSource(look, product, sketch, key);
  const board = directionSelectorOf(product, sketch, key);
  const ownClass = /\bexport\s+default\s+class\s+[A-Za-z_$][\w$]*/u;

  if (/\bexport\s+class\b/u.test(source) || !ownClass.test(source)) return source;

  const selector = pieceSelectorOf(product, part);
  const name = pieceClassOf(part);
  const piece = source
    .replace(new RegExp(`(?<![\\w-])${board}(?![\\w-])`, 'gu'), selector)
    .replace(ownClass, `export class ${name}`);

  return `${piece.trimEnd()}

@Component({
  selector: '${board}',
  template: \`<${selector} />\`,
  imports: [${name}],
})
export default class DirectionComponent {}
`;
};

export const roundOf = (json: SketchJson, direction: string) =>
  json.variantInfo?.[direction]?.round ?? json.rounds?.[0]?.key ?? firstRoundKey;

export const lastRoundOf = (json: SketchJson) => json.rounds?.at(-1)?.key ?? firstRoundKey;

/** The direction picked in each round, keyed by round: the earlier rounds' picks and the current `direction`. */
export const roundPicksOf = (json: SketchJson): Record<string, string> => {
  const current = json.direction?.variant;

  return { ...json.picks, ...(current ? { [roundOf(json, current)]: current } : {}) };
};

const filesOf = (dir: string): string[] =>
  readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const path = join(dir, name);

      return statSync(path).isDirectory() ? filesOf(path) : [path];
    });

/** The content hash `merged.json` records for a part folder: every file's relative path and bytes, sorted. */
export const partHashOf = (dir: string) => {
  const hash = createHash('sha256');

  for (const file of filesOf(dir)) hash.update(`${relative(dir, file)}\0`).update(readFileSync(file));

  return hash.digest('hex').slice(0, 16);
};

/** The drawn problems a refused ready kept for a direction, empty once the direction changed since. */
export const freshDrawnProblemsOf = (sketchDir: string, key: string, json: SketchJson) => {
  const info = json.variantInfo?.[key];

  return info?.drawnProblems?.length && info.drawnProblemsHash === partHashOf(join(sketchDir, key))
    ? info.drawnProblems
    : [];
};

const noteIdOf = (now: Date) =>
  `${now
    .toISOString()
    .replace(/[-:]/gu, '')
    .replace(/\.\d+Z$/u, 'Z')}-${randomBytes(2).toString('hex')}`;

export const notesOf = (designRoot: string, product: string) => {
  const dir = notesDirOf(designRoot, product);

  return existsSync(dir)
    ? readdirSync(dir)
        .filter((name) => name.endsWith('.json'))
        .sort()
        .map((name) => ({ id: name.slice(0, -'.json'.length), note: readJson<NoteFile>(join(dir, name)) }))
    : [];
};

const isNoteOf = (note: NoteFile, json: SketchJson) =>
  note.sketch?.target === json.target &&
  (!json.createdAt || !note.sketch?.createdAt || note.sketch.createdAt === json.createdAt);

export const openNotesOf = (designRoot: string, product: string, json: SketchJson) =>
  notesOf(designRoot, product).filter(({ note }) => !note.addressed && !note.resolved && isNoteOf(note, json));

/** The notes a round, merge or direct change already addressed: they stay visible until the user resolves them. */
export const addressedNotesOf = (designRoot: string, product: string, json: SketchJson) =>
  notesOf(designRoot, product).filter(({ note }) => note.addressed && !note.resolved && isNoteOf(note, json));

/** The text of the newest note written on the sketch, also one a round or merge already addressed. */
export const lastNoteOf = (designRoot: string, product: string, json: SketchJson) =>
  notesOf(designRoot, product)
    .filter(({ note }) => isNoteOf(note, json))
    .sort((first, second) => first.note.createdAt.localeCompare(second.note.createdAt))
    .at(-1)?.note.text ?? null;

/** The open notes written on the merged part `part` itself, not on a sketch; each asks for a change of the part. */
export const openPartNotesOf = (designRoot: string, product: string, part: string) =>
  notesOf(designRoot, product).filter(
    ({ note }) => !note.sketch && !note.addressed && !note.resolved && note.part === part,
  );

const sketchJsonOf = (designRoot: string, product: string, sketch: string) => {
  const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');

  return existsSync(file) ? { file, json: readJson<SketchJson>(file) } : null;
};

export const mergedPartOfSketch = (designRoot: string, product: string, sketch: string) => {
  const file = join(designRoot, product, 'merged.json');
  if (!existsSync(file)) return null;

  const merged = readJson<Record<string, { variant?: string }>>(file);
  const part = Object.keys(merged).find((key) => key.replace('/', '-') === sketch);

  return part ? { part, variant: merged[part]?.variant } : null;
};

const parentPartOf = (designRoot: string, product: string, sketch: string) => {
  const open = sketchJsonOf(designRoot, product, sketch)?.json.target?.split('@')[0];

  return open ?? mergedPartOfSketch(designRoot, product, sketch)?.part;
};

const refuse = (reason: string): ActionResult => ({ ok: false, reason });

/** Writes a note on a round, a whole direction, or one point of a direction, as a file of the product's `comments` folder. */
export const writeNote = (options: {
  designRoot: string;
  product: string;
  sketch: string;
  on: NoteOn;
  text: string;
  write: OwnWrite;
  by?: 'studio';
}): ActionResult => {
  const found = sketchJsonOf(options.designRoot, options.product, options.sketch);
  const text = options.text.trim();
  const target = found?.json.target;

  if (!found || !target) return refuse('Diesen Sketch gibt es nicht.');
  if (!text) return refuse('Die Notiz ist leer.');

  const { json } = found;
  const keys = directionKeysOf(sketchDirOf(options.designRoot, options.product, options.sketch), json);
  const on = options.on;
  const variant = 'round' in on ? keys.find((key) => roundOf(json, key) === on.round) : on.direction;

  if (!variant || !keys.includes(variant)) return refuse('Diese Runde oder Richtung gibt es nicht.');

  const now = new Date();
  const note: NoteFile = {
    part: target.split('@')[0] ?? target,
    state: 'rest',
    size: 'fitted',
    ...('point' in on && on.point ? { point: on.point } : {}),
    ...('width' in on && on.width ? { width: on.width } : {}),
    sketch: {
      target,
      variant,
      ...(json.createdAt ? { createdAt: json.createdAt } : {}),
      ...('round' in on ? { whole: true as const, round: on.round } : on.point ? {} : { whole: true as const }),
    },
    text,
    createdAt: now.toISOString(),
    ...(options.by ? { by: options.by } : {}),
  };

  options.write(join(notesDirOf(options.designRoot, options.product), `${noteIdOf(now)}.json`), jsonText(note));

  return { ok: true };
};

export const notesOwnerOf = (notes: Pick<NoteFile, 'by'>[]) =>
  notes.length && notes.every(({ by }) => by === 'studio')
    ? "Studio's notes"
    : notes.some(({ by }) => by === 'studio')
      ? "the user's and Studio's notes"
      : "the user's notes";

/**
 * Writes a note on a merged part; with an open change of the part, the note belongs to that change's sketch. A note on
 * an inherited SDK component starts its override, the note's text the reason.
 */
export const writePartNote = (options: {
  designRoot: string;
  product: string;
  part: string;
  text: string;
  write: OwnWrite;
  by?: 'studio';
}): ActionResult => {
  const text = options.text.trim();
  const mergedFile = join(options.designRoot, options.product, 'merged.json');
  const merged = existsSync(mergedFile) ? readJson<Record<string, unknown>>(mergedFile) : {};
  const sketch = options.part.replace('/', '-');
  const open = sketchJsonOf(options.designRoot, options.product, sketch)?.json;
  const inherited = !open?.change && inheritedSdkComponentOf(options.designRoot, options.product, options.part);

  if (
    !inherited &&
    !open?.change &&
    (!(options.part in merged) || !existsSync(join(options.designRoot, options.product, options.part)))
  )
    return refuse('Diesen gemergten Part gibt es nicht.');

  const now = new Date();
  const note: NoteFile = {
    part: options.part,
    state: 'rest',
    size: 'fitted',
    text,
    createdAt: now.toISOString(),
    ...(options.by ? { by: options.by } : {}),
  };

  if (inherited) {
    const started = overrideSdkComponent({ ...options, reason: text, by: 'user', note: { id: noteIdOf(now), note } });

    return started.ok ? { ok: true } : started;
  }
  if (!text) return refuse('Die Notiz ist leer.');
  if (open?.change) return writeNote({ ...options, sketch, on: { round: lastRoundOf(open) } });

  options.write(join(notesDirOf(options.designRoot, options.product), `${noteIdOf(now)}.json`), jsonText(note));

  return { ok: true };
};

const boardSelectorOf = (source: string) => {
  const board = source.search(/\bexport\s+default\s+class\b/u);

  return board < 0 ? undefined : [...source.slice(0, board).matchAll(/selector:\s*['"`]([^'"`]+)['"`]/gu)].at(-1)?.[1];
};

/** The board selector of an edit sketch's copy of a merged part, never the merged board's own. */
export const editSelectorOf = (product: string, sketch: string, mergedSource: string) => {
  const selector = directionSelectorOf(product, sketch, 'a');

  return selector === boardSelectorOf(mergedSource) ? directionSelectorOf(product, `${sketch}-edit`, 'a') : selector;
};

/**
 * The board's selector in a part's source renamed to `selector`: the selector of the component that is the default
 * export. Named pieces keep theirs, other parts use them by tag.
 */
export const withBoardSelector = (source: string, selector: string) => {
  const own = boardSelectorOf(source);

  if (!own) return source;

  return source.replace(
    new RegExp(`(?<![\\w-])${own.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(?![\\w-])`, 'gu'),
    selector,
  );
};

export const isDrawn = (sketchDir: string, key: string) => {
  const entry = join(sketchDir, key, 'direction.component.ts');

  if (!existsSync(entry)) return false;

  const source = readFileSync(entry, 'utf8');
  const board = source.search(/\bexport\s+default\s+class\b/u);
  const boardSource = board < 0 ? source : source.slice(Math.max(source.lastIndexOf('@Component', board), 0), board);
  const template = /\btemplate\s*:\s*(['"`])([\s\S]*?)\1/u.exec(boardSource);

  return !template || (template[2] ?? '').trim() !== '';
};

/**
 * The direction a merge takes: the pick, or the one drawn direction of the newest round of a change or sub-sketch Tom
 * let work out. Once a copy of the round differs from what the round wrote, only such changed directions count. With
 * none or several it is undefined until Tom picks.
 */
export const mergedDirectionOf = (sketchDir: string, json: SketchJson) => {
  if (json.direction?.variant) return json.direction.variant;
  const worksOut = json.mode === 'work-out' || (!json.mode && (!!json.parent || json.status === 'ready'));
  if (!(json.change || json.parent) || !worksOut) return undefined;

  const last = lastRoundOf(json);
  const kept = json.parent && last === (json.rounds?.[0]?.key ?? firstRoundKey) ? ['a'] : undefined;
  const drawn = directionKeysOf(sketchDir, json).filter(
    (key) => roundOf(json, key) === last && (!kept || kept.includes(key)) && isDrawn(sketchDir, key),
  );
  const workedOut = drawn.filter((key) => partHashOf(join(sketchDir, key)) !== json.variantInfo?.[key]?.copyHash);
  const candidates = workedOut.length ? workedOut : drawn;

  return candidates.length === 1 ? candidates[0] : undefined;
};

/**
 * The directions a new round derives from: those carrying a direction or point note; only when no direction does,
 * the directions of the noted rounds.
 */
export const roundSourcesOf = (json: SketchJson, keys: string[], notes: NoteFile[]) => {
  const noted = (matches: (note: NoteFile, key: string) => boolean) =>
    keys.filter((key) => notes.some((note) => matches(note, key)));
  const ofDirections = noted((note, key) => !note.sketch?.round && note.sketch?.variant === key);

  return ofDirections.length
    ? ofDirections
    : noted((note, key) => Boolean(note.sketch?.round) && roundOf(json, key) === note.sketch?.round);
};

const minRoundDirections = 3;

/** Writes direction `source`'s files into direction `key` of the same sketch, with the board selector renamed to `key`. */
export const copyDirectionFiles = (options: { sketchDir: string; source: string; key: string; write: OwnWrite }) => {
  const { sketchDir, source, key } = options;
  const ownSelector = new RegExp(`(?<=selector:\\s*['"\`])[\\w-]*-${source}(?=['"\`])`, 'u');

  for (const from of filesOf(join(sketchDir, source))) {
    const to = join(sketchDir, key, relative(join(sketchDir, source), from));

    if (!from.endsWith('.ts')) {
      options.write(to, readFileSync(from));
      continue;
    }

    const text = readFileSync(from, 'utf8');
    const selector = ownSelector.exec(text)?.[0];
    const renamed = selector
      ? text.replaceAll(
          new RegExp(`(?<![\\w-])${selector}(?![\\w-])`, 'gu'),
          `${selector.slice(0, -source.length)}${key}`,
        )
      : text;
    options.write(to, renamed);
  }
};

const widenRequestedRound = (options: { sketchDir: string; file: string; json: SketchJson; write: OwnWrite }) => {
  const { sketchDir, file, json } = options;
  const keys = directionKeysOf(sketchDir, json);
  const round = lastRoundOf(json);
  const roundKeys = keys.filter((key) => roundOf(json, key) === round);
  const untouched = roundKeys.every((key) => partHashOf(join(sketchDir, key)) === json.variantInfo?.[key]?.copyHash);

  if (json.mode !== 'work-out' || !untouched || roundKeys.length >= minRoundDirections)
    return refuse('Die offene Runde ist noch nicht fertig.');

  const source = json.variantInfo?.[roundKeys[0] as string]?.from ?? (roundKeys[0] as string);
  const free = 'abcdefghijklmnopqrstuvwxyz'.split('').filter((key) => !keys.includes(key));
  const added = free.slice(0, minRoundDirections - roundKeys.length);

  if (added.length < minRoundDirections - roundKeys.length)
    return refuse('Dieser Sketch hat keine Buchstaben für weitere Richtungen.');

  for (const key of added) copyDirectionFiles({ sketchDir, source, key, write: options.write });

  const next: SketchJson = {
    ...json,
    mode: 'three-directions',
    wayOpen: undefined,
    direction: undefined,
    variantInfo: {
      ...json.variantInfo,
      ...Object.fromEntries(
        added.map((key) => [key, { round, from: source, copyHash: partHashOf(join(sketchDir, key)) }]),
      ),
    },
  };

  options.write(file, jsonText(next));

  return { ok: true } satisfies ActionResult;
};

/**
 * Starts the next round from the sketch's open notes: records them as the round's `roundRequest`, adds the round, and
 * adds as many directions as the last round has (at least one per source, at least three when a round note is open), each a copy of a source direction
 * (see `roundSourcesOf`, or `from`), spread over the sources in turn. A `note` is first written as a note on the last
 * round. With `directions`, a worked-out sketch gets at least three directions; it goes back to three-directions,
 * so Tom picks again, whenever a worked-out sketch without a pick gets more than one. Refused while a round is open,
 * except `directions` on the undrawn requested round of a worked-out sketch: it widens that round to three directions.
 * `by: 'agent'` marks a round the agent started itself, so `wait` does not wake for it.
 */
export const startRound = (options: {
  designRoot: string;
  product: string;
  sketch: string;
  from?: string[];
  note?: string;
  directions?: boolean;
  by?: 'agent';
  write: OwnWrite;
}): ActionResult => {
  const found = sketchJsonOf(options.designRoot, options.product, options.sketch);

  if (!found) return refuse('Diesen Sketch gibt es nicht.');

  const sketchDir = sketchDirOf(options.designRoot, options.product, options.sketch);

  if (found.json.roundRequest)
    return options.directions
      ? widenRequestedRound({ sketchDir, file: found.file, json: found.json, write: options.write })
      : refuse('Die offene Runde ist noch nicht fertig.');

  const keys = directionKeysOf(sketchDir, found.json);

  if (options.from?.some((source) => !keys.includes(source))) return refuse('Diese Richtung gibt es nicht.');

  const { widthPicks } = found.json;
  const pickedWidths = widthPicks ? productWidthsOf(options.designRoot, options.product) : [];

  if (pickedWidths.some(({ name }) => !widthPicks?.[name])) return refuse('Erst für jede Breite eine Richtung wählen.');

  if (options.note !== undefined) {
    const { designRoot, product, sketch, write } = options;
    const on = { round: lastRoundOf(found.json) };
    const written = writeNote({ designRoot, product, sketch, on, text: options.note, write });

    if (!written.ok) return written;
  }

  const { file } = found;
  const json = { ...found.json, widthPicks: undefined };
  const notes = openNotesOf(options.designRoot, options.product, json);

  if (notes.length === 0) return refuse('Eine neue Runde braucht eine Notiz.');

  const widths = Object.fromEntries(pickedWidths.map(({ name }) => [name, widthPicks?.[name] as string]));
  const widest = pickedWidths.reduce<(typeof pickedWidths)[number] | undefined>(
    (wide, entry) => (!wide || entry.width > wide.width ? entry : wide),
    undefined,
  );
  const pick = (json.change || combinesWidths(json)) && json.mode === 'work-out' ? json.direction?.variant : undefined;
  const sources = widest
    ? [widths[widest.name] as string]
    : options.from?.length
      ? options.from
      : pick
        ? [pick]
        : roundSourcesOf(
            json,
            keys,
            notes.map(({ note }) => note),
          );

  if (sources.some((source) => !keys.includes(source))) return refuse('Diese Richtung gibt es nicht.');

  const rounds = json.rounds?.length ? json.rounds : [{ key: firstRoundKey, title: 'Runde 1', note: '' }];
  const number = rounds.length + 1;
  const round = { key: `r${number}`, title: `Runde ${number}`, note: '', ...(widest ? { widths } : {}) };
  const free = 'abcdefghijklmnopqrstuvwxyz'.split('').filter((key) => !keys.includes(key));
  const lastRoundSize = keys.filter((key) => roundOf(json, key) === lastRoundOf(json)).length;
  const holdsRoundNote = notes.some(({ note }) => Boolean(note.sketch?.round));
  const count = options.directions
    ? Math.max(sources.length, minRoundDirections)
    : pick || widest
      ? sources.length
      : Math.max(sources.length, lastRoundSize, holdsRoundNote ? minRoundDirections : 0);

  if (free.length < count)
    return refuse(
      'Dieser Sketch hat keine Buchstaben für weitere Richtungen: eine Richtung wählen und nach ready mergen; ' +
        'eine Notiz am gemergten Teil startet einen neuen Sketch.',
    );

  const added = Array.from({ length: count }, (_, index) => ({
    source: sources[index % sources.length] as string,
    key: free[index] as string,
  }));

  for (const { source, key } of added) copyDirectionFiles({ sketchDir, source, key, write: options.write });

  const picks = roundPicksOf(json);
  const reopensDirections = json.mode === 'work-out' && (options.directions || (!pick && added.length > 1));
  const next: SketchJson = {
    ...json,
    ...(reopensDirections ? { mode: 'three-directions' as const, wayOpen: undefined } : {}),
    direction:
      pick && json.direction && !reopensDirections ? { ...json.direction, variant: added[0]?.key ?? pick } : undefined,
    ...(Object.keys(picks).length ? { picks } : {}),
    status: 'in progress',
    rounds: [...rounds, round],
    variantInfo: {
      ...json.variantInfo,
      ...Object.fromEntries(
        added.map(({ source, key }) => [
          key,
          { round: round.key, from: source, copyHash: partHashOf(join(sketchDir, key)) },
        ]),
      ),
    },
    roundRequest: {
      requestedAt: new Date().toISOString(),
      comments: notes.map(({ id }) => id),
      ...(widest ? { widths } : {}),
      ...(options.by ? { by: options.by } : {}),
    },
  };

  options.write(file, jsonText(next));

  return { ok: true };
};

/**
 * Records the direction the user picked; only a direction of the last round can be picked, and nothing merges yet. A
 * pick among the three directions of a scoped change, or of a change to a part other merged parts use, starts the
 * work-out of that direction.
 * With `width`, a page in several widths records the direction for that width alone, from any round, in place of a
 * whole pick; the next round combines the picks of every width into one direction. The same direction of the last
 * round picked in every width counts as a whole pick of it.
 */
export const pickDirection = (options: {
  designRoot: string;
  product: string;
  sketch: string;
  direction: string;
  width?: string;
  write: OwnWrite;
}): ActionResult => {
  const found = sketchJsonOf(options.designRoot, options.product, options.sketch);

  if (!found) return refuse('Diesen Sketch gibt es nicht.');

  const { json, file } = found;
  const keys = directionKeysOf(sketchDirOf(options.designRoot, options.product, options.sketch), json);

  if (!keys.includes(options.direction)) return refuse('Diese Richtung gibt es nicht.');

  if (options.width !== undefined) {
    if (json.mode === 'work-out' && json.direction)
      return refuse('Die Seite wird ausgearbeitet; ihre Wahl bleibt stehen.');

    const widths = json.target?.startsWith('pages/') ? productWidthsOf(options.designRoot, options.product) : [];

    if (widths.length < 2) return refuse('Nur eine Seite in mehreren Breiten wird je Breite gewählt.');
    if (!widths.some(({ name }) => name === options.width)) return refuse('Diese Breite gibt es nicht.');

    const widthPicks = { ...json.widthPicks, [options.width]: options.direction };
    const sameInEvery =
      widths.every(({ name }) => widthPicks[name] === options.direction) &&
      roundOf(json, options.direction) === lastRoundOf(json);

    if (!sameInEvery) {
      options.write(file, jsonText({ ...json, direction: undefined, widthPicks }));

      return { ok: true };
    }
  }

  if (roundOf(json, options.direction) !== lastRoundOf(json))
    return refuse('Nur eine Richtung der letzten Runde kann gewählt werden.');

  const whole = { ...json, widthPicks: undefined };
  const direction = { variant: options.direction, decidedAt: new Date().toISOString() };
  const worksOut =
    json.change &&
    json.mode === 'three-directions' &&
    (Boolean(json.scope) ||
      Boolean(mergedPartUsersOf(options.designRoot, options.product).get(json.change.part)?.length));

  options.write(
    file,
    jsonText(worksOut ? { ...whole, direction, mode: 'work-out', status: 'in progress' } : { ...whole, direction }),
  );

  return { ok: true };
};

/**
 * Records the axes a scoped or page change work-out lays its cases out on: rows and columns, or with an empty
 * `columns` one axis in a single row.
 */
export const pickAxes = (options: {
  designRoot: string;
  product: string;
  sketch: string;
  rows: string;
  columns?: string;
  write: OwnWrite;
}): ActionResult => {
  const found = sketchJsonOf(options.designRoot, options.product, options.sketch);

  if (!found) return refuse('Diesen Sketch gibt es nicht.');
  const pageChange = Boolean(found.json.change && found.json.target?.startsWith('pages/'));

  if ((!found.json.scope && !pageChange) || found.json.mode !== 'work-out')
    return refuse('Achsen wählt nur ein ausgearbeiteter Umfang oder eine ausgearbeitete Seite.');
  if (!options.rows) return refuse('Es fehlt die Achse.');
  if (options.rows === options.columns) return refuse('Zeilen und Spalten brauchen zwei verschiedene Achsen.');

  const axes = options.columns ? { rows: options.rows, columns: options.columns } : { rows: options.rows };

  options.write(found.file, jsonText({ ...found.json, axes }));

  return { ok: true };
};

/**
 * Whether `child` belongs to the open sketch `parent` its `parent.sketch` names. A sub-sketch made from the merged
 * part before a later edit sketch with the same id stays with the merged part.
 */
export const isChildOfOpenSketch = (child: Pick<SketchJson, 'createdAt'>, parent: Pick<SketchJson, 'createdAt'>) =>
  !child.createdAt || !parent.createdAt || child.createdAt >= parent.createdAt;

/**
 * The parent entry a sub-sketch's cells render in: the open parent's picked direction first, else the merged parent
 * part. `importsChild` is false while that entry draws the child inline instead of importing it.
 */
export const parentHostOf = (designRoot: string, product: string, json: SketchJson) => {
  if (!json.parent || !json.target) return null;

  const parentDir = sketchDirOf(designRoot, product, json.parent.sketch);
  const parentFile = join(parentDir, 'sketch.json');
  const openParent = existsSync(parentFile) ? readJson<SketchJson>(parentFile) : null;
  const merged = mergedPartOfSketch(designRoot, product, json.parent.sketch)?.part;
  const entry = [
    ...(openParent && isChildOfOpenSketch(json, openParent)
      ? [join(parentDir, json.parent.direction, 'direction.component.ts')]
      : []),
    ...(merged ? [join(designRoot, product, merged, 'direction.component.ts')] : []),
  ].find((file) => existsSync(file));
  const importPath = partImportPathOf(json.target);

  if (!entry) return null;

  const importsPart = new RegExp(`\\bfrom\\s*['"]${importPath}['"]`, 'u');
  const parentPart = parentPartOf(designRoot, product, json.parent.sketch);
  const entries = [entry, ...subPartEntriesOf(designRoot, product, json.parent.sketch, parentPart, json.target)];

  return { entry, importPath, importsChild: entries.some((file) => importsPart.test(readFileSync(file, 'utf8'))) };
};

/**
 * The direction entries of every sub-part of the page `parentSketch` (any depth) except `exceptTarget`: its open
 * sub-sketches in all their directions and the merged parts that name its part as their parent.
 */
const subPartEntriesOf = (
  designRoot: string,
  product: string,
  parentSketch: string,
  parentPart: string | undefined,
  exceptTarget: string,
): string[] => {
  const mergedFile = join(designRoot, product, 'merged.json');
  const merged = existsSync(mergedFile) ? readJson<Record<string, { parent?: string } | string>>(mergedFile) : {};
  const sketches = subdirectories(join(designRoot, product, 'sketches'));
  const entries: string[] = [];
  const seenSketches = new Set([parentSketch]);
  const seenParts = new Set(parentPart ? [parentPart] : []);
  const queue = [{ sketch: parentSketch, part: parentPart }];

  for (let next = queue.shift(); next; next = queue.shift()) {
    const parent = sketchJsonOf(designRoot, product, next.sketch)?.json;

    for (const id of sketches) {
      const child = sketchJsonOf(designRoot, product, id)?.json;

      if (
        seenSketches.has(id) ||
        child?.parent?.sketch !== next.sketch ||
        child.target === exceptTarget ||
        (parent && !isChildOfOpenSketch(child, parent))
      )
        continue;

      seenSketches.add(id);
      const dir = sketchDirOf(designRoot, product, id);
      entries.push(
        ...subdirectories(dir)
          .map((key) => join(dir, key, 'direction.component.ts'))
          .filter((file) => existsSync(file)),
      );
      queue.push({ sketch: id, part: child.target?.split('@')[0] });
    }

    for (const [part, value] of Object.entries(merged)) {
      if (seenParts.has(part) || typeof value !== 'object' || !next.part || value.parent !== next.part) continue;
      if (part === exceptTarget.split('@')[0]) continue;

      seenParts.add(part);
      const file = join(designRoot, product, part, 'direction.component.ts');
      if (existsSync(file)) entries.push(file);
      queue.push({ sketch: part.replace('/', '-'), part });
    }
  }

  return entries;
};

/**
 * The targets of the sub-sketches of `sketch` that are not merged yet; a merge removes the sketch folder. `planned` stands
 * in for the sketch.json of a sketch whose folder exists but whose sketch.json is not written yet.
 */
export const openChildrenOf = (
  designRoot: string,
  product: string,
  sketch: string,
  planned?: { sketch: string; json: SketchJson },
) => {
  const parent = sketchJsonOf(designRoot, product, sketch)?.json;

  return subdirectories(join(designRoot, product, 'sketches')).flatMap((id) => {
    const json = id === planned?.sketch ? planned.json : sketchJsonOf(designRoot, product, id)?.json;

    return parent && json?.parent?.sketch === sketch && isChildOfOpenSketch(json, parent)
      ? [json.target?.split('@')[0] ?? id]
      : [];
  });
};

/**
 * What a picked page or component still waits for before it merges: a sub-sketch per block, or the names of its
 * blocks. `repeats` labels the hand-drawn links or buttons a block of a component draws once.
 */
export type AwaitedBlocks = { blocks: string[]; repeats?: Record<string, string> } | { unnamed: true };

const sketchesWithJsonOf = (designRoot: string, product: string) =>
  subdirectories(join(designRoot, product, 'sketches')).flatMap((sketch) => {
    const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');

    return existsSync(file) ? [{ sketch, json: readJson<SketchJson>(file) }] : [];
  });

const missingBlocksOf = (
  designRoot: string,
  product: string,
  json: SketchJson,
  others: { json: SketchJson }[],
  blocks: string[],
) => {
  const openTargets = new Set(others.map(({ json: other }) => other.target?.split('@')[0]));
  const discarded = new Set((json.discarded ?? []).map(({ name }) => name));

  return blocks.filter(
    (block) =>
      !openTargets.has(block) &&
      !discarded.has(block) &&
      lookupPart(designRoot, product, block.split('/')[1] ?? '').kind === 'missing',
  );
};

const pickedOrReadyDirectionOf = (designRoot: string, product: string, sketch: string, json: SketchJson) =>
  json.direction?.variant ??
  (json.parent && json.status === 'ready'
    ? mergedDirectionOf(sketchDirOf(designRoot, product, sketch), json)
    : undefined);

const awaitedRepeatedItemsOf = (
  designRoot: string,
  product: string,
  sketch: string,
  json: SketchJson,
): AwaitedBlocks | null => {
  const target = json.target?.split('@')[0] ?? '';
  const picked = pickedOrReadyDirectionOf(designRoot, product, sketch, json);
  const entry = picked && join(sketchDirOf(designRoot, product, sketch), picked, 'direction.component.ts');

  if (!entry || !existsSync(entry)) return null;

  const repeated = repeatedClickTargetsOf(readFileSync(entry, 'utf8')).filter(({ block }) => block !== target);
  const blocks = missingBlocksOf(
    designRoot,
    product,
    json,
    sketchesWithJsonOf(designRoot, product),
    repeated.map(({ block }) => block),
  );

  return blocks.length
    ? {
        blocks,
        repeats: Object.fromEntries(
          repeated.filter(({ block }) => blocks.includes(block)).map(({ block, label }) => [block, label]),
        ),
      }
    : null;
};

/**
 * The blocks of the picked page `sketch` the agent still has to turn into sub-sketches: no open sketch draws them, none
 * was discarded, and no merged part or SDK control has their name. `unnamed` when the page names no blocks and has no
 * sub-sketch yet. A picked component, or a page block once ready, awaits a sub-part for each link or button it draws by
 * hand more than once in a row. `null` once nothing is awaited.
 */
export const awaitedBlocksOf = (
  designRoot: string,
  product: string,
  sketch: string,
  json: SketchJson,
): AwaitedBlocks | null => {
  if (json.change || !json.target) return null;
  if (json.target.startsWith('components/') || (json.parent && json.target.startsWith('pages/')))
    return product === SDK_PRODUCT ? null : awaitedRepeatedItemsOf(designRoot, product, sketch, json);
  if (!json.direction || json.parent || !json.target.startsWith('pages/')) return null;

  if (json.blocks === undefined)
    return sketchesWithJsonOf(designRoot, product).some(({ json: other }) => other.parent?.sketch === sketch) ||
      json.discarded?.length
      ? null
      : { unnamed: true };

  const blocks = undrawnBlocksOf(designRoot, product, json);

  return blocks.length ? { blocks } : null;
};

/**
 * The named blocks of a page sketch that no open sketch draws, none was discarded and no merged part or SDK control
 * covers: the merge of the page waits for each of them.
 */
export const undrawnBlocksOf = (designRoot: string, product: string, json: SketchJson) =>
  json.change || json.parent || !json.target?.startsWith('pages/') || !json.blocks?.length
    ? []
    : missingBlocksOf(designRoot, product, json, sketchesWithJsonOf(designRoot, product), json.blocks);

/** The line Studio and a refused merge show while a picked page waits for its sub-sketches. */
export const awaitedBlocksText = (awaited: AwaitedBlocks) =>
  'blocks' in awaited
    ? `Wartet auf Unterskizzen: ${awaited.blocks.join(', ')}`
    : 'Wartet auf Unterskizzen: der Agent benennt die Blöcke der Seite';

const freedWaitingChangeOf = (
  sdkFor: NonNullable<SketchJson['sdkFor']>,
  sdkMerged: NonNullable<SketchJson['sdkMerged']>,
) => {
  if (!sdkFor.sketch) return null;

  const change = sketchJsonOf(designRootOf(sdkFor.project), sdkFor.product, sdkFor.sketch);

  if (change?.json.waitsFor?.product !== SDK_PRODUCT || change.json.waitsFor.sketch !== sdkMerged.sketch) return null;

  const next: SketchJson = { ...change.json, sdkMerged };

  delete next.waitsFor;

  return { path: change.file, text: jsonText(next) };
};

type ScopedMerge = {
  designRoot: string;
  product: string;
  part: string;
  previousEntry: string;
  pickedEntry: string;
  scope: SketchScope;
  isSdk: boolean;
};

const scopedMergeUserUpdates = ({
  designRoot,
  product,
  part,
  previousEntry,
  pickedEntry,
  scope,
  isSdk,
}: ScopedMerge) => {
  if (!existsSync(pickedEntry)) return [];

  const previous = existsSync(previousEntry) ? boardSelectorOf(readFileSync(previousEntry, 'utf8')) : undefined;
  const before = previous ?? `et-${basename(part)}`;
  const after = boardSelectorOf(readFileSync(pickedEntry, 'utf8'));
  if (!after || after === before) return [];

  const consumer = scope.consumer;

  return mergedUserUpdatesOf({
    designRoot: isSdk && consumer ? designRootOf(consumer.project) : designRoot,
    product: isSdk && consumer ? consumer.product : product,
    importPath: isSdk ? sdkImportPathOf(part) : partImportPathOf(part),
    before,
    after,
  });
};

/** Merges the picked direction into the part. A scoped rebuild replaces the matrix and updates its Studio placements. */
type MergeOptions = {
  designRoot: string;
  product: string;
  sketch: string;
  isRed: (direction: string) => boolean;
  write: OwnWrite;
};

type PartsWrite = { part: string; direction: string; from: string; to: string; board: string | undefined };

const partsWritesOf = (options: MergeOptions, json: SketchJson, parts: ChangedPart[]) => {
  const sketchDir = sketchDirOf(options.designRoot, options.product, options.sketch);
  const productDir = join(options.designRoot, options.product);
  const merged = readJson<Record<string, unknown>>(join(productDir, 'merged.json'));
  const keys = directionKeysOf(sketchDir, json);

  return parts.map(({ part, direction, created }): PartsWrite => {
    const from = join(sketchDir, direction);
    const to = join(productDir, part);

    if (!keys.includes(direction)) throw new Error(`Richtung ${direction} für ${part} fehlt.`);
    if (created && existsSync(to)) throw new Error(`${part} gibt es schon.`);
    if (!created && !Object.hasOwn(merged, part)) throw new Error(`${part} ist nicht mehr gemergt.`);
    readFileSync(join(from, 'direction.component.ts'), 'utf8');

    return {
      part,
      direction,
      from,
      to,
      board: created
        ? `${pieceSelectorOf(options.product, part)}-board`
        : boardSelectorOf(readFileSync(join(to, 'direction.component.ts'), 'utf8')),
    };
  });
};

const checkedPartNamesOf = ({ checkingFor }: SketchJson) => [
  ...new Set((checkingFor ? [checkingFor, ...(checkingFor.also ?? [])] : []).map(({ part }) => part)),
];

const checkedChangeOf = (json: SketchJson) => {
  const parts = checkedPartNamesOf(json);

  return parts.length ? `die gemergte Änderung von ${parts.join(' und ')}` : 'eine gemergte Änderung';
};

/** Whether Studio has not yet rendered a checking sketch again since the merge that set it checking. */
export const isComparing = (json: SketchJson) => json.status === 'checking' && !json.recheck;

/** The start of every answer while a sketch `isComparing`: it names the merged parts it is compared with. */
export const comparingTextOf = (json: SketchJson) => {
  const parts = checkedPartNamesOf(json);

  return `Studio vergleicht den Sketch noch mit ${parts.length ? parts.join(' und ') : 'einem gemergten Teil'}`;
};

const notReadyReasonOf = (json: SketchJson) => {
  if (json.status !== 'checking') return 'Erst mergen, wenn der Sketch ready ist.';
  if (isComparing(json))
    return `${comparingTextOf(json)}: bleibt sein Bild unverändert, ist er in wenigen Sekunden wieder bereit, dann erneut mergen.`;
  if (json.recheck?.adaptedAt)
    return `Der Agent hat den Sketch an ${checkedChangeOf(json)} angepasst: erst „Gesehen, wieder bereit“ klicken, dann mergen.`;
  return `Der Sketch wird gegen ${checkedChangeOf(json)} geprüft: erst passt der Agent ihn an, dann „Gesehen, wieder bereit“, dann mergen.`;
};

/** Merges a change of several parts: every part takes its direction, or, when one cannot be read, none does. */
const mergeChangedParts = (options: MergeOptions, json: SketchJson, parts: ChangedPart[]): ActionResult => {
  if (json.status !== 'ready') return refuse(notReadyReasonOf(json));

  const red = parts.find(({ direction }) => options.isRed(direction));
  if (red) return refuse(`Richtung ${red.direction} (${red.part}) lässt sich nicht übersetzen.`);

  let writes: PartsWrite[];
  try {
    writes = partsWritesOf(options, json, parts);
  } catch (error) {
    return refuse(`Nichts gemergt: ${error instanceof Error ? error.message : String(error)}`);
  }

  const productDir = join(options.designRoot, options.product);
  const mergedFile = join(productDir, 'merged.json');
  const merged = readJson<Record<string, unknown>>(mergedFile);
  const notes = openNotesOf(options.designRoot, options.product, json);
  const at = new Date().toISOString();
  const overrides = overridePiecesOf(options.designRoot, options.product);

  for (const { part, from, to, board } of writes) {
    rmSync(to, { recursive: true, force: true });
    mkdirSync(to, { recursive: true });
    cpSync(from, to, { recursive: true });
    const file = join(to, 'direction.component.ts');
    if (board) writeFileSync(file, withBoardSelector(readFileSync(file, 'utf8'), board));
    if (!exportsThemes(readFileSync(file, 'utf8')))
      writeNamedPiece(options.product, { part, file, importPath: partImportPathOf(part), exports: [] });
    for (const { path, text } of overrideUpdatesIn(
      to,
      overrides.filter((entry) => entry.part !== part),
    ))
      writeFileSync(path, text);
  }
  options.write(
    mergedFile,
    jsonText({
      ...merged,
      ...Object.fromEntries(
        writes.map(({ part, direction, to }) => {
          const previous = merged[part];

          return [
            part,
            {
              ...(typeof previous === 'object' ? previous : {}),
              hash: partHashOf(to),
              variant: direction,
              round: roundOf(json, direction),
              decidedBy: 'user',
              at,
              changedAt: at,
            },
          ];
        }),
      ),
    }),
  );
  for (const { id, note } of notes)
    options.write(
      join(notesDirOf(options.designRoot, options.product), `${id}.json`),
      jsonText({ ...note, addressed: { by: 'user', reason: 'merge', addressedAt: at } }),
    );
  rmSync(sketchDirOf(options.designRoot, options.product, options.sketch), { recursive: true, force: true });

  return { ok: true };
};

export const mergeSketch = (options: MergeOptions): ActionResult => {
  const found = sketchJsonOf(options.designRoot, options.product, options.sketch);
  const target = found?.json.target;

  if (!found || !target) return refuse('Diesen Sketch gibt es nicht.');
  if (found.json.change?.parts?.length) return mergeChangedParts(options, found.json, found.json.change.parts);

  const { json } = found;
  const sketchDir = sketchDirOf(options.designRoot, options.product, options.sketch);
  const picked = mergedDirectionOf(sketchDir, json);

  if (
    !picked ||
    !directionKeysOf(sketchDir, json).includes(picked) ||
    roundOf(json, picked) !== lastRoundOf(json) ||
    !existsSync(join(sketchDir, picked))
  )
    return refuse('Erst eine Richtung wählen.');
  if (options.isRed(picked)) return refuse(`Richtung ${picked} lässt sich nicht übersetzen.`);

  const openChildren = openChildrenOf(options.designRoot, options.product, options.sketch);
  if (openChildren.length) return refuse(`Erst die Teile mergen: ${openChildren.join(', ')}.`);

  const part = target.split('@')[0] ?? target;
  const usedChanges = openChangesUsedBy(
    options.designRoot,
    options.product,
    join(sketchDir, picked, 'direction.component.ts'),
    part,
  );
  if (usedChanges.length)
    return refuse(
      usedChanges
        .map(
          ({ part: used, sketch }) =>
            `Erst ${sketch} mergen: diese Skizze ist gegen die offene Änderung von ${used} geprüft.`,
        )
        .join('\n'),
    );

  const awaited = awaitedBlocksOf(options.designRoot, options.product, options.sketch, json);
  if (awaited) return refuse(`${awaitedBlocksText(awaited)}.`);
  if (json.status !== 'ready') return refuse(notReadyReasonOf(json));

  const sdkFor = options.product === SDK_PRODUCT ? json.sdkFor : undefined;
  const productDir = join(options.designRoot, options.product);
  const partDir = join(productDir, ...(sdkFor ? [SDK_MERGED_DIR] : []), part);
  const mergedFile = join(productDir, sdkFor ? `${SDK_MERGED_DIR}.json` : 'merged.json');
  const merged = existsSync(mergedFile) ? readJson<Record<string, unknown>>(mergedFile) : {};
  const at = new Date().toISOString();
  const previous = merged[part] as
    { discarded?: DiscardedPart[]; parent?: string; override?: SdkOverride } | string | undefined;
  const override = json.change?.override ?? (typeof previous === 'object' ? previous.override : undefined);
  const parentPart = json.parent
    ? parentPartOf(options.designRoot, options.product, json.parent.sketch)
    : typeof previous === 'object'
      ? previous.parent
      : undefined;
  const discarded = [
    ...(typeof previous === 'object' ? (previous.discarded ?? []) : []),
    ...(json.discarded ?? []).map(({ name, reason }) => ({ name, reason })),
  ];
  const pickedDir = join(sketchDir, picked);
  const partFile = join(partDir, 'direction.component.ts');
  const previousBoard = existsSync(partFile) ? boardSelectorOf(readFileSync(partFile, 'utf8')) : undefined;
  const board = previousBoard ?? (sdkFor && json.scope ? undefined : partBoardSelectorOf(options.product, part));
  const sketchBoards = directionKeysOf(sketchDir, json).flatMap((key) => {
    const file = join(sketchDir, key, 'direction.component.ts');
    const selector = existsSync(file) ? boardSelectorOf(readFileSync(file, 'utf8')) : undefined;

    return selector ? [selector] : [];
  });
  const userUpdates =
    sdkFor && json.scope && board
      ? []
      : board
        ? partUserUpdatesOf({
            designRoot: options.designRoot,
            product: options.product,
            importPath: sdkFor ? sdkImportPathOf(part) : partImportPathOf(part),
            befores: sketchBoards,
            after: board,
            skipSketch: options.sketch,
          })
        : json.scope
          ? scopedMergeUserUpdates({
              designRoot: options.designRoot,
              product: options.product,
              part,
              previousEntry: partFile,
              pickedEntry: join(pickedDir, 'direction.component.ts'),
              scope: json.scope,
              isSdk: !!sdkFor,
            })
          : [];

  const freedChange = sdkFor ? freedWaitingChangeOf(sdkFor, { sketch: options.sketch, target: part, at }) : null;
  const notes = openNotesOf(options.designRoot, options.product, json);

  for (const { path, text } of userUpdates) options.write(path, text);

  rmSync(partDir, { recursive: true, force: true });
  mkdirSync(partDir, { recursive: true });
  cpSync(pickedDir, partDir, {
    recursive: true,
    filter: (file) => !json.scope || !['cases.json', 'drawings.json'].includes(relative(pickedDir, file)),
  });
  if (board && existsSync(partFile)) writeFileSync(partFile, withBoardSelector(readFileSync(partFile, 'utf8'), board));
  if (!json.scope && !sdkFor && existsSync(partFile) && !exportsThemes(readFileSync(partFile, 'utf8')))
    writeNamedPiece(options.product, { part, file: partFile, importPath: partImportPathOf(part), exports: [] });
  const overrides = sdkFor ? [] : overridePiecesOf(options.designRoot, options.product);
  for (const { path, text } of overrideUpdatesIn(
    partDir,
    overrides.filter((entry) => entry.part !== part),
  ))
    writeFileSync(path, text);
  options.write(
    mergedFile,
    jsonText({
      ...merged,
      [part]: {
        hash: partHashOf(partDir),
        variant: picked,
        round: roundOf(json, picked),
        decidedBy: 'user',
        at,
        ...(json.change ? { changedAt: at } : {}),
        ...(discarded.length ? { discarded } : {}),
        ...(parentPart ? { parent: parentPart } : {}),
        ...(override ? { override } : {}),
      },
    }),
  );
  if (json.change?.override && !sdkFor)
    for (const { path, text } of overrideUserUpdatesOf(
      options.designRoot,
      options.product,
      overridePiecesOf(options.designRoot, options.product).filter((entry) => entry.part === part),
    ))
      options.write(path, text);

  if (json.scope) {
    if (sdkFor) {
      const legacyFile = join(productDir, 'merged.json');
      if (existsSync(legacyFile)) {
        const legacy = readJson<Record<string, unknown>>(legacyFile);
        if (Object.hasOwn(legacy, part)) {
          delete legacy[part];
          options.write(legacyFile, jsonText(legacy));
        }
      }
      rmSync(join(productDir, part), { recursive: true, force: true });
    }
    if (/^[\w-]+$/u.test(json.scope.note))
      rmSync(join(productDir, 'rebuilds', json.scope.note), { recursive: true, force: true });
  }

  for (const { id, note } of notes)
    options.write(
      join(notesDirOf(options.designRoot, options.product), `${id}.json`),
      jsonText({ ...note, addressed: { by: 'user', reason: 'merge', addressedAt: at } }),
    );

  rmSync(sketchDir, { recursive: true, force: true });

  if (freedChange) options.write(freedChange.path, freedChange.text);

  const parentSketch = json.parent?.sketch;
  const parent = parentSketch ? sketchJsonOf(options.designRoot, options.product, parentSketch) : null;

  if (
    parentSketch &&
    parent &&
    isChildOfOpenSketch(json, parent.json) &&
    !openChildrenOf(options.designRoot, options.product, parentSketch).length
  ) {
    const keepsReady =
      (parent.json.status === 'ready' || parent.json.status === 'checking') &&
      parentImportsMergedChildren({ ...options, parentSketch, parentJson: parent.json, mergedFile });

    options.write(
      parent.file,
      jsonText({
        ...parent.json,
        mode: 'work-out',
        status: keepsReady ? parent.json.status : 'in progress',
      }),
    );
  }

  return { ok: true };
};

const parentImportsMergedChildren = (options: {
  designRoot: string;
  product: string;
  parentSketch: string;
  parentJson: SketchJson;
  mergedFile: string;
}) => {
  const picked = mergedDirectionOf(
    sketchDirOf(options.designRoot, options.product, options.parentSketch),
    options.parentJson,
  );
  const entry =
    picked &&
    join(sketchDirOf(options.designRoot, options.product, options.parentSketch), picked, 'direction.component.ts');
  const parentPart = options.parentJson.target?.split('@')[0];

  if (!entry || !parentPart || !existsSync(entry)) return false;

  const source = readFileSync(entry, 'utf8');
  const merged = readJson<Record<string, { parent?: string } | string>>(options.mergedFile);
  const children = Object.entries(merged).filter(
    ([, value]) => typeof value === 'object' && value.parent === parentPart,
  );

  return (
    children.length > 0 &&
    children.every(([part]) => new RegExp(`\\bfrom\\s*['"]${partImportPathOf(part)}['"]`, 'u').test(source))
  );
};

/**
 * Removes the open sub-sketch `sketch` and records its part name and the user's `reason` in the parent's `discarded`
 * list; the sketch's open notes count as addressed by the discard. Without open sub-sketches left the parent is
 * worked out, as after the merge of its last one.
 */
const discardChange = (
  options: { designRoot: string; product: string; sketch: string; reason: string; write: OwnWrite },
  found: { json: SketchJson },
): ActionResult => {
  const { json } = found;
  const reason = options.reason.trim();

  if (!reason) return refuse('Der Grund fehlt.');

  const openChildren = openChildrenOf(options.designRoot, options.product, options.sketch);
  if (openChildren.length) return refuse(`Erst die Teile verwerfen oder mergen: ${openChildren.join(', ')}.`);

  const at = new Date().toISOString();
  const part = json.change?.part ?? json.target?.split('@')[0] ?? options.sketch;

  options.write(
    discardedChangesFileOf(options.designRoot, options.product),
    jsonText([
      ...discardedChangesOf(options.designRoot, options.product).filter((entry) => entry.part !== part),
      { part, reason, at },
    ]),
  );

  for (const { id, note } of openNotesOf(options.designRoot, options.product, json))
    options.write(
      join(notesDirOf(options.designRoot, options.product), `${id}.json`),
      jsonText({ ...note, addressed: { by: 'user', reason: 'discard', addressedAt: at } }),
    );

  rmSync(sketchDirOf(options.designRoot, options.product, options.sketch), { recursive: true, force: true });

  return { ok: true };
};

/** Removes an open sketch that has no open parent and changes no merged part; merged parts stay untouched. */
const discardTopLevel = (
  options: { designRoot: string; product: string; sketch: string; reason: string; write: OwnWrite },
  found: { json: SketchJson },
): ActionResult => {
  if (!options.reason.trim()) return refuse('Der Grund fehlt.');

  const openChildren = openChildrenOf(options.designRoot, options.product, options.sketch);
  if (openChildren.length) return refuse(`Erst die Teile verwerfen oder mergen: ${openChildren.join(', ')}.`);

  const at = new Date().toISOString();

  for (const { id, note } of openNotesOf(options.designRoot, options.product, found.json))
    options.write(
      join(notesDirOf(options.designRoot, options.product), `${id}.json`),
      jsonText({ ...note, addressed: { by: 'user', reason: 'discard', addressedAt: at } }),
    );

  rmSync(sketchDirOf(options.designRoot, options.product, options.sketch), { recursive: true, force: true });

  return { ok: true };
};

export const discardedChangesFileOf = (designRoot: string, product: string) =>
  join(designRoot, product, 'discarded-changes.json');

export type DiscardedChange = { part: string; reason: string; at: string };

export const discardedChangesOf = (designRoot: string, product: string) => {
  const file = discardedChangesFileOf(designRoot, product);

  return existsSync(file) ? readJson<DiscardedChange[]>(file) : [];
};

export const discardSketch = (options: {
  designRoot: string;
  product: string;
  sketch: string;
  reason: string;
  write: OwnWrite;
}): ActionResult => {
  const found = sketchJsonOf(options.designRoot, options.product, options.sketch);

  if (!found) return refuse('Diesen Sketch gibt es nicht.');

  const { json } = found;
  const parentSketch = json.parent?.sketch;
  const parent = parentSketch ? sketchJsonOf(options.designRoot, options.product, parentSketch) : null;

  if (json.change && !json.parent) return discardChange(options, found);

  if (!parentSketch || !parent || !isChildOfOpenSketch(json, parent.json)) return discardTopLevel(options, found);

  const reason = options.reason.trim();

  if (!reason) return refuse('Der Grund fehlt.');

  const openChildren = openChildrenOf(options.designRoot, options.product, options.sketch);
  if (openChildren.length) return refuse(`Erst die Teile verwerfen oder mergen: ${openChildren.join(', ')}.`);

  const at = new Date().toISOString();
  const name = json.target?.split('@')[0] ?? options.sketch;

  const discarded = [...(parent.json.discarded ?? []), { name, reason, at }];
  const othersOpen = openChildrenOf(options.designRoot, options.product, parentSketch).some((child) => child !== name);

  options.write(
    parent.file,
    jsonText({ ...parent.json, ...(othersOpen ? {} : { mode: 'work-out' }), status: 'in progress', discarded }),
  );

  for (const { id, note } of openNotesOf(options.designRoot, options.product, json))
    options.write(
      join(notesDirOf(options.designRoot, options.product), `${id}.json`),
      jsonText({ ...note, addressed: { by: 'user', reason: 'discard', addressedAt: at } }),
    );

  rmSync(sketchDirOf(options.designRoot, options.product, options.sketch), { recursive: true, force: true });

  return { ok: true };
};

/** A page sketch that combined its picks per width in one of its rounds. */
export const combinesWidths = (json: SketchJson) =>
  !json.parent && !json.change && Boolean(json.rounds?.some((round) => round.widths));

/** The one direction of the last round, when that round combined the picks per width. */
export const lastCombinedDirectionOf = (json: SketchJson) => {
  const last = json.rounds?.at(-1);
  const keys = Object.entries(json.variantInfo ?? {})
    .filter(([, info]) => info.round === last?.key)
    .map(([key]) => key);

  return last?.widths && keys.length === 1 ? keys[0] : undefined;
};

/**
 * Records Tom's choice for a sub-sketch or a change: work out direction `a`, or first draw more directions: three in the
 * parent's look for a sub-sketch, whose `a` stays as the parent's version to compare against, two as a copy of `a`'s
 * folder with its own board selector for a change. A page whose last
 * round combined its picks per width takes only work-out, of that round's one direction.
 */
export const chooseSubSketchMode = (options: {
  designRoot: string;
  product: string;
  sketch: string;
  mode: string;
  write: OwnWrite;
  byAgent?: boolean;
}): ActionResult => {
  const found = sketchJsonOf(options.designRoot, options.product, options.sketch);

  if (!found) return refuse('Diesen Sketch gibt es nicht.');

  const { json, file } = found;

  const combined = combinesWidths(json) ? lastCombinedDirectionOf(json) : undefined;

  if (!json.parent && !json.change && !combined) return refuse('Dieser Sketch ist kein Teil und keine Änderung.');
  const reopens = wayOpenOf(json);

  if (json.mode && !reopens) return refuse('Der Weg für diesen Sketch ist schon gewählt.');

  const mode = SUB_SKETCH_MODES.find((known) => known === options.mode);

  if (!mode) return refuse('Diesen Weg gibt es nicht.');

  const chosen: SketchJson = { ...json };
  delete chosen.wayOpen;
  const staysReady = !!json.parent && json.status === 'ready' && !json.mode && mode === 'work-out';

  if (reopens && mode === 'work-out') {
    options.write(file, jsonText(chosen));

    return { ok: true };
  }

  if (combined) {
    if (mode !== 'work-out')
      return refuse('Eine kombinierte Runde wird ausgearbeitet, oder eine Notiz startet noch eine Runde.');

    const direction = { variant: combined, decidedAt: new Date().toISOString() };
    options.write(file, jsonText({ ...json, mode, direction, status: 'in progress' }));

    return { ok: true };
  }
  if (mode === 'work-out' && json.waitsFor) return refuse(`Erst die SDK-Änderung ${json.waitsFor.sketch} mergen.`);

  const added: string[] = [];

  if (mode === 'three-directions') {
    const sketchDir = sketchDirOf(options.designRoot, options.product, options.sketch);
    const look = ownLookOf(join(sketchDir, 'a', 'direction.component.ts'));

    if (!look) return refuse('Richtung a gibt es nicht mehr.');

    const keys = directionKeysOf(sketchDir, json);

    added.push(
      ...'abcdefghijklmnopqrstuvwxyz'
        .split('')
        .filter((key) => !keys.includes(key))
        .slice(0, json.parent ? 3 : 2),
    );

    for (const key of added) {
      if (json.parent) {
        options.write(
          join(sketchDir, key, 'direction.component.ts'),
          /\bexport\s+class\b/u.test(look.source)
            ? withBoardSelector(look.source, directionSelectorOf(options.product, options.sketch, key))
            : subSketchDirectionSource(look, options.product, options.sketch, key),
        );
        continue;
      }

      for (const source of filesOf(join(sketchDir, 'a'))) {
        const path = relative(join(sketchDir, 'a'), source);
        options.write(
          join(sketchDir, key, path),
          path === 'direction.component.ts'
            ? withBoardSelector(look.source, directionSelectorOf(options.product, options.sketch, key))
            : readFileSync(source),
        );
      }
    }
  }

  const round = lastRoundOf(json);
  const next: SketchJson = {
    ...chosen,
    mode,
    ...(options.byAgent && mode === 'work-out' && json.change ? { wayOpen: true as const } : {}),
    status: staysReady ? 'ready' : 'in progress',
    variantInfo: { ...json.variantInfo, ...Object.fromEntries(added.map((key) => [key, { round, note: '' }])) },
  };

  options.write(file, jsonText(next));

  return { ok: true };
};

/** Whether Tom may still pick the way of a change whose work-out `edit` chose and whose a is drawn. */
export const wayOpenOf = (json: SketchJson) => !!json.wayOpen && json.mode === 'work-out' && json.status === 'ready';

/** Records 'work-out' for a change that leaves Tom nothing to choose: a base-case-only part no merged part uses. */
export const settleBaseCaseChange = (options: {
  designRoot: string;
  product: string;
  sketch: string;
  write: OwnWrite;
}) => {
  const json = sketchJsonOf(options.designRoot, options.product, options.sketch)?.json;

  if (!json?.change || json.mode || json.waitsFor || json.status === 'ready' || json.direction || json.widthPicks)
    return;
  if (!changeSkipsModeChoice(options.designRoot, options.product, json.change.part)) return;

  chooseSubSketchMode({ ...options, mode: 'work-out' });
};

export const writeFileMaking = (file: string, content: string | Buffer) => {
  mkdirSync(join(file, '..'), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;

  try {
    writeFileSync(temp, content);
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
};
