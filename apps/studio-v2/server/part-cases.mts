import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { SDK_BASE, baseOf } from './sdk-base.mts';
import type { PartCase, PartCaseNoteBody, PartTheme, PartThemeChoices } from '../src/app/part-cases.types.ts';
import { productThemeEntriesOf, productThemeImportsOf, themeExportsOf } from './product-theme.mts';
import { mergedThemesOf } from '../src/app/theme-exports.mts';
import {
  designRootOf,
  type NoteFile,
  notesDirOf,
  notesOf,
  openPartNotesOf,
  readJson,
  SDK_MERGED_DIR,
  SDK_PRODUCT,
  writeFileMaking,
} from './sketch-actions.mts';
import { DIRECTION_ENTRY, type PartSummary } from './sketch-store.mts';

export type PartRoots = { project: string; sdk: string | null };
export type PartAddress = Pick<PartCaseNoteBody, 'product' | 'part' | 'consumer'>;
type ProductConfig = { base?: string; themes?: Partial<PartThemeChoices> };
type MergedIndex = Record<string, string | { variant?: string; round?: string; changedAt?: string }>;
type CaseContext = { id: string; theme: PartTheme; consumer: { project: string; product: string } };
type CaseNoteFile = NoteFile & { caseContext: CaseContext };
export type RebuildInventory = { part: string; consumer: string; themes: PartThemeChoices; cases: PartCase[] };
export type LegacyBoard = {
  states: Record<string, PartCase['inputs']>;
  grid?: { rows: Record<string, Record<string, string>>; columns: string[] };
};

export const REBUILD_INVENTORY = 'inventory.json';
export const rebuildDirOf = (designRoot: string, owner: string, note: string) =>
  join(designRoot, owner, 'rebuilds', note);

const DEFAULT_THEME: PartTheme = { surface: null, color: null };
const identifier = (value: string) => /^[\w.-]+$/u.test(value) && value !== '.' && value !== '..';
const partName = (value: string) => value.split('/').length === 2 && value.split('/').every(identifier);
const jsonIfPresent = <T,>(file: string): T | undefined => (existsSync(file) ? readJson<T>(file) : undefined);
const productsOf = (project: string) =>
  jsonIfPresent<{ products?: Record<string, ProductConfig> }>(join(designRootOf(project), 'config.json'))?.products ??
  {};
const mergedOf = (dir: string, index = 'merged') => jsonIfPresent<MergedIndex>(join(dir, `${index}.json`)) ?? {};

const isTheme = (value: unknown): value is PartTheme =>
  !!value &&
  typeof value === 'object' &&
  'surface' in value &&
  (value.surface === null || typeof value.surface === 'string') &&
  'color' in value &&
  (value.color === null || typeof value.color === 'string');

const themeAllowed = (theme: PartTheme, choices: PartThemeChoices) =>
  (theme.surface === null || choices.surface.includes(theme.surface)) &&
  (theme.color === null || choices.color.includes(theme.color));

export const caseContextOf = (note: NoteFile): CaseContext | null => {
  const context = (note as Partial<CaseNoteFile>).caseContext;

  return context &&
    typeof context.id === 'string' &&
    isTheme(context.theme) &&
    typeof context.consumer?.project === 'string' &&
    typeof context.consumer?.product === 'string'
    ? context
    : null;
};

const partEntryOf = (dir: string, part: string) => join(dir, part, DIRECTION_ENTRY);
const legacyEntryOf = (dir: string, part: string) => join(dir, part, `${basename(part)}.ts`);
const hasLegacyBoard = (file: string) => existsSync(file) && /\bstates\s*[:,}]/u.test(readFileSync(file, 'utf8'));
const LIVE_DIR = 'live';
export const liveEntryOf = (dir: string, part: string) => {
  const file = join(dir, LIVE_DIR, `${part}.component.ts`);

  return existsSync(file) ? file : null;
};

export const partCatalogueOf = ({ project, sdk }: PartRoots) => {
  const designRoot = designRootOf(project);
  const products = productsOf(project);
  const consumers = Object.keys(products).filter((product) => baseOf(products[product]) === 'sdk');
  const parts: PartSummary[] = [];
  for (const [product, root] of [
    ...Object.keys(products).map((name) => [name, designRoot] as const),
    ...(sdk && consumers.length ? [[SDK_PRODUCT, designRootOf(sdk)] as const] : []),
  ]) {
    const dir = join(root, product);
    const external = root !== designRoot;
    const current = external ? mergedOf(dir, SDK_MERGED_DIR) : {};
    const merged = mergedOf(dir);
    const themes = external ? [] : productThemeImportsOf(designRoot, product);

    for (const part of new Set([...Object.keys(current), ...Object.keys(merged)])) {
      if (!partName(part)) continue;
      const hasCurrent = Object.hasOwn(current, part);
      const file = partEntryOf(hasCurrent ? join(dir, SDK_MERGED_DIR) : dir, part);
      const legacy = legacyEntryOf(dir, part);
      const board = existsSync(file) ? file : !hasCurrent && hasLegacyBoard(legacy) ? legacy : null;
      if (!board || (!external && board === file)) continue;
      const entry = board === legacy ? (liveEntryOf(dir, part) ?? legacy) : board;
      const indexed = hasCurrent ? current[part] : merged[part];
      const value = typeof indexed === 'string' ? null : indexed;
      parts.push({
        product,
        part,
        entry,
        themes,
        variant: value?.variant ?? null,
        ...(value?.round ? { round: value.round } : {}),
        changedAt: value?.changedAt ?? null,
        notes: [],
        scale: {},
        discarded: [],
        parent: null,
        widths: [],
      });
    }
  }
  return { consumers, parts };
};

export const partCaseSourceOf = ({ project, sdk }: PartRoots, { product, part, consumer }: PartAddress) => {
  if (!identifier(product) || !identifier(consumer) || !partName(part)) return null;
  const external = product === SDK_PRODUCT && sdk !== null;
  const products = productsOf(project);
  if (external ? products[consumer]?.base !== SDK_BASE : product !== consumer) return null;

  const designRoot = designRootOf(external ? sdk : project);
  const dir = join(designRoot, product);
  const v2 = external && Object.hasOwn(mergedOf(dir, SDK_MERGED_DIR), part);
  if (!v2 && !Object.hasOwn(mergedOf(dir), part)) return null;

  const boardDir = join(dir, ...(v2 ? [SDK_MERGED_DIR] : []), part);
  const file = join(boardDir, DIRECTION_ENTRY);
  const legacy = legacyEntryOf(dir, part);
  const entry = existsSync(file) ? file : !v2 && hasLegacyBoard(legacy) ? legacy : null;
  if (!entry) return null;

  const config = products[consumer]?.themes;
  const themes = { surface: config?.surface ?? [], color: config?.color ?? [] };
  return {
    designRoot,
    entry,
    inventory: join(boardDir, 'cases.json'),
    legacy: entry === legacy,
    live: entry === legacy ? liveEntryOf(dir, part) : null,
    themes,
    themeEntries: productThemeImportsOf(designRootOf(project), consumer),
  };
};

const namesOf = (themes: unknown[] | undefined) =>
  (themes ?? []).flatMap((theme) =>
    theme && typeof theme === 'object' && 'name' in theme && typeof theme.name === 'string' ? [theme.name] : [],
  );

const withConfigured = (registered: string[], configured: string[]) => [
  ...registered,
  ...configured.filter((name) => !registered.includes(name)),
];

/** The theme names the consumer's theme parts register, then the names its config lists that no theme part registers. */
export const registeredThemesOf = async (project: string, consumer: string, configured: PartThemeChoices) => {
  const entries = productThemeEntriesOf(designRootOf(project), consumer);
  const themes = entries.length ? mergedThemesOf(await Promise.all(entries.map(themeExportsOf))) : null;

  return themes
    ? {
        surface: withConfigured(namesOf(themes.surfaceThemes), configured.surface),
        color: withConfigured(namesOf(themes.colorThemes), configured.color),
      }
    : configured;
};

export const readPartCases = (source: { inventory: string; themes: PartThemeChoices }): PartCase[] => {
  const cases = jsonIfPresent<PartCase[]>(source.inventory) ?? [];
  const ids = new Set<string>();

  return cases.filter((cell) => {
    if (
      !cell.id ||
      ids.has(cell.id) ||
      !cell.row ||
      !cell.column ||
      !cell.inputs ||
      !cell.interaction ||
      !isTheme(cell.theme) ||
      !themeAllowed(cell.theme, source.themes)
    )
      return false;

    ids.add(cell.id);
    return true;
  });
};

export const isLegacyBoard = (board: unknown): board is LegacyBoard & { render: (...args: never[]) => unknown } => {
  if (typeof board !== 'object' || board === null) return false;
  const { states, render } = board as { states?: unknown; render?: unknown };

  return typeof states === 'object' && states !== null && typeof render === 'function';
};

export const legacyCasesOf = ({ states, grid }: LegacyBoard): PartCase[] => {
  const used = new Set<string>();
  const cases = Object.entries(grid?.rows ?? {}).flatMap(([row, cells]) =>
    (grid?.columns ?? []).flatMap((column) => {
      const id = cells[column];
      if (!id || !Object.hasOwn(states, id) || used.has(id)) return [];

      used.add(id);
      const inputs = states[id] ?? {};
      const interaction = typeof inputs['interaction'] === 'string' ? inputs['interaction'] : column;
      return [{ id, row, column, inputs, interaction, theme: DEFAULT_THEME }];
    }),
  );

  return [
    ...cases,
    ...Object.entries(states).flatMap(([id, inputs]) =>
      used.has(id) ? [] : [{ id, row: id, column: 'rest', inputs, interaction: 'rest', theme: DEFAULT_THEME }],
    ),
  ];
};

const realProjectOf = (project: string) => (existsSync(project) ? realpathSync(project) : resolve(project));

export const isSameProject = (a: string, b: string) => realProjectOf(a) === realProjectOf(b);

export const partCaseNotesOf = (designRoot: string, address: PartAddress, project: string) =>
  openPartNotesOf(designRoot, address.product, address.part).flatMap(({ id, note }) => {
    const context = caseContextOf(note);
    if (!context || !isSameProject(context.consumer.project, project) || context.consumer.product !== address.consumer)
      return [];

    return [
      {
        id: context.id,
        theme: context.theme,
        note: { id, text: note.text, round: null, direction: null, point: note.point ?? null },
      },
    ];
  });

const isPoint = (value: unknown): value is { x: number; y: number } =>
  !!value &&
  typeof value === 'object' &&
  'x' in value &&
  'y' in value &&
  Number.isFinite(value.x) &&
  Number.isFinite(value.y);

export const writeCaseNote = (
  roots: PartRoots,
  body: Partial<PartCaseNoteBody>,
  legacyCases: PartCase[] = [],
  themes?: PartThemeChoices,
) => {
  const { product, part, consumer, caseId, theme, point } = body;
  if (typeof product !== 'string' || typeof part !== 'string' || typeof consumer !== 'string')
    return { ok: false, reason: 'Ungültige Anfrage.' };

  const found = partCaseSourceOf(roots, { product, part, consumer });
  const source = found && themes ? { ...found, themes } : found;
  const cases = source?.legacy ? legacyCases : source && readPartCases(source);
  const cell = cases?.find(({ id }) => id === caseId);
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!source || !cell) return { ok: false, reason: 'Diese Zelle gibt es nicht.' };
  if (!isTheme(theme) || !themeAllowed(theme, source.themes))
    return { ok: false, reason: 'Dieses Theme gibt es nicht.' };
  if (!text || (point != null && !isPoint(point))) return { ok: false, reason: 'Ungültige Notiz.' };

  const now = new Date();
  const id = `${now.toISOString().replace(/[-:]|\.\d+(?=Z$)/gu, '')}-${randomBytes(4).toString('hex')}`;
  const note: CaseNoteFile = {
    part,
    state: cell.id,
    size: 'fitted',
    text,
    createdAt: now.toISOString(),
    ...(point ? { point } : {}),
    caseContext: { id: cell.id, theme, consumer: { project: resolve(roots.project), product: consumer } },
  };
  const inventory: RebuildInventory = { part, consumer, themes: source.themes, cases: cases ?? [] };
  // Before the note: wait hands the note out as soon as its file exists, and rebuild reads this pin.
  writeFileMaking(
    join(rebuildDirOf(source.designRoot, product, id), REBUILD_INVENTORY),
    `${JSON.stringify(inventory, null, 2)}\n`,
  );
  writeFileMaking(join(notesDirOf(source.designRoot, product), `${id}.json`), `${JSON.stringify(note, null, 2)}\n`);
  return { ok: true, id };
};

const themeTextOf = ({ surface, color }: PartTheme) => `surface ${surface ?? 'default'}, color ${color ?? 'default'}`;

export const caseTextOf = (note: NoteFile) => {
  const context = caseContextOf(note);

  return context ? ` on case ${context.id} in theme ${themeTextOf(context.theme)}` : '';
};

export const sdkCaseNotesFor = (sdkDesign: string, project: string, consumer: (product: string) => boolean) =>
  notesOf(sdkDesign, SDK_PRODUCT).flatMap(({ id, note }) => {
    const context = caseContextOf(note);
    if (note.sketch || note.addressed || note.resolved || !context) return [];
    if (!isSameProject(context.consumer.project, project) || !consumer(context.consumer.product)) return [];

    return [{ id, note, consumer: context.consumer.product }];
  });
