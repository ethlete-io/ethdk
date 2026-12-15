import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { studioStateDir } from './running-studio.mts';
import { sketchDirOf, writeFileMaking } from './sketch-actions.mts';

type CellReport<T> = { elements: T[]; sourceMtime: number; recordedAt?: number };

export type LayoutEntry = {
  kind: 'cut' | 'scroll' | 'ellipsis' | 'spill' | 'contrast' | 'faded' | 'overpaint' | 'small';
  label: string;
  colourTheme?: string;
};

const keyOf = (product: string, sketch: string, direction: string) => `${product}/${sketch}/${direction}`;

const sourceMtimeOf = (designRoot: string, product: string, sketch: string, direction: string) => {
  const source = join(sketchDirOf(designRoot, product, sketch), direction, 'direction.component.ts');

  return existsSync(source) ? statSync(source).mtimeMs : -1;
};

const directionOf = (directionAtCell: string) => directionAtCell.split('@')[0] ?? directionAtCell;

/** `record` takes `direction` or `direction@cell`; `of` joins the reports of every cell of the direction. */
const cellReport = <T,>(folder: string) => {
  const reportFileOf = (designRoot: string) =>
    join(studioStateDir(), folder, `${createHash('sha1').update(resolve(designRoot)).digest('hex').slice(0, 16)}.json`);

  const reportsOf = (designRoot: string): Record<string, CellReport<T>> => {
    const file = reportFileOf(designRoot);

    try {
      return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    } catch {
      return {};
    }
  };

  const record = (designRoot: string, product: string, sketch: string, direction: string, elements: T[]) => {
    const reports = reportsOf(designRoot);
    const key = keyOf(product, sketch, direction);

    if (elements.length)
      reports[key] = {
        elements,
        sourceMtime: sourceMtimeOf(designRoot, product, sketch, directionOf(direction)),
        recordedAt: Date.now(),
      };
    else delete reports[key];
    if (key !== keyOf(product, sketch, directionOf(direction)))
      delete reports[keyOf(product, sketch, directionOf(direction))];

    writeFileMaking(reportFileOf(designRoot), JSON.stringify(reports));
  };

  const of = (designRoot: string, product: string, sketch: string, direction: string, since = 0): T[] => {
    const key = keyOf(product, sketch, direction);
    const sourceMtime = sourceMtimeOf(designRoot, product, sketch, direction);

    return Object.entries(reportsOf(designRoot)).flatMap(([cell, report]) =>
      (cell === key || cell.startsWith(`${key}@`)) &&
      report.sourceMtime === sourceMtime &&
      (report.recordedAt ?? 0) >= since
        ? report.elements
        : [],
    );
  };

  return { record, of };
};

const layout = cellReport<LayoutEntry>('layout');
const switchFailures = cellReport<string>('switches');

/** Keeps the layout breaks the live cell reports, in a file the agent script of the same project reads. */
export const recordLayout = layout.record;

/**
 * The layout breaks the live cells last reported, empty when the direction file changed since that report. With
 * `since`, only reports recorded from then on count: a cell that no longer renders never clears its own report.
 */
export const layoutOf = layout.of;

/** Keeps the switch combinations the live cell could not render, in a file the agent script reads. */
export const recordSwitchFailures = switchFailures.record;

/** The switch combinations the live cell last failed to render, empty when the direction file changed since. */
export const switchFailuresOf = switchFailures.of;

const LAYOUT_KINDS = new Set<unknown>([
  'cut',
  'scroll',
  'ellipsis',
  'spill',
  'contrast',
  'faded',
  'overpaint',
  'small',
]);

/** Reads the layout entries and their optional contrast theme from a request body. */
export const layoutEntriesOf = (value: unknown): LayoutEntry[] =>
  Array.isArray(value)
    ? value.flatMap((entry) =>
        entry && LAYOUT_KINDS.has(entry.kind) && typeof entry.label === 'string'
          ? [
              {
                kind: entry.kind,
                label: entry.label,
                ...(entry.kind === 'contrast' &&
                typeof entry.colourTheme === 'string' &&
                /^et-color--[\w-]+$/u.test(entry.colourTheme)
                  ? { colourTheme: entry.colourTheme }
                  : {}),
              },
            ]
          : [],
      )
    : [];
