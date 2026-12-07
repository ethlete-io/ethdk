import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { sketchDirOf } from './sketch-actions.mts';

type CellReport = { elements: string[]; sourceMtime: number };

const keyOf = (product: string, sketch: string, direction: string) => `${product}/${sketch}/${direction}`;

const sourceMtimeOf = (designRoot: string, product: string, sketch: string, direction: string) => {
  const source = join(sketchDirOf(designRoot, product, sketch), direction, 'direction.component.ts');

  return existsSync(source) ? statSync(source).mtimeMs : -1;
};

const cellReport = (folder: string) => {
  const reportFileOf = (designRoot: string) =>
    join(tmpdir(), folder, `${createHash('sha1').update(resolve(designRoot)).digest('hex').slice(0, 16)}.json`);

  const reportsOf = (designRoot: string): Record<string, CellReport> => {
    const file = reportFileOf(designRoot);

    try {
      return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    } catch {
      return {};
    }
  };

  const record = (designRoot: string, product: string, sketch: string, direction: string, elements: string[]) => {
    const reports = reportsOf(designRoot);
    const key = keyOf(product, sketch, direction);

    if (elements.length)
      reports[key] = { elements, sourceMtime: sourceMtimeOf(designRoot, product, sketch, direction) };
    else delete reports[key];

    const file = reportFileOf(designRoot);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(reports));
  };

  const of = (designRoot: string, product: string, sketch: string, direction: string) => {
    const report = reportsOf(designRoot)[keyOf(product, sketch, direction)];

    return report && report.sourceMtime === sourceMtimeOf(designRoot, product, sketch, direction)
      ? report.elements
      : [];
  };

  return { record, of };
};

const clipped = cellReport('studio-v2-clipped');
const switchFailures = cellReport('studio-v2-switches');

/** Keeps the cut-off elements the live cell reports, in a file the agent script of the same project reads. */
export const recordClipped = clipped.record;

/** The elements the live cell last reported as cut off, empty when the direction file changed since that report. */
export const clippedOf = clipped.of;

/** Keeps the switch combinations the live cell could not render, in a file the agent script reads. */
export const recordSwitchFailures = switchFailures.record;

/** The switch combinations the live cell last failed to render, empty when the direction file changed since. */
export const switchFailuresOf = switchFailures.of;
