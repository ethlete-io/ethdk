import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { jsonLayoutOf } from '../json-layout';

export const REPOINT_FLAG = '--repoint';

const CAPABILITIES_FILE = 'capabilities.json';

type CapabilityPlace = { part: string; action: string };

type Placed = { id: string; place: CapabilityPlace };

const isPlaced = (entry: unknown): entry is Placed => {
  if (typeof entry !== 'object' || entry === null) return false;

  const { id, place } = entry as Record<string, unknown>;

  return (
    typeof id === 'string' &&
    typeof place === 'object' &&
    place !== null &&
    typeof (place as Record<string, unknown>)['part'] === 'string' &&
    typeof (place as Record<string, unknown>)['action'] === 'string'
  );
};

const readCapabilities = (dir: string): unknown[] | string | null => {
  const file = join(dir, CAPABILITIES_FILE);

  if (!existsSync(file)) return null;

  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));

    return typeof parsed === 'object' &&
      parsed !== null &&
      Array.isArray((parsed as Record<string, unknown>)['capabilities'])
      ? ((parsed as Record<string, unknown>)['capabilities'] as unknown[])
      : `${CAPABILITIES_FILE} needs a "capabilities" list`;
  } catch (error) {
    return `${CAPABILITIES_FILE} is no JSON: ${error instanceof Error ? error.message : String(error)}`;
  }
};

/** The capabilities of a product whose place is `part`, or why `capabilities.json` cannot be read. */
export const capabilitiesPlacedOn = (options: { productDir: string; part: string }): Placed[] | string => {
  const capabilities = readCapabilities(options.productDir);

  if (capabilities === null) return [];
  if (!Array.isArray(capabilities)) return capabilities;

  return capabilities.filter(isPlaced).filter((entry) => entry.place.part === options.part);
};

/** Parses `--repoint <capability-id>=<part>:<action>` values into new places by capability id, or why not. */
export const repointsOf = (values: readonly string[]): Map<string, CapabilityPlace> | string => {
  const repoints = new Map<string, CapabilityPlace>();

  for (const value of values) {
    const match = /^([^=\s]+)=([^:\s]+\/[^:\s]+):(\S+)$/u.exec(value);

    if (!match) return `${REPOINT_FLAG} ${value}: needs <capability-id>=<layer>/<name>:<action>`;

    const [, id = '', part = '', action = ''] = match;

    if (repoints.has(id)) return `${REPOINT_FLAG} names ${id} twice`;

    repoints.set(id, { part, action });
  }

  return repoints;
};

/**
 * Why the capabilities placed on `removed` cannot be repointed with `repoints`, or null: every one needs a repoint,
 * each repoint names one of them, and its new part is another part of the product.
 */
export const repointProblemOf = (options: {
  removed: string;
  placed: readonly Placed[];
  repoints: ReadonlyMap<string, CapabilityPlace>;
  parts: readonly string[];
}) => {
  const { removed, placed, repoints, parts } = options;
  const ids = new Set(placed.map((entry) => entry.id));
  const stray = [...repoints.keys()].filter((id) => !ids.has(id));

  if (stray.length > 0) return `${stray.join(', ')}: no capability placed on ${removed} - drop that ${REPOINT_FLAG}`;

  const unknown = [...repoints.entries()].filter(([, place]) => place.part === removed || !parts.includes(place.part));

  if (unknown.length > 0)
    return unknown
      .map(([id, place]) => `${REPOINT_FLAG} ${id}: ${place.part} is no other part of the product`)
      .join('\n');

  const open = placed.filter((entry) => !repoints.has(entry.id));

  if (open.length === 0) return null;

  return [
    `${removed} is the place of ${open.length} capability place(s) in ${CAPABILITIES_FILE}:`,
    ...open.map((entry) => `  ${entry.id} (${entry.place.part}:${entry.place.action})`),
    `repoint each with ${REPOINT_FLAG} <capability-id>=<layer>/<name>:<action>`,
  ].join('\n');
};

const placeEndOf = (source: string, start: number) => {
  let depth = 0;
  let inString = false;

  for (let index = start; index < source.length; index++) {
    const char = source[index];

    if (inString) {
      if (char === '\\') index++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return index + 1;
  }

  return -1;
};

const placeTextOf = ({ place, multiline, indent }: { place: CapabilityPlace; multiline: boolean; indent: string }) =>
  multiline
    ? `{\n${indent}  "part": ${JSON.stringify(place.part)},\n${indent}  "action": ${JSON.stringify(place.action)}\n${indent}}`
    : `{ "part": ${JSON.stringify(place.part)}, "action": ${JSON.stringify(place.action)} }`;

const editedSourceOf = (source: string, repoints: ReadonlyMap<string, CapabilityPlace>) => {
  let edited = source;

  for (const [id, place] of repoints) {
    const idAt = edited.indexOf(`"id": ${JSON.stringify(id)}`);
    const placeKey = idAt < 0 ? null : /"place":\s*\{/u.exec(edited.slice(idAt));

    if (!placeKey) return null;

    const start = idAt + placeKey.index + placeKey[0].length - 1;
    const end = placeEndOf(edited, start);

    if (end < 0) return null;

    const lineStart = edited.lastIndexOf('\n', start) + 1;
    const indent = /^\s*/u.exec(edited.slice(lineStart, start))?.[0] ?? '';

    edited = `${edited.slice(0, start)}${placeTextOf({ place, multiline: edited.slice(start, end).includes('\n'), indent })}${edited.slice(end)}`;
  }

  return edited;
};

/**
 * Rewrites the place of each capability in `repoints` in the product's `capabilities.json`, keeping the layout of
 * every other line, and returns the file it wrote.
 */
export const writeRepoints = (options: { productDir: string; repoints: ReadonlyMap<string, CapabilityPlace> }) => {
  const file = join(options.productDir, CAPABILITIES_FILE);
  const source = readFileSync(file, 'utf8');
  const parsed = JSON.parse(source) as { capabilities: Record<string, unknown>[] };
  const expected = {
    ...parsed,
    capabilities: parsed.capabilities.map((entry) => {
      const place = typeof entry['id'] === 'string' ? options.repoints.get(entry['id']) : undefined;

      return place ? { ...entry, place } : entry;
    }),
  };
  const edited = editedSourceOf(source, options.repoints);
  const exact = (() => {
    try {
      return edited !== null && JSON.stringify(JSON.parse(edited)) === JSON.stringify(expected);
    } catch {
      return false;
    }
  })();

  writeFileSync(file, exact && edited !== null ? edited : jsonLayoutOf(expected));

  return file;
};
