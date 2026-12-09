import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pixelsOfPng, samePixels } from './picture-compare.mts';
import { readJson, sketchDirOf, type SketchJson } from './sketch-actions.mts';

export type Recheck = { changed: string[]; unresolved: string[]; checkedAt: string };

export type RecheckOptions = {
  cases: string[];
  render: (caseId: string) => Buffer | Promise<Buffer>;
  before: Record<string, Buffer>;
};

type RecheckedSketchJson = SketchJson & { recheck?: Recheck };

const verdictOf = async (caseId: string, { render, before }: RecheckOptions) => {
  const saved = before[caseId];
  let after: Buffer;

  try {
    after = await render(caseId);
  } catch {
    return 'unresolved';
  }

  return saved && samePixels(pixelsOfPng(saved), pixelsOfPng(after)) ? 'same' : 'changed';
};

/**
 * Re-renders the cases of a 'checking' sketch and compares each to its saved picture: all equal sets the sketch back
 * to 'ready', otherwise it stays 'checking'. Writes the changed and unresolved (render failed) case ids to
 * `recheck` in its sketch.json and returns them, or null when the sketch is not 'checking'.
 */
export const recheckSketch = async (
  designRoot: string,
  product: string,
  sketch: string,
  options: RecheckOptions,
): Promise<Recheck | null> => {
  const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');

  if (readJson<SketchJson>(file).status !== 'checking') return null;

  const verdicts = await Promise.all(options.cases.map((caseId) => verdictOf(caseId, options)));
  const recheck: Recheck = {
    changed: options.cases.filter((_, at) => verdicts[at] === 'changed'),
    unresolved: options.cases.filter((_, at) => verdicts[at] === 'unresolved'),
    checkedAt: new Date().toISOString(),
  };
  const json = readJson<RecheckedSketchJson>(file);

  if (json.status !== 'checking') return null;

  const settled = !recheck.changed.length && !recheck.unresolved.length;

  writeFileSync(file, JSON.stringify({ ...json, status: settled ? 'ready' : 'checking', recheck }, null, 2) + '\n');

  return recheck;
};
