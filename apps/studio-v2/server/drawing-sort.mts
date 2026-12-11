import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import type { PageDrawing, PageDrawingsSource } from './page-drawings.mts';
import { writeFileMaking } from './sketch-actions.mts';

export type SubPartDestination = { kind: 'sub-part'; part: string };
export type SwitchDestination = { kind: 'switch'; switch: string; value: unknown };
export type CombinationDestination = { kind: 'combination'; of: (SubPartDestination | SwitchDestination)[] };
export type DrawingDestination = SubPartDestination | SwitchDestination | CombinationDestination;
export type DrawingSort = Record<string, DrawingDestination>;
export type BaseDestination = { kind: 'base' };
export type OwnDestination = { kind: 'own' };
export type SortedDrawing = {
  drawing: PageDrawing;
  destination: DrawingDestination | BaseDestination | OwnDestination | null;
};

export const DRAWING_SORT = 'drawings.json';

const identifier = (value: string) => /^[\w.-]+$/u.test(value) && value !== '.' && value !== '..';
const isPartName = (value: unknown): value is string =>
  typeof value === 'string' && value.split('/').length === 2 && value.split('/').every(identifier);

export const drawingSortFileOf = (sketchDir: string) => join(sketchDir, DRAWING_SORT);

/** The destination problems of `destination` on a page whose drawings are `drawings`; empty when it is valid. */
export const destinationProblemsOf = (destination: DrawingDestination, drawings: PageDrawing[]): string[] => {
  const inputs = new Set(drawings.flatMap(({ inputs }) => Object.keys(inputs)));
  const single = (entry: SubPartDestination | SwitchDestination): string[] => {
    if (entry.kind === 'sub-part')
      return isPartName(entry.part) ? [] : [`sub-part ${String(entry.part)} is not a part name <layer>/<name>.`];
    if (entry.kind === 'switch')
      return inputs.has(entry.switch)
        ? []
        : [`switch ${String(entry.switch)} is no input of the page (inputs: ${[...inputs].join(', ') || 'none'}).`];
    return [`unknown destination kind ${String((entry as { kind?: unknown }).kind)}.`];
  };

  if (destination.kind !== 'combination') return single(destination);
  if (!Array.isArray(destination.of) || destination.of.length < 2)
    return ['a combination names at least two destinations.'];
  return destination.of.flatMap((entry) =>
    entry.kind === 'sub-part' || entry.kind === 'switch'
      ? single(entry)
      : ['a combination holds only sub-parts and switches.'],
  );
};

/** The destination of each sorted drawing, written in the change sketch folder; an empty map when nothing is sorted. */
export const readDrawingSort = (sketchDir: string): DrawingSort => {
  const file = drawingSortFileOf(sketchDir);
  if (!existsSync(file)) return {};
  const value: unknown = JSON.parse(readFileSync(file, 'utf8'));
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as DrawingSort) : {};
};

/**
 * Sorts drawing `id` of the page to `destination`, or makes it unsorted again with null. Throws with the problem
 * when the page has no such drawing or the destination is invalid. Returns the whole sort after the write.
 */
export const sortDrawing = (
  sketchDir: string,
  drawings: PageDrawing[],
  id: string,
  destination: DrawingDestination | null,
): DrawingSort => {
  if (!drawings.some((drawing) => drawing.id === id))
    throw new Error(`The page has no drawing ${id} (drawings: ${drawings.map((drawing) => drawing.id).join(', ')}).`);
  const problems = destination ? destinationProblemsOf(destination, drawings) : [];
  if (problems.length) throw new Error(`Drawing ${id} cannot go there: ${problems.join(' ')}`);

  const rest = Object.fromEntries(Object.entries(readDrawingSort(sketchDir)).filter(([key]) => key !== id));
  const sort = destination ? { ...rest, [id]: destination } : rest;
  mkdirSync(sketchDir, { recursive: true });
  writeFileMaking(drawingSortFileOf(sketchDir), `${JSON.stringify(sort, null, 2)}\n`);
  return sort;
};

/**
 * Every drawing of the page in page order with its destination; an unsorted drawing has destination null. The one
 * drawing of a page without switches or cases (`source` `base`) is the base case unless it was sorted elsewhere.
 * A drawing `isOwn` says the merged direction still explains is its own destination.
 */
export const sortedDrawingsOf = (
  drawings: PageDrawing[],
  sort: DrawingSort,
  source?: PageDrawingsSource,
  isOwn?: (drawing: PageDrawing) => boolean,
): SortedDrawing[] =>
  drawings.map((drawing) => ({
    drawing,
    destination: sort[drawing.id] ?? (source === 'base' ? { kind: 'base' } : isOwn?.(drawing) ? { kind: 'own' } : null),
  }));

export type SubPartDrawing = { id: string; width: string | null; inputs: Record<string, unknown> };

const subPartShareOf = (
  drawing: PageDrawing,
  destination: DrawingDestination | undefined,
  part: string,
): Record<string, unknown> | null => {
  if (destination?.kind === 'sub-part') return destination.part === part ? drawing.inputs : null;
  if (destination?.kind !== 'combination') return null;
  if (!destination.of.some((entry) => entry.kind === 'sub-part' && entry.part === part)) return null;
  const pageSwitches = new Set(destination.of.flatMap((entry) => (entry.kind === 'switch' ? [entry.switch] : [])));
  return Object.fromEntries(Object.entries(drawing.inputs).filter(([name]) => !pageSwitches.has(name)));
};

/**
 * The states sub-part `part` gets from the page, in page order: each drawing sorted to it with the inputs it draws.
 * A combination drawing keeps only the sub-part's share, without the page switches it names.
 */
export const drawingsForSubPart = (drawings: PageDrawing[], sort: DrawingSort, part: string): SubPartDrawing[] =>
  drawings.flatMap((drawing) => {
    const inputs = subPartShareOf(drawing, sort[drawing.id], part);
    return inputs ? [{ id: drawing.id, width: drawing.width?.name ?? null, inputs }] : [];
  });

export type SubPart = { part: string; switches: Record<string, unknown[]> };

const subPartNamesOf = (destination: DrawingDestination): string[] =>
  destination.kind === 'sub-part'
    ? [destination.part]
    : destination.kind === 'combination'
      ? destination.of.flatMap((entry) => (entry.kind === 'sub-part' ? [entry.part] : []))
      : [];

const distinctOf = (values: unknown[]) =>
  values.filter((value, at) => values.findIndex((other) => JSON.stringify(other) === JSON.stringify(value)) === at);

/**
 * Every sub-part the sort names, combination members included, in first-named order. Each carries the switch values
 * its drawings on the page draw (from `drawings`): one key per input with its distinct values in page order.
 */
export const subPartsOf = (sort: DrawingSort, drawings: PageDrawing[] = []): SubPart[] =>
  [...new Set(Object.values(sort).flatMap(subPartNamesOf))].map((part) => {
    const shares = drawingsForSubPart(drawings, sort, part).map(({ inputs }) => inputs);
    const keys = [...new Set(shares.flatMap((inputs) => Object.keys(inputs)))];
    return {
      part,
      switches: Object.fromEntries(
        keys.map((key) => [key, distinctOf(shares.flatMap((inputs) => (key in inputs ? [inputs[key]] : [])))]),
      ),
    };
  });

const switchesStatementOf = (source: string) => {
  const file = ts.createSourceFile('direction.component.ts', source, ts.ScriptTarget.Latest, true);
  return file.statements.find(
    (statement) =>
      ts.isVariableStatement(statement) &&
      statement.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword) &&
      statement.declarationList.declarations.some(({ name }) => ts.isIdentifier(name) && name.text === 'switches'),
  );
};

/** `source` with its `export const switches` literal set to `switches`, appended when it declares none. */
export const withSwitchesExport = (source: string, switches: Record<string, unknown[]>): string => {
  const literal = `export const switches = ${JSON.stringify(switches)} as const;`;
  const existing = switchesStatementOf(source);
  return existing
    ? `${source.slice(0, existing.getStart())}${literal}${source.slice(existing.getEnd())}`
    : `${source.trimEnd()}\n\n${literal}\n`;
};

export const withSwitchesStub = (source: string): string =>
  switchesStatementOf(source) ? source : withSwitchesExport(source, {});
