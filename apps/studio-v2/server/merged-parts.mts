import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import ts from 'typescript';

const PART_ENTRY = 'direction.component.ts';
const THEMES_EXPORT = /\bexport\s+const\s+(?:themes|surfaceThemes|colorThemes)\b/u;
const SWITCHES_EXPORT = /\bexport\s+const\s+switches\b/u;
const PART_IMPORT = /^@design\/([\w.-]+)\/([\w.-]+)$/u;
const SDK_IMPORT = /^@design-sdk\/(components\/[\w.-]+)$/u;
const SHAPE_DATA = /\s(?:d|points)\s*=\s*"([^"]{24,})"/gu;

export type PieceInput = { name: string; isModel: boolean; isRequired: boolean; type: string };

export type PartExport = {
  name: string;
  isDefault: boolean;
  selector: string | null;
  shapes: string[];
  componentSource: string;
  inputs?: PieceInput[];
};

export type MergedName = {
  part: string;
  file: string;
  isTheme: boolean;
  parent?: string;
  variant?: string;
  round?: string;
  mergedAt?: string;
  decidedBy?: string;
};

export type DiscardedPart = { name: string; reason: string };

type MergedEntry = {
  parent?: string;
  variant?: string;
  round?: string;
  at?: string;
  changedAt?: string;
  decidedBy?: string;
  discarded?: DiscardedPart[];
};

export type MergedPart = {
  part: string;
  file: string;
  importPath: string;
  exports: PartExport[];
  parent?: string;
};

const EXPORTED_CLASS = /\bexport\s+(default\s+)?class\s+(\w+)/gu;
const SELECTOR = /\bselector\s*:\s*['"`]([^'"`]+)['"`]/u;
const INPUT_FIELD =
  /(?:\breadonly\s+|^\s*(?:public\s+|protected\s+)?)([A-Za-z_$][\w$]*)\s*=\s*(input|model)(\.required)?\s*(?:<([^>]*)>)?\(([^)]*)\)/gmu;

const classBodyAt = (source: string, from: number) => {
  const open = source.indexOf('{', from);
  let depth = 0;

  for (let index = open; open >= 0 && index < source.length; index++) {
    if (source[index] === '{') depth++;
    else if (source[index] === '}' && --depth === 0) return source.slice(open + 1, index);
  }

  return '';
};

const literalTypeOf = (value: string) =>
  /^(?:'[^']*'|"[^"]*")$/u.test(value)
    ? 'string'
    : /^-?\d/u.test(value)
      ? 'number'
      : /^(?:true|false)$/u.test(value)
        ? 'boolean'
        : 'unknown';

/** The signal inputs and models a piece class body declares, with the type each one takes. */
const inputsOf = (body: string): PieceInput[] =>
  [...body.matchAll(INPUT_FIELD)].map(([, name = '', kind, required, generic, initial = '']) => ({
    name,
    isModel: kind === 'model',
    isRequired: Boolean(required),
    type: generic?.trim() || literalTypeOf(initial.trim()),
  }));

const pascalCaseOf = (part: string) =>
  part
    .split(/[^a-z0-9]+/iu)
    .filter(Boolean)
    .map((word) => word[0]?.toUpperCase() + word.slice(1))
    .join('');

/** The import path a direction uses for the merged part `<layer>/<part>` of its own product. */
export const partImportPathOf = (part: string) => `@design/${part}`;

const exportsOf = (source: string, defaultName: string): PartExport[] => {
  let start = 0;

  return [...source.matchAll(EXPORTED_CLASS)].flatMap((match) => {
    const segment = source.slice(start, match.index);
    const isDefault = Boolean(match[1]);
    const selector = SELECTOR.exec(segment)?.[1] ?? null;

    start = match.index + match[0].length;

    if (!isDefault && !selector) return [];

    return [
      {
        name: isDefault ? defaultName : (match[2] ?? ''),
        isDefault,
        selector,
        shapes: [...segment.matchAll(SHAPE_DATA)].map((shape) => shape[1] ?? ''),
        componentSource: segment,
        ...(isDefault ? {} : { inputs: inputsOf(classBodyAt(source, start)) }),
      },
    ];
  });
};

export const exportsThemes = (source: string) => THEMES_EXPORT.test(source);

/** The named pieces `source` exports next to its drawing: each exported class with a selector, not the default export. */
export const namedPieceExportsOf = (source: string) => exportsOf(source, '').filter(({ isDefault }) => !isDefault);

/** The signal inputs of the named piece class `piece` that `source` exports; empty when it exports none by that name. */
export const pieceInputsOf = (source: string, piece: string) =>
  exportsOf(source, '').find((entry) => !entry.isDefault && entry.name === piece)?.inputs ?? [];

export const partSourceOf = (designRoot: string, product: string, part: string) => {
  const file = join(designRoot, product, part, PART_ENTRY);

  return existsSync(file) ? readFileSync(file, 'utf8') : '';
};

/** The first export a merged user of `part` imports by name from it: the piece the "allein" cell renders. */
export const usedPieceOf = (designRoot: string, product: string, part: string) =>
  (mergedPartUsersOf(designRoot, product).get(part) ?? [])
    .map((user) => join(designRoot, product, user, PART_ENTRY))
    .filter((entry) => existsSync(entry))
    .reduce<string | null>(
      (found, entry) => found ?? importedPieceOf(entry, part, partSourceOf(designRoot, product, part)),
      null,
    );

/** True when the merged part declares no `switches` export and lists at most one case, so its base case is its only case. */
export const hasOnlyBaseCase = (designRoot: string, product: string, part: string) => {
  const file = join(designRoot, product, part, PART_ENTRY);
  const inventory = join(designRoot, product, part, 'cases.json');

  return (
    existsSync(file) &&
    !SWITCHES_EXPORT.test(readFileSync(file, 'utf8')) &&
    (!existsSync(inventory) || (JSON.parse(readFileSync(inventory, 'utf8')) as unknown[]).length <= 1)
  );
};

/** Lists every merged part of a product, its theme parts included, with the file of each. */
export const mergedNamesOf = (designRoot: string, product: string): MergedName[] => {
  const mergedFile = join(designRoot, product, 'merged.json');

  if (!existsSync(mergedFile)) return [];

  const merged = JSON.parse(readFileSync(mergedFile, 'utf8')) as Record<string, MergedEntry | string>;

  return Object.entries(merged).map(([part, value]) => {
    const file = join(designRoot, product, part, PART_ENTRY);
    const entry = typeof value === 'object' && value ? value : {};

    return {
      part,
      file,
      isTheme: existsSync(file) && exportsThemes(readFileSync(file, 'utf8')),
      ...(entry.parent ? { parent: entry.parent } : {}),
      variant: entry.variant,
      round: entry.round,
      mergedAt: entry.changedAt ?? entry.at,
      decidedBy: entry.decidedBy,
    };
  });
};

/** Lists the merged parts a direction can import, theme parts left out, with the import a direction uses for each. */
export const mergedPartsOf = (designRoot: string, product: string): MergedPart[] =>
  mergedNamesOf(designRoot, product).flatMap(({ part, file, isTheme, parent }) =>
    isTheme || !existsSync(file)
      ? []
      : [
          {
            part,
            file,
            importPath: partImportPathOf(part),
            exports: exportsOf(readFileSync(file, 'utf8'), `${pascalCaseOf(part)}Part`),
            ...(parent ? { parent } : {}),
          },
        ],
  );

const hasValueImport = (clause: ts.ImportClause | undefined) => {
  if (!clause) return true;
  if (clause.isTypeOnly) return false;

  const bindings = clause.namedBindings;

  return (
    !!clause.name ||
    !bindings ||
    ts.isNamespaceImport(bindings) ||
    !bindings.elements.length ||
    bindings.elements.some((element) => !element.isTypeOnly)
  );
};

/**
 * Maps each merged part of a product to the other merged parts that import a value from it through
 * `@design/<layer>/<part>`; a type-only import does not make a user.
 */
export const mergedPartUsersOf = (designRoot: string, product: string): Map<string, string[]> => {
  const parts = mergedNamesOf(designRoot, product);
  const usersByPart = new Map<string, string[]>(parts.map(({ part }) => [part, []]));

  for (const { part, file } of parts) {
    if (!existsSync(file)) continue;

    for (const importedPart of importedPartsOf(readFileSync(file, 'utf8'), part))
      usersByPart.get(importedPart)?.push(part);
  }

  return usersByPart;
};

const importedPartsOf = (code: string, part: string) => {
  const source = ts.createSourceFile('direction.component.ts', code, ts.ScriptTarget.Latest);
  const importedParts = new Set<string>();

  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      !hasValueImport(statement.importClause)
    )
      continue;

    const match = PART_IMPORT.exec(statement.moduleSpecifier.text);
    const importedPart = match ? `${match[1]}/${match[2]}` : part;

    if (importedPart !== part) importedParts.add(importedPart);
  }

  return [...importedParts];
};

/**
 * The merged parts `part` imports a value from, in the order their tags first appear in its source; a part whose tag
 * never appears keeps its import order after the others.
 */
export const partsInPageOrderOf = (designRoot: string, product: string, part: string) => {
  const file = join(designRoot, product, part, PART_ENTRY);
  if (!existsSync(file)) return [];

  const code = readFileSync(file, 'utf8');
  const firstTagAt = (used: string) => {
    const usedFile = join(designRoot, product, used, PART_ENTRY);
    const selectors = existsSync(usedFile)
      ? exportsOf(readFileSync(usedFile, 'utf8'), 'Board').flatMap(({ isDefault, selector }) =>
          !isDefault && selector ? [selector] : [],
        )
      : [];
    const found = selectors
      .map((selector) => code.search(new RegExp(`<${escaped(selector)}(?![\\w-])`, 'u')))
      .filter((index) => index >= 0);

    return found.length ? Math.min(...found) : Infinity;
  };

  return importedPartsOf(code, part)
    .map((used) => ({ used, at: firstTagAt(used) }))
    .sort((first, second) => (first.at === second.at ? 0 : first.at < second.at ? -1 : 1))
    .map(({ used }) => used);
};

/**
 * The parent of each merged part: its stored `parent`, else its one user from `usersByPart`. A part with several users
 * or none, or whose derived parent would lead back to itself, has none.
 */
export const partParentsOf = (
  stored: Map<string, string | null>,
  usersByPart: Map<string, string[]>,
): Map<string, string | null> => {
  const parents = new Map(
    [...stored].map(([part, parent]) => {
      const users = usersByPart.get(part) ?? [];

      return [part, parent ?? (users.length === 1 ? (users[0] ?? null) : null)] as const;
    }),
  );
  const leadsBackTo = (part: string) => {
    const seen = new Set<string>();

    for (let at = parents.get(part); at; at = parents.get(at)) {
      if (at === part) return true;
      if (seen.has(at)) return false;
      seen.add(at);
    }

    return false;
  };

  for (const [part, parent] of parents) {
    if (parent && stored.get(part) === null && leadsBackTo(part)) parents.set(part, null);
  }

  return parents;
};

/**
 * True when a change of the merged part leaves Tom nothing to choose: its base case is its only case and no other
 * merged part uses it. A part with a user gets the choice of three directions first.
 */
export const changeSkipsModeChoice = (designRoot: string, product: string, part: string) =>
  hasOnlyBaseCase(designRoot, product, part) && !mergedPartUsersOf(designRoot, product).get(part)?.length;

/** The exports `file` imports by name as values from `@design/<part>`, in import order. */
export const importedPiecesOf = (file: string, part: string) => {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);

  return source.statements.flatMap((statement) => {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== partImportPathOf(part) ||
      statement.importClause?.isTypeOnly
    )
      return [];

    const bindings = statement.importClause?.namedBindings;

    return bindings && ts.isNamedImports(bindings)
      ? bindings.elements.filter((entry) => !entry.isTypeOnly).map((entry) => (entry.propertyName ?? entry.name).text)
      : [];
  });
};

/**
 * True when `piece` has required inputs and the board of the part `source` renders it itself, binding every one: the
 * piece then shows inside the part, and rendered alone it would fail on the inputs only the board sets.
 */
export const boardRendersPiece = (source: string, piece: string) => {
  const exported = exportsOf(source, '');
  const entry = exported.find((candidate) => !candidate.isDefault && candidate.name === piece);
  const board = exported.find((candidate) => candidate.isDefault);

  if (!entry?.selector || !board) return false;

  const tag = new RegExp(`<${entry.selector}(?![\\w-])([^>]*)>`, 'u').exec(board.componentSource);
  const required = (entry.inputs ?? []).filter((input) => input.isRequired);

  return (
    Boolean(tag) &&
    required.length > 0 &&
    required.every((input) => new RegExp(`(?:\\[\\(?|\\s)${input.name}\\b`, 'u').test(tag?.[1] ?? ''))
  );
};

/**
 * The piece the standalone cell renders for a change of `part`: the first export `file` imports by name that is not a
 * required-input piece the part's own board already renders. Null when there is none.
 */
export const importedPieceOf = (file: string, part: string, partSource = '') =>
  importedPiecesOf(file, part).find((piece) => !partSource || !boardRendersPiece(partSource, piece)) ?? null;

/** The lines that tell an agent how to use a part export: the import, the `imports` entry and the tag. */
export const importLineOf = (part: MergedPart, { name, isDefault, selector, inputs = [] }: PartExport) =>
  `import ${isDefault ? name : `{ ${name} }`} from '${part.importPath}'; imports: [${name}]` +
  (selector
    ? `; <${selector}${inputs.map((input) => (input.isModel ? ` [(${input.name})]="..."` : ` [${input.name}]="..."`)).join('')} />`
    : '') +
  (inputs.length
    ? `; inputs ${inputs.map((input) => `${input.name}: ${input.type}${input.isRequired ? ' (required)' : ''}${input.isModel ? ' (two-way)' : ''}`).join(', ')}`
    : '');

/** The query a host entry is imported with so its `@design/<layer>/<part>` import renders sketch `sketch` direction `direction`. */
export const childQueryOf = (sketch: string, direction: string) =>
  `child=${encodeURIComponent(`${sketch}:${direction}`)}&lang.ts`;

type SketchTarget = { target?: string; direction?: { variant: string }; discarded?: DiscardedPart[] };

export type SketchPart = { sketch: string; direction: string; file: string };

const readSketch = (designRoot: string, product: string, sketch: string) => {
  const file = join(designRoot, product, 'sketches', sketch, 'sketch.json');

  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as SketchTarget) : null;
};

/** Every sub-part discarded in the product, with the open sketch or merged part it was discarded from. */
export const discardedPartsOf = (designRoot: string, product: string): (DiscardedPart & { from: string })[] => {
  const sketches = join(designRoot, product, 'sketches');
  const open = (existsSync(sketches) ? readdirSync(sketches).sort() : []).flatMap((id) => {
    const json = readSketch(designRoot, product, id);

    return (json?.discarded ?? []).map(({ name, reason }) => ({ name, reason, from: json?.target ?? id }));
  });
  const mergedFile = join(designRoot, product, 'merged.json');
  const merged = existsSync(mergedFile)
    ? (JSON.parse(readFileSync(mergedFile, 'utf8')) as Record<string, MergedEntry | string>)
    : {};
  const ofMerged = Object.entries(merged).flatMap(([part, entry]) =>
    typeof entry === 'object' && entry
      ? (entry.discarded ?? []).map(({ name, reason }) => ({ name, reason, from: part }))
      : [],
  );

  return [...open, ...ofMerged];
};

const sketchPartFile = (designRoot: string, product: string, sketch: string, direction: string) => {
  const file = join(designRoot, product, 'sketches', sketch, direction, PART_ENTRY);

  return existsSync(file) ? { sketch, direction, file } : null;
};

const openSketchOfPart = (designRoot: string, product: string, part: string) => {
  const sketches = join(designRoot, product, 'sketches');
  const ids = existsSync(sketches) ? readdirSync(sketches).sort() : [];
  const sketch = ids.find((id) => readSketch(designRoot, product, id)?.target === part);

  if (!sketch) return null;

  const picked = readSketch(designRoot, product, sketch)?.direction?.variant;

  if (picked) return sketchPartFile(designRoot, product, sketch, picked);

  const drawn = readdirSync(join(sketches, sketch), { withFileTypes: true })
    .filter((entry) => /^[a-z]$/u.test(entry.name) && existsSync(join(sketches, sketch, entry.name, PART_ENTRY)))
    .map(({ name }) => name)
    .sort();

  return drawn[0] ? sketchPartFile(designRoot, product, sketch, drawn[0]) : null;
};

export type OpenPart = MergedPart & { sketch: string };

type OpenSketchJson = SketchTarget & { parent?: { sketch: string }; change?: unknown };

const shownDirectionOf = (sketchDir: string, json: OpenSketchJson) => {
  const picked = json.direction?.variant;
  const drawn = readdirSync(sketchDir, { withFileTypes: true })
    .filter((entry) => /^[a-z]$/u.test(entry.name) && existsSync(join(sketchDir, entry.name, PART_ENTRY)))
    .map(({ name }) => name)
    .sort();

  return picked && drawn.includes(picked) ? picked : drawn[0];
};

/**
 * The parts open sketches of the product draw and do not merge yet, each read from the direction `@design/<part>`
 * renders: the picked one, else the first drawn. Foundations, theme parts, edits of a merged part, the sketch
 * `ownSketch` and its parent sketch are left out.
 */
export const openPartsOf = (designRoot: string, product: string, ownSketch?: string): OpenPart[] => {
  const sketches = join(designRoot, product, 'sketches');
  if (!existsSync(sketches)) return [];

  const ids = readdirSync(sketches).sort();
  const jsonOf = (id: string) => {
    const file = join(sketches, id, 'sketch.json');
    return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as OpenSketchJson) : null;
  };
  const ownParent = ownSketch ? jsonOf(ownSketch)?.parent?.sketch : undefined;

  return ids.flatMap((sketch) => {
    const json = jsonOf(sketch);
    const part = json?.target?.split('@')[0];
    if (!json || !part || json.change || sketch === ownSketch || sketch === ownParent) return [];
    if (part.startsWith('foundations/') || existsSync(join(designRoot, product, part, PART_ENTRY))) return [];

    const direction = shownDirectionOf(join(sketches, sketch), json);
    if (!direction) return [];

    const file = join(sketches, sketch, direction, PART_ENTRY);
    const source = readFileSync(file, 'utf8');
    if (exportsThemes(source)) return [];

    const parent = json.parent ? jsonOf(json.parent.sketch)?.target?.split('@')[0] : undefined;

    return [
      {
        part,
        sketch,
        file,
        importPath: partImportPathOf(part),
        exports: exportsOf(source, `${pascalCaseOf(part)}Part`),
        ...(parent ? { parent } : {}),
      },
    ];
  });
};

/** The id of an open sketch that edits a part whose merged file exists, or null. */
export const openEditSketchOf = (designRoot: string, product: string, part: string) => {
  const sketches = join(designRoot, product, 'sketches');

  if (!existsSync(join(designRoot, product, part, PART_ENTRY)) || !existsSync(sketches)) return null;

  return (
    readdirSync(sketches)
      .sort()
      .find((id) => readSketch(designRoot, product, id)?.target === part) ?? null
  );
};

/** The open changes of merged parts that `file`, a direction of a sketch drawing `part`, imports a value from. */
export const openChangesUsedBy = (designRoot: string, product: string, file: string, part: string | undefined) =>
  existsSync(file)
    ? importedPartsOf(readFileSync(file, 'utf8'), part ?? '').flatMap((used) => {
        const sketch = openEditSketchOf(designRoot, product, used);

        return sketch ? [{ part: used, sketch }] : [];
      })
    : [];

/**
 * Maps `@design/<layer>/<part>` of each part an open sketch draws to the direction it renders, so a sketch that uses an
 * open change of a merged part type-checks against that change.
 */
export const sketchPartPathsOf = (productDir: string): Record<string, string[]> => {
  const sketches = join(productDir, 'sketches');
  const ids = existsSync(sketches) ? readdirSync(sketches) : [];
  const parts = new Set(ids.flatMap((id) => readSketch(dirname(productDir), basename(productDir), id)?.target ?? []));

  return Object.fromEntries(
    [...parts].flatMap((part) => {
      const found = openSketchOfPart(dirname(productDir), basename(productDir), part);

      return found ? [[partImportPathOf(part), [found.file]]] : [];
    }),
  );
};

const productOf = (designRoot: string, importer: string | undefined) => {
  const path = importer && relative(designRoot, importer.split('?')[0] ?? '');

  return path && !path.startsWith('..') ? (path.split(sep)[0] ?? null) : null;
};

const importingSketchOf = (designRoot: string, product: string, importer: string | undefined) => {
  const path = importer && relative(join(designRoot, product, 'sketches'), importer.split('?')[0] ?? '');

  return path && !path.startsWith('..') ? (path.split(sep)[0] ?? null) : null;
};

/**
 * The open sketch direction `@design/<layer>/<part>` resolves to from `importer`: the direction its `child` query names
 * when that sketch draws the part, else the open sketch of the part at its pick or its first drawn direction, while
 * the part is not merged or, for an importer in another open sketch, while the part has an open change.
 */
export const sketchPartOf = (designRoot: string, id: string, importer: string | undefined): SketchPart | null => {
  const match = PART_IMPORT.exec(id);
  const product = productOf(designRoot, importer);

  if (!match || !product) return null;

  const part = `${match[1]}/${match[2]}`;
  const [sketch, direction] = (new URLSearchParams(importer?.split('?')[1] ?? '').get('child') ?? '').split(':');
  const named =
    sketch && direction && readSketch(designRoot, product, sketch)?.target === part
      ? sketchPartFile(designRoot, product, sketch, direction)
      : null;

  if (named) return named;

  const open = openSketchOfPart(designRoot, product, part);

  if (!existsSync(join(designRoot, product, part, PART_ENTRY))) return open;

  const importing = importingSketchOf(designRoot, product, importer);

  return open && importing && importing !== open.sketch ? open : null;
};

/**
 * Resolves `@design/<layer>/<part>` imported from a file under `<designRoot>/<product>/` to the open sketch direction
 * `sketchPartOf` names, else to that product's merged part. Returns null for any other import.
 */
export const mergedPartFileOf = (designRoot: string, id: string, importer: string | undefined) => {
  const match = PART_IMPORT.exec(id);
  const product = productOf(designRoot, importer);

  if (!match || !product) return null;

  return (
    sketchPartOf(designRoot, id, importer)?.file ??
    join(designRoot, product, match[1] ?? '', match[2] ?? '', PART_ENTRY)
  );
};

/** The first named piece (an exported class with a selector, not the board) a direction file exports; null without one. */
export const namedPieceIn = (file: string) =>
  exportsOf(readFileSync(file, 'utf8'), 'Board').find(({ isDefault }) => !isDefault) ?? null;

const boardSelectorIn = (file: string) =>
  exportsOf(readFileSync(file, 'utf8'), 'Board').find(({ isDefault }) => isDefault)?.selector ?? null;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

type MergedUserPlacement = {
  designRoot: string;
  product: string;
  importPath: string;
  before: string;
  after: string;
};

/** Updates the tag of an imported board in the Studio parts that place it. */
export const mergedUserUpdatesOf = ({ designRoot, product, importPath, before, after }: MergedUserPlacement) => {
  const openingTag = new RegExp(`<${escaped(before)}(?=[\\s/>])`, 'u');
  const tag = new RegExp(`(</?)${escaped(before)}(?=[\\s/>])`, 'gu');

  return mergedNamesOf(designRoot, product).flatMap(({ file }) => {
    if (!existsSync(file)) return [];

    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
    const importsBoard = source.statements.some((statement) => {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== importPath ||
        statement.importClause?.isTypeOnly
      )
        return false;

      const { name, namedBindings } = statement.importClause ?? {};

      return (
        !!name ||
        (!!namedBindings &&
          ts.isNamedImports(namedBindings) &&
          namedBindings.elements.some((entry) => !entry.isTypeOnly && entry.propertyName?.text === 'default'))
      );
    });
    if (!importsBoard) return [];

    const dir = dirname(file);
    const files = readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      if (!entry.isFile() || !/\.(?:ts|html)$/u.test(entry.name)) return [];

      const path = join(dir, entry.name);

      return [{ path, text: path === file ? source.text : readFileSync(path, 'utf8') }];
    });
    return files.flatMap(({ path, text }) => {
      if (!openingTag.test(text)) return [];

      return [{ path, text: text.replace(tag, `$1${after}`) }];
    });
  });
};

/**
 * Renames the tags `befores` of the board `importPath` to `after` in every merged part and open sketch direction that
 * imports it. `skipSketch` is the sketch being merged.
 */
export const partUserUpdatesOf = (options: {
  designRoot: string;
  product: string;
  importPath: string;
  befores: string[];
  after: string;
  skipSketch: string;
}) => {
  const { designRoot, product, importPath, after } = options;
  const befores = options.befores.filter((before) => before !== after);
  if (!befores.length) return [];

  const tags = new RegExp(`(</?)(?:${befores.map(escaped).join('|')})(?=[\\s/>])`, 'gu');
  const mergedPaths = new Set(
    befores.flatMap((before) =>
      mergedUserUpdatesOf({ designRoot, product, importPath, before, after }).map(({ path }) => path),
    ),
  );
  const imports = new RegExp(`\\bfrom\\s*['"]${escaped(importPath)}['"]`, 'u');
  const sketchesDir = join(designRoot, product, 'sketches');
  const directionDirs = existsSync(sketchesDir)
    ? readdirSync(sketchesDir, { withFileTypes: true }).flatMap((sketch) =>
        sketch.isDirectory() && sketch.name !== options.skipSketch
          ? readdirSync(join(sketchesDir, sketch.name), { withFileTypes: true }).flatMap((direction) =>
              direction.isDirectory() ? [join(sketchesDir, sketch.name, direction.name)] : [],
            )
          : [],
      )
    : [];
  const sketchUpdates = directionDirs.flatMap((dir) => {
    const files = readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isFile() && /\.(?:ts|html)$/u.test(entry.name) ? [join(dir, entry.name)] : [],
    );
    if (!files.some((path) => imports.test(readFileSync(path, 'utf8')))) return [];

    return files.flatMap((path) => {
      const text = readFileSync(path, 'utf8');
      const changed = text.replace(tags, `$1${after}`);

      return changed === text ? [] : [{ path, text: changed }];
    });
  });

  return [
    ...[...mergedPaths].map((path) => ({ path, text: readFileSync(path, 'utf8').replace(tags, `$1${after}`) })),
    ...sketchUpdates,
  ];
};

/**
 * A host source with the tag of each `@design/<layer>/<part>` that resolves to an open sketch direction renamed to that
 * direction's board selector: the host may name the board of any direction of the sketch. Null when nothing changes.
 */
export const withSketchPartTags = (designRoot: string, code: string, importer: string) => {
  const product = productOf(designRoot, importer);
  let changed = code;

  for (const [, id] of code.matchAll(/\bfrom\s*['"](@design\/[\w.-]+\/[\w.-]+)['"]/gu)) {
    const found = sketchPartOf(designRoot, id ?? '', importer);
    const own = found && boardSelectorIn(found.file);

    if (!found || !own || !product) continue;

    const sketchDir = join(designRoot, product, 'sketches', found.sketch);
    const others = readdirSync(sketchDir).flatMap((key) => {
      const file = join(sketchDir, key, PART_ENTRY);
      const selector = key !== found.direction && existsSync(file) ? boardSelectorIn(file) : null;

      return selector && selector !== own ? [selector] : [];
    });

    for (const selector of others)
      changed = changed.replace(new RegExp(`(?<![\\w-])${escaped(selector)}(?![\\w-])`, 'gu'), own);
  }

  return changed === code ? null : changed;
};

const HOSTED_CHILD_EXPORT = 'ɵhostedChild';

/**
 * The line that re-exports the child a `child` query on `importer` names, or the part `<layer>/<part>` a `part` query
 * names, so a cell reads the child's own switches and themes from the module the host renders; null when the host
 * imports no such child.
 */
export const hostedChildExportOf = (designRoot: string, code: string, importer: string) => {
  const query = new URLSearchParams(importer.split('?')[1] ?? '');
  const [sketch, direction] = (query.get('child') ?? '').split(':');
  const part = query.get('part');
  const imports = [...code.matchAll(/\bfrom\s*['"](@design\/[\w.-]+\/[\w.-]+)['"]/gu)].map(([, id]) => id ?? '');

  if (part)
    return imports.includes(`@design/${part}`)
      ? `\nexport * as ${HOSTED_CHILD_EXPORT} from '@design/${part}';\n`
      : null;
  if (!sketch || !direction) return null;

  for (const id of imports) {
    const found = sketchPartOf(designRoot, id, importer);

    if (found?.sketch === sketch && found.direction === direction)
      return `\nexport * as ${HOSTED_CHILD_EXPORT} from '${id}';\n`;
  }

  return null;
};

/** The import path a product direction uses for the merged SDK change `components/<name>`. */
export const sdkImportPathOf = (target: string) => `@design-sdk/${target}`;

/** Resolves `@design-sdk/components/<name>` to the merged SDK change in `mergedDir`; null for any other import. */
export const mergedSdkFileOf = (mergedDir: string, id: string) => {
  const target = SDK_IMPORT.exec(id)?.[1];

  return target ? join(mergedDir, target, PART_ENTRY) : null;
};

/**
 * The import line of the merged SDK change `components/<name>` in `file`, or null while the file is missing. Its named
 * piece wins over the default export: a product renders it under the SDK selector, so the line names no tag.
 */
export const sdkImportLineOf = (file: string, target: string) => {
  if (!existsSync(file)) return null;

  const found = exportsOf(readFileSync(file, 'utf8'), `Sdk${pascalCaseOf(target.split('/')[1] ?? '')}`);
  const piece = found.find(({ isDefault }) => !isDefault);
  const partExport = piece ? { ...piece, selector: null } : found[0];

  return partExport
    ? importLineOf({ part: target, file, importPath: sdkImportPathOf(target), exports: [partExport] }, partExport)
    : null;
};
