import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { mergedNamesOf, mergedPartUsersOf } from './merged-parts.mts';
import { drawsTag, rebuiltAfterOf } from './part-rebuild.mts';
import { designRootOf, lastRoundOf, readJson, roundOf, sketchDirOf, type SketchJson } from './sketch-actions.mts';
import { readyKeysOf } from './sketch-ready.mts';
import { cssOf, hardCodedColoursInCss } from './source-css.mts';
import { looseColoursOf } from './tailwind-first.mts';

const PART_IMPORT = /^@design\/([\w.-]+)\/([\w.-]+)$/u;

export type SketchUse = { direction: string; through: string | null };

export type SketchUser = { sketch: string; uses: SketchUse[] };

const isValueImport = (clause: ts.ImportClause | undefined) => {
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

export const valueImportedPartsOf = (file: string) => {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);

  return source.statements.flatMap((statement) => {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      !isValueImport(statement.importClause)
    )
      return [];

    const match = PART_IMPORT.exec(statement.moduleSpecifier.text);

    return match ? [`${match[1]}/${match[2]}`] : [];
  });
};

export const transitiveUsersOf = (designRoot: string, product: string, part: string) => {
  const usersByPart = mergedPartUsersOf(designRoot, product);
  const found = new Set<string>();
  const queue = [...(usersByPart.get(part) ?? [])];

  for (let user = queue.shift(); user; user = queue.shift()) {
    if (user === part || found.has(user)) continue;

    found.add(user);
    queue.push(...(usersByPart.get(user) ?? []));
  }

  return found;
};

const countedDirectionsOf = (sketchDir: string, json: SketchJson) => {
  if (json.status === 'ready') return readyKeysOf(sketchDir, json);

  const lastRound = lastRoundOf(json);

  return readdirSync(sketchDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^[a-z]$/u.test(entry.name) && roundOf(json, entry.name) === lastRound)
    .map(({ name }) => name)
    .sort();
};

/**
 * Lists the open sketches of a product whose directions import a value from merged `part`, directly or through
 * merged parts that use it. A ready sketch counts its ready direction, any other sketch every direction of its last
 * round; `through` names the imported merged part an indirect use goes through, null for a direct use.
 */
export const sketchUsersOf = (designRoot: string, product: string, part: string): SketchUser[] => {
  const sketchesDir = join(designRoot, product, 'sketches');

  if (!existsSync(sketchesDir)) return [];

  const indirect = transitiveUsersOf(designRoot, product, part);

  return readdirSync(sketchesDir)
    .sort()
    .flatMap((sketch) => {
      const sketchDir = sketchDirOf(designRoot, product, sketch);
      const jsonFile = join(sketchDir, 'sketch.json');

      if (!existsSync(jsonFile)) return [];

      const json = readJson<SketchJson>(jsonFile);
      const uses = countedDirectionsOf(sketchDir, json).flatMap((direction): SketchUse[] => {
        const file = join(sketchDir, direction, 'direction.component.ts');

        if (!existsSync(file)) return [];

        const imported = valueImportedPartsOf(file);

        if (imported.includes(part)) return [{ direction, through: null }];

        const through = imported.filter((name) => indirect.has(name)).sort()[0];

        return through ? [{ direction, through }] : [];
      });

      return uses.length ? [{ sketch, uses }] : [];
    });
};

/** The fixed colours the direction entry `file` draws in its CSS or markup, as the ready check names them. */
export const fixedColoursOf = (file: string): string[] => {
  const source = readFileSync(file, 'utf8');
  const css = cssOf(source);

  return [...new Set([...hardCodedColoursInCss(css), ...looseColoursOf(source, css)])];
};

/**
 * The ready or checking sketches of a product, outside foundations, whose ready direction still draws a fixed colour:
 * a merged colour foundation makes each of them pick its theme tokens.
 */
export const fixedColourUsersOf = (designRoot: string, product: string): SketchUser[] => {
  const sketchesDir = join(designRoot, product, 'sketches');

  if (!existsSync(sketchesDir)) return [];

  return readdirSync(sketchesDir)
    .sort()
    .flatMap((sketch) => {
      const sketchDir = sketchDirOf(designRoot, product, sketch);
      const jsonFile = join(sketchDir, 'sketch.json');

      if (!existsSync(jsonFile)) return [];

      const json = readJson<SketchJson>(jsonFile);

      if ((json.status !== 'ready' && json.status !== 'checking') || json.target?.startsWith('foundations/')) return [];

      const uses = readyKeysOf(sketchDir, json).flatMap((direction): SketchUse[] => {
        const file = join(sketchDir, direction, 'direction.component.ts');

        if (!existsSync(file)) return [];

        return fixedColoursOf(file).length ? [{ direction, through: null }] : [];
      });

      return uses.length ? [{ sketch, uses }] : [];
    });
};

export type RebuildUser = { part: string; entry: string; afterEntry: string; revision: number };

/**
 * The consumer's merged parts that draw the part a scoped rebuild sketch rebuilds, each with the entry as merged and
 * the after board of the rebuild's published revision; none when no case of the rebuild changes.
 */
export const rebuildUsersOf = (designRoot: string, product: string, sketch: string): RebuildUser[] => {
  const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  const json = existsSync(file) ? readJson<SketchJson>(file) : null;
  const { scope } = json ?? {};

  if (!json || !scope?.consumer) return [];

  const after = rebuiltAfterOf(designRoot, product, scope.note);

  if (!after?.changes) return [];

  const consumerRoot = designRootOf(scope.consumer.project);
  const tag = `et-${(json.target ?? '').split('/')[1]}`;

  return mergedNamesOf(consumerRoot, scope.consumer.product).flatMap(({ part, file: entry }) =>
    existsSync(entry) && drawsTag(dirname(entry), tag)
      ? [{ part, entry, afterEntry: after.entry, revision: after.revision }]
      : [],
  );
};
