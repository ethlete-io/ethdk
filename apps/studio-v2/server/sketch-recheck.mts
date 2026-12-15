import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { jsonText } from './http.mts';
import { COLOURS_PART } from '../src/app/foundations.mts';
import {
  isComparing,
  mergedDirectionOf,
  readJson,
  sketchDirOf,
  type SketchJson,
  writeFileMaking,
} from './sketch-actions.mts';
import { fixedColoursOf } from './sketch-users.mts';
import { needsThemeContrastRecheck } from './sketch-checking.mts';

/** `fixedColours`: the fixed colours the sketch still draws after the user merged the colours. */
export type Recheck = {
  changed: string[];
  unresolved: string[];
  fixedColours?: string[];
  checkedAt: string;
  adaptedAt?: string;
};

/** The render fingerprint of each case of a sketch, keyed by case id; null when the case did not render. */
export type CaseFingerprints = Record<string, string | null>;

export const SKETCH_CASES = 'case-fingerprints.json';

export type CasesReply =
  { kind: 'saved' } | { kind: 'rechecked'; recheck: Recheck } | { kind: 'ignored'; reason: string };

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id, at) => id === b[at]);

const recheckOf = (saved: CaseFingerprints, now: CaseFingerprints, fixedColours: string[]): Recheck => {
  const ids = [...new Set([...Object.keys(saved), ...Object.keys(now)])];

  return {
    changed: ids.filter((id) => typeof now[id] === 'string' && now[id] !== saved[id]),
    unresolved: ids.filter((id) => typeof now[id] !== 'string'),
    ...(fixedColours.length ? { fixedColours } : {}),
    checkedAt: new Date().toISOString(),
  };
};

const fixedColoursAfterColoursMergeOf = (sketchDir: string, json: SketchJson) => {
  const checked = json.checkingFor ? [json.checkingFor, ...(json.checkingFor.also ?? [])] : [];
  const direction = mergedDirectionOf(sketchDir, json);
  const entry = direction ? join(sketchDir, direction, 'direction.component.ts') : '';

  return checked.some(({ part }) => part === COLOURS_PART) && entry && existsSync(entry) ? fixedColoursOf(entry) : [];
};

/**
 * Takes the case fingerprints Studio rendered for a sketch. A ready sketch saves them as its base in case-fingerprints.json.
 * A checking sketch compares them to that base: all equal sets it back to ready, a changed case (or one without a
 * saved base), one that did not render, or a fixed colour after the user merged the colours keeps it checking. The result is written to `recheck` in its sketch.json. An adapted
 * sketch keeps its recheck until the user has seen the adaptation.
 */
export const takeSketchCases = (
  designRoot: string,
  product: string,
  sketch: string,
  fingerprints: CaseFingerprints,
): CasesReply => {
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const file = join(sketchDir, 'sketch.json');
  const casesFile = join(sketchDir, SKETCH_CASES);

  if (!existsSync(file)) return { kind: 'ignored', reason: 'Kein Sketch.' };

  const json = readJson<SketchJson>(file);

  if (json.status === 'ready') {
    if (Object.values(fingerprints).some((fingerprint) => fingerprint === null))
      return { kind: 'ignored', reason: 'Ein Fall rendert nicht.' };

    const text = jsonText(fingerprints);
    if (!existsSync(casesFile) || readFileSync(casesFile, 'utf8') !== text) writeFileMaking(casesFile, text);

    return { kind: 'saved' };
  }

  if (json.status !== 'checking') return { kind: 'ignored', reason: 'Der Sketch ist weder bereit noch in Prüfung.' };
  if (json.recheck?.adaptedAt) return { kind: 'rechecked', recheck: json.recheck };

  const saved = existsSync(casesFile) ? readJson<CaseFingerprints>(casesFile) : null;
  const recheck = recheckOf(saved ?? {}, fingerprints, fixedColoursAfterColoursMergeOf(sketchDir, json));
  const settled =
    !recheck.changed.length && !recheck.unresolved.length && !recheck.fixedColours && !needsThemeContrastRecheck(json);
  const known =
    !settled &&
    json.recheck &&
    sameIds(json.recheck.changed, recheck.changed) &&
    sameIds(json.recheck.unresolved, recheck.unresolved) &&
    sameIds(json.recheck.fixedColours ?? [], recheck.fixedColours ?? []);

  if (known) return { kind: 'rechecked', recheck: json.recheck as Recheck };

  writeFileMaking(file, jsonText({ ...json, status: settled ? 'ready' : 'checking', recheck }));

  return { kind: 'rechecked', recheck };
};

/**
 * Resolves once Studio has rendered the sketch again after a merge set it checking (its case keeper posts
 * /api/sketch-cases within seconds), or after `timeoutMs`.
 */
export const untilCompared = (
  designRoot: string,
  product: string,
  sketch: string,
  { timeoutMs = 20_000, stepMs = 250 }: { timeoutMs?: number; stepMs?: number } = {},
) => {
  const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  const end = Date.now() + timeoutMs;

  return new Promise<void>((resolve) => {
    const look = () => {
      if (!existsSync(file) || !isComparing(readJson<SketchJson>(file)) || Date.now() >= end) return resolve();
      setTimeout(look, stepMs);
    };
    look();
  });
};
