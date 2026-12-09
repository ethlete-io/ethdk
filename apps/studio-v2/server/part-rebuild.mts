import { cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type {
  PartCase,
  PartTheme,
  PartThemeChoices,
  RebuildPair,
  RebuildVerdictEntry,
  RebuildView,
} from '../src/app/part-cases.types.ts';
import {
  caseContextOf,
  isSameProject,
  partCaseSourceOf,
  type PartRoots,
  readPartCases,
  REBUILD_INVENTORY,
  rebuildDirOf,
  type RebuildInventory,
} from './part-cases.mts';
import {
  designRootOf,
  emptyDirectionSource,
  notesDirOf,
  notesOf,
  ownLookOf,
  readJson,
  type SketchJson,
  sketchDirOf,
  subdirectories,
  subSketchDirectionSource,
  writeFileMaking,
} from './sketch-actions.mts';
import { DIRECTION_ENTRY } from './sketch-store.mts';

export type RebuildTarget = { inputs: Record<string, unknown>; interaction: string; theme: PartTheme };
export type RebuildCase = { id: string; before: RebuildTarget; after: RebuildTarget };
export type PublishedRebuild = {
  owner: string;
  part: string;
  note: string;
  consumer: { project: string; product: string };
  revision: number;
  publishedAt: string;
  after: string;
  cases: RebuildCase[];
};
export type BaseForm = { inputs: Record<string, unknown>; caseId: string; theme: PartTheme };
export type RebuildState =
  | { kind: 'none'; dir: string }
  | { kind: 'draft'; dir: string; map: string }
  | { kind: 'published'; dir: string; file: string; revision: number };
type MapEntry = { inputs?: unknown; interaction?: unknown; theme?: unknown };

type VerdictFile = { revision: number; verdicts: Record<string, RebuildVerdictEntry> };

const MAP = 'map.json';
const REBUILD = 'rebuild.json';
const VERDICTS = 'verdicts.json';
const NOT_COMPARED: RebuildVerdictEntry = { verdict: 'unknown', reason: 'Noch nicht verglichen.' };

export const rebuildStateOf = (designRoot: string, owner: string, note: string): RebuildState => {
  const dir = rebuildDirOf(designRoot, owner, note);
  const file = join(dir, REBUILD);
  if (existsSync(file)) return { kind: 'published', dir, file, revision: readJson<PublishedRebuild>(file).revision };

  return existsSync(join(dir, 'after', DIRECTION_ENTRY))
    ? { kind: 'draft', dir, map: join(dir, MAP) }
    : { kind: 'none', dir };
};

export const readPublishedRebuild = (designRoot: string, owner: string, note: string) => {
  const file = join(rebuildDirOf(designRoot, owner, note), REBUILD);

  return existsSync(file) ? readJson<PublishedRebuild>(file) : null;
};

const caseNoteOf = (designRoot: string, owner: string, part: string, note: string) => {
  const found = notesOf(designRoot, owner).find(({ id }) => id === note)?.note;
  const context = found && caseContextOf(found);
  if (!found || !context) throw new Error(`No cell note ${note} on ${owner}: rebuild needs a note on one case.`);
  if (found.part !== part) throw new Error(`Note ${note} is on ${found.part}, not on ${part}.`);
  if (found.sketch || found.addressed || found.resolved) throw new Error(`Note ${note} is no longer open.`);

  return { note: found, context };
};

const inventoryOf = (roots: PartRoots, owner: string, part: string, consumer: string, dir: string) => {
  const pinned = join(dir, REBUILD_INVENTORY);
  if (existsSync(pinned)) return readJson<RebuildInventory>(pinned);

  const source = partCaseSourceOf(roots, { product: owner, part, consumer });
  if (!source || source.legacy)
    throw new Error(`${owner}/${part} has no pinned case inventory: write the cell note again in Studio.`);

  return { part, consumer, themes: source.themes, cases: readPartCases(source) };
};

export const inputNamesOf = (source: string) =>
  [...source.matchAll(/\b(\w+)\s*=\s*input(?:\.required)?\s*(?:<[^>]*>)?\s*\(/gu)].map(([, name]) => name ?? '');

const valueTextOf = (value: unknown) => {
  const text = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);

  return text.length > 40 || text.includes('\n') ? '<markup>' : text;
};

const inputValuesOf = (cases: PartCase[]) => {
  const values = new Map<string, Set<string>>();
  for (const { inputs } of cases)
    for (const [key, value] of Object.entries(inputs))
      values.set(key, (values.get(key) ?? new Set()).add(valueTextOf(value)));

  return [...values].map(([key, seen]) => `${key}: ${[...seen].join(', ')}`);
};

export const beginRebuild = (sdk: string | null, designRoot: string, owner: string, part: string, note: string) => {
  const { context } = caseNoteOf(designRoot, owner, part, note);
  const roots: PartRoots = { project: context.consumer.project, sdk };
  const dir = rebuildDirOf(designRoot, owner, note);
  const inventory = inventoryOf(roots, owner, part, context.consumer.product, dir);
  if (!inventory.cases.length) throw new Error(`${owner}/${part} has no cases to rebuild.`);

  const source = partCaseSourceOf(roots, { product: owner, part, consumer: context.consumer.product });
  const before = join(dir, 'before');
  if (source && !existsSync(before)) cpSync(dirname(source.entry), before, { recursive: true });

  const pinned = join(dir, REBUILD_INVENTORY);
  if (!existsSync(pinned)) writeFileMaking(pinned, `${JSON.stringify(inventory, null, 2)}\n`);
  const after = join(dir, 'after', DIRECTION_ENTRY);
  if (!existsSync(after)) writeFileMaking(after, emptyDirectionSource(`rebuild-${note.toLowerCase()}`));
  const map = join(dir, MAP);
  if (!existsSync(map)) {
    const entries = inventory.cases.map(({ id, interaction, theme }) => [id, { inputs: {}, interaction, theme }]);
    writeFileMaking(map, `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`);
  }

  return { dir, after, map, inventory, inputValues: inputValuesOf(inventory.cases) };
};

const themeProblemOf = (theme: unknown, themes: PartThemeChoices) => {
  if (!theme || typeof theme !== 'object') return 'theme needs { surface, color }';
  const { surface, color } = theme as Partial<PartTheme>;
  if (surface !== null && !themes.surface.includes(String(surface))) return `surface ${String(surface)} is no theme`;
  if (color !== null && !themes.color.includes(String(color))) return `color ${String(color)} is no theme`;

  return null;
};

export const rebuildProblemsOf = (
  inventory: RebuildInventory,
  afterSource: string,
  map: Record<string, MapEntry>,
): string[] => {
  const inputs = new Set(inputNamesOf(afterSource));
  const known = new Set(inventory.cases.map(({ id }) => id));
  const problems = inputs.size ? [] : ['the after board declares no input()'];
  for (const id of Object.keys(map)) if (!known.has(id)) problems.push(`${id} is no old case`);

  for (const { id } of inventory.cases) {
    const entry = map[id];
    const mapped = entry?.inputs;
    if (!mapped || typeof mapped !== 'object' || !Object.keys(mapped).length) {
      problems.push(`${id} is not mapped to the new inputs`);
      continue;
    }
    for (const key of Object.keys(mapped))
      if (!inputs.has(key)) problems.push(`${id}: ${key} is no input of the after board`);
    if (entry.interaction !== undefined && typeof entry.interaction !== 'string')
      problems.push(`${id}: interaction needs a string`);
    const theme = entry.theme === undefined ? null : themeProblemOf(entry.theme, inventory.themes);
    if (theme) problems.push(`${id}: ${theme}`);
  }

  return problems;
};

const nextRevisionOf = (dir: string) => {
  const revisions = join(dir, 'revisions');

  return Math.max(0, ...(existsSync(revisions) ? readdirSync(revisions) : []).map(Number).filter(Number.isInteger)) + 1;
};

export const publishRebuild = (
  designRoot: string,
  owner: string,
  part: string,
  note: string,
  mapFile: string,
  now = new Date(),
) => {
  const { context } = caseNoteOf(designRoot, owner, part, note);
  const dir = rebuildDirOf(designRoot, owner, note);
  const pinned = join(dir, REBUILD_INVENTORY);
  const after = join(dir, 'after', DIRECTION_ENTRY);
  if (!existsSync(pinned) || !existsSync(after))
    throw new Error(`No rebuild draft for ${note}: run rebuild without --publish first.`);
  if (!existsSync(mapFile)) throw new Error(`No map file ${mapFile}.`);

  const inventory = readJson<RebuildInventory>(pinned);
  const afterSource = readFileSync(after, 'utf8');
  const map = readJson<Record<string, MapEntry>>(mapFile);
  const problems = rebuildProblemsOf(inventory, afterSource, map);
  if (problems.length) return { ok: false as const, problems };

  const revision = nextRevisionOf(dir);
  const revisionDir = join(dir, 'revisions', String(revision));
  cpSync(join(dir, 'after'), join(revisionDir, 'after'), { recursive: true });
  const cases = inventory.cases.map(({ id, inputs, interaction, theme }): RebuildCase => {
    const entry = map[id] ?? {};

    return {
      id,
      before: { inputs, interaction, theme },
      after: {
        inputs: entry.inputs as Record<string, unknown>,
        interaction: typeof entry.interaction === 'string' ? entry.interaction : interaction,
        theme: entry.theme === undefined ? theme : (entry.theme as PartTheme),
      },
    };
  });
  const rebuild: PublishedRebuild = {
    owner,
    part,
    note,
    consumer: context.consumer,
    revision,
    publishedAt: now.toISOString(),
    after: join('revisions', String(revision), 'after', DIRECTION_ENTRY),
    cases,
  };
  writeFileMaking(join(revisionDir, REBUILD), `${JSON.stringify(rebuild, null, 2)}\n`);
  writeFileMaking(join(dir, REBUILD), `${JSON.stringify(rebuild, null, 2)}\n`);

  return { ok: true as const, file: join(dir, REBUILD), rebuild };
};

const verdictsFileOf = (dir: string, revision: number) => join(dir, 'revisions', String(revision), VERDICTS);

/** Saves the verdicts of one published revision; returns false when a newer revision replaced it meanwhile. */
export const writeRebuildVerdicts = (
  designRoot: string,
  owner: string,
  note: string,
  revision: number,
  verdicts: Record<string, RebuildVerdictEntry>,
) => {
  if (readPublishedRebuild(designRoot, owner, note)?.revision !== revision) return false;

  const file: VerdictFile = { revision, verdicts };
  writeFileMaking(
    verdictsFileOf(rebuildDirOf(designRoot, owner, note), revision),
    `${JSON.stringify(file, null, 2)}\n`,
  );

  return true;
};

const verdictsOf = (dir: string, revision: number) => {
  const file = verdictsFileOf(dir, revision);
  const saved = existsSync(file) ? readJson<VerdictFile>(file) : null;

  return saved?.revision === revision ? saved.verdicts : {};
};

/** The after board of the published revision of `note`, and whether any of its cases is not verdicted unchanged. */
export const rebuiltAfterOf = (designRoot: string, owner: string, note: string) => {
  const rebuild = readPublishedRebuild(designRoot, owner, note);
  if (!rebuild) return null;

  const dir = rebuildDirOf(designRoot, owner, note);
  const verdicts = verdictsOf(dir, rebuild.revision);

  return {
    revision: rebuild.revision,
    entry: join(dir, rebuild.after),
    changes: rebuild.cases.some(({ id }) => (verdicts[id] ?? NOT_COMPARED).verdict !== 'unchanged'),
  };
};

/**
 * The newest published rebuild of `part` among the open `notes` for this consumer, one pair per old case, plus a row
 * for each current case the rebuild does not map.
 */
export const rebuildViewOf = (
  designRoot: string,
  owner: string,
  part: string,
  notes: string[],
  consumer: { project: string; product: string },
  cases: PartCase[],
): RebuildView | null => {
  const rebuild = notes
    .map((note) => readPublishedRebuild(designRoot, owner, note))
    .filter(
      (found): found is PublishedRebuild =>
        found?.part === part &&
        isSameProject(found.consumer.project, consumer.project) &&
        found.consumer.product === consumer.product,
    )
    .sort((first, second) => second.publishedAt.localeCompare(first.publishedAt))[0];
  if (!rebuild) return null;

  const dir = rebuildDirOf(designRoot, owner, rebuild.note);
  const after = join(dir, rebuild.after);
  const inputs = new Set(existsSync(after) ? inputNamesOf(readFileSync(after, 'utf8')) : []);
  const verdicts = verdictsOf(dir, rebuild.revision);
  const mapped = new Set(rebuild.cases.map(({ id }) => id));
  const pairs = rebuild.cases.map(({ id, before, after: target }): RebuildPair => {
    const problems = Object.keys(target.inputs)
      .filter((key) => !inputs.has(key))
      .map((key) => `Die Eingabe ${key} gibt es im neuen Board nicht.`);
    const verdict = verdicts[id] ?? NOT_COMPARED;

    return { id, before, after: target, problems, ...(problems.length ? { ...verdict, verdict: 'unknown' } : verdict) };
  });
  const unmapped = cases
    .filter(({ id }) => !mapped.has(id))
    .map(({ id, inputs: values, interaction, theme }): RebuildPair => ({
      id,
      before: { inputs: values, interaction, theme },
      after: null,
      problems: ['Der Neuaufbau ordnet diesen Fall nicht zu.'],
      verdict: 'unknown',
      reason: null,
    }));

  return { note: rebuild.note, revision: rebuild.revision, after, pairs: [...pairs, ...unmapped] };
};

const ROUND_DIRECTIONS = ['a', 'b', 'c'];

const formKeyOf = (inputs: Record<string, unknown>, theme: PartTheme) =>
  JSON.stringify([
    Object.keys(inputs)
      .sort()
      .map((key) => [key, inputs[key]]),
    theme.surface,
    theme.color,
  ]);

/** The base forms round 1 draws: each distinct pair of after-board inputs and theme the rebuild maps an old case to. */
export const baseFormsOf = (cases: RebuildCase[]): BaseForm[] => {
  const forms = new Map<string, BaseForm>();
  for (const { id, after } of cases) {
    const theme = { surface: after.theme.surface, color: after.theme.color };
    const key = formKeyOf(after.inputs, theme);
    if (!forms.has(key)) forms.set(key, { inputs: after.inputs, caseId: id, theme });
  }

  return [...forms.values()];
};

/**
 * Round 1 on a published rebuild, drawn in the consumer's Studio; a theme field the rebuild maps for the noted case wins
 * over the note's.
 */
export const rebuildRoundSketchOf = (
  rebuild: PublishedRebuild,
  noted: { id: string; theme: PartTheme },
  now: Date,
  changeSketch: string | null = null,
): SketchJson => {
  const after = rebuild.cases.find(({ id }) => id === noted.id)?.after;
  if (!after) throw new Error(`The rebuild of ${rebuild.part} maps no case ${noted.id}: publish a map with it.`);

  const theme = {
    surface: after.theme.surface ?? noted.theme.surface,
    color: after.theme.color ?? noted.theme.color,
  };
  const touches = [
    `interaction:${after.interaction}`,
    ...(theme.surface ? [`surface:${theme.surface}`] : []),
    ...(theme.color ? [`color:${theme.color}`] : []),
  ];

  return {
    target: rebuild.part,
    status: 'in progress',
    createdAt: now.toISOString(),
    rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
    variantInfo: Object.fromEntries(ROUND_DIRECTIONS.map((key) => [key, { round: 'r1', note: '' }])),
    mode: 'three-directions',
    sdkFor: { ...rebuild.consumer, part: rebuild.part, ...(changeSketch ? { sketch: changeSketch } : {}) },
    change: { part: rebuild.part, notes: [rebuild.note] },
    scope: {
      note: rebuild.note,
      caseId: noted.id,
      theme,
      forms: baseFormsOf(
        rebuild.cases.map((rebuilt) =>
          rebuilt.id === noted.id ? { ...rebuilt, after: { ...after, theme } } : rebuilt,
        ),
      ),
      touches,
      consumer: rebuild.consumer,
    },
  };
};

export const drawsTag = (dir: string, tag: string) => {
  const used = new RegExp(`[<\\s]${tag}(?=[\\s=>/])`, 'u');

  return (
    existsSync(dir) &&
    readdirSync(dir).some((file) => /\.(?:ts|html)$/u.test(file) && used.test(readFileSync(join(dir, file), 'utf8')))
  );
};

/** The consumer's open change sketch whose part draws the SDK part, the change round 1 holds until its merge. */
const consumerChangeOf = (consumer: PublishedRebuild['consumer'], part: string) => {
  const designRoot = designRootOf(consumer.project);
  const tag = `et-${part.split('/')[1]}`;

  return (
    subdirectories(join(designRoot, consumer.product, 'sketches'))
      .sort()
      .map((sketch) => ({ sketch, file: join(sketchDirOf(designRoot, consumer.product, sketch), 'sketch.json') }))
      .filter(({ file }) => existsSync(file))
      .map((found) => ({ ...found, json: readJson<SketchJson>(found.file) }))
      .find(
        ({ json }) =>
          !!json.change &&
          !json.waitsFor &&
          json.status !== 'ready' &&
          drawsTag(join(designRoot, consumer.product, json.change.part), tag),
      ) ?? null
  );
};

/**
 * Starts round 1 on the published rebuild of the open cell note `note`, addresses the note, and holds the consumer's
 * open change that draws the part until the round is merged.
 */
export const startRebuildRound = (designRoot: string, owner: string, part: string, note: string, now = new Date()) => {
  const { note: found, context } = caseNoteOf(designRoot, owner, part, note);
  const rebuild = readPublishedRebuild(designRoot, owner, note);
  if (!rebuild) throw new Error(`No published rebuild for ${note}: publish its map with rebuild --publish first.`);

  const sketch = part.replace('/', '-');
  const sketchDir = sketchDirOf(designRoot, owner, sketch);
  if (existsSync(sketchDir)) throw new Error(`Sketch ${owner}/${sketch} already exists: finish it first.`);

  const change = consumerChangeOf(rebuild.consumer, part);
  const json = rebuildRoundSketchOf(rebuild, context, now, change?.sketch ?? null);
  const afterDir = dirname(join(rebuildDirOf(designRoot, owner, note), rebuild.after));
  for (const key of ROUND_DIRECTIONS) {
    cpSync(afterDir, join(sketchDir, key), { recursive: true });
    const entry = join(sketchDir, key, DIRECTION_ENTRY);
    const look = ownLookOf(entry);
    if (look) writeFileMaking(entry, subSketchDirectionSource(look, owner, sketch, key));
  }
  writeFileMaking(join(sketchDir, 'sketch.json'), `${JSON.stringify(json, null, 2)}\n`);
  if (change)
    writeFileMaking(
      change.file,
      `${JSON.stringify({ ...change.json, waitsFor: { product: owner, sketch } }, null, 2)}\n`,
    );
  const addressed = { by: 'agent', reason: 'rebuild-round', addressedAt: now.toISOString() };
  writeFileMaking(
    join(notesDirOf(designRoot, owner), `${note}.json`),
    `${JSON.stringify({ ...found, addressed }, null, 2)}\n`,
  );

  return { sketch, sketchDir, json, revision: rebuild.revision, text: found.text };
};
