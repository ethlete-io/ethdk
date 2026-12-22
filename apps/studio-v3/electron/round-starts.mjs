import { isAbsolute, relative, sep } from 'node:path';
import { agentStepsOf } from './agent-status.mjs';
import {
  isRoundOf,
  layoutRoundNumberOf,
  newSectionRoundDirOf,
  roundKindOf,
  sectionRoundDirOf,
  START_PAGE_ID,
} from './page.mjs';
import { partRoundNumberOf } from './parts.mjs';

const STEP_REFRESH_MS = 400;

/** The state text inside a placeholder frame while its variant is being drawn. */
export const DRAWING = 'Wird gezeichnet';

const FOUNDATIONS = {
  richtung: {
    roundsKey: 'rounds',
    optionsKey: 'directions',
    plural: 'Richtungen',
    file: /^start\/round-(\d+)\.json$/u,
  },
  logo: { roundsKey: 'logoRounds', optionsKey: 'logos', plural: 'Logos', file: /^start\/logo-round-(\d+)[-.]/u },
  farben: {
    roundsKey: 'colorRounds',
    optionsKey: 'palettes',
    plural: 'Paletten',
    file: /^start\/colors-round-(\d+)\.json$/u,
  },
  schrift: {
    roundsKey: 'typographyRounds',
    optionsKey: 'pairings',
    plural: 'Schriftpaare',
    file: /^start\/typography-round-(\d+)\.json$/u,
  },
  abstaende: {
    roundsKey: 'spacingRounds',
    optionsKey: 'scales',
    plural: 'Abstandsskalen',
    file: /^start\/spacing-round-(\d+)\.json$/u,
  },
  icons: { roundsKey: 'iconRounds', optionsKey: 'sets', plural: 'Iconsets', file: /^start\/icons-round-(\d+)\.json$/u },
};

const LAYOUT_FILE = /^pages\/([a-z0-9][a-z0-9-]*)\/(layouts-round-\d+)\/([a-z0-9][a-z0-9-]*)\.(?:html|css|json)$/u;
const SECTION_FILE =
  /^(pages|components)\/([a-z0-9][a-z0-9-]*)\/([a-z0-9-]+-round-\d+)\/([a-z0-9][a-z0-9-]*)\.(?:html|css|json|component\.ts)$/u;
const PART_FILE = /^parts\/([^/]+)\/(round-\d+\.json)$/u;

/** A variant still being drawn, shown as a calm frame with its name and `drawing` state in place of its page. */
export const placeholderOf = ({ id, name, why = '', drawing }) => ({
  id,
  name,
  why,
  recommended: false,
  layout: null,
  page: null,
  inWork: true,
  drawing,
});

/** The round a write to `path` (product-relative, `/`-separated) starts: a foundation round file, one variant file of a page's layout or section round, or a part's round file; null for any other file. */
export const roundOfPath = (path) => {
  const layout = LAYOUT_FILE.exec(path);
  if (layout) {
    const number = layoutRoundNumberOf(layout[2]);

    return number === null ? null : { kind: 'layout', pageId: layout[1], number, variantId: layout[3] };
  }
  const section = SECTION_FILE.exec(path);
  if (section) {
    const [, folder, owner, dir, variantId] = section;
    const component = folder === 'components';
    const after = component ? null : newSectionRoundDirOf(dir);
    const of = after ?? sectionRoundDirOf(dir);

    return of && (!component || of.section === owner)
      ? {
          kind: 'section',
          pageId: component ? null : owner,
          number: of.number,
          variantId,
          target: of.section,
          after: Boolean(after),
          ...(component ? { component } : {}),
        }
      : null;
  }
  const part = PART_FILE.exec(path);
  if (part) {
    const number = partRoundNumberOf(part[2]);

    return number === null ? null : { kind: 'part', pageId: null, number, variantId: null, target: part[1] };
  }
  for (const [kind, { file }] of Object.entries(FOUNDATIONS)) {
    const match = file.exec(path);
    if (match) return { kind, pageId: null, number: Number(match[1]), variantId: null };
  }

  return null;
};

/** The step whose first round the turn after an adopt opens: a foundation step without a round yet, else null. */
export const openedFoundationOf = (step, state) =>
  step in FOUNDATIONS && !(state[FOUNDATIONS[step].roundsKey] ?? []).length ? step : null;

const productPathOf = (root, path) => {
  const inside = relative(root, path);
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) return null;
  const [productId, ...rest] = inside.split(sep);

  return rest.length ? { productId, path: rest.join('/') } : null;
};

const byFileOrder = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const sameRound = (entry, round) =>
  entry.kind === round.kind &&
  entry.number === round.number &&
  (entry.target ?? null) === (round.target ?? null) &&
  roundKindOf(entry) === roundKindOf(round);

/** The state text inside a placeholder frame while the agent plans its round, before it writes a variant. */
const PLANNING = 'Wird geplant';

/** Tracks the rounds a chat agent has started but not yet written, per product, so Studio shows each at once: a round opened at turn start shows one planning placeholder, and a write into a round file shows that round (a layout round one placeholder per variant) until its files land or the turn ends. */
export function roundStartsOf({ refresh, now = () => performance.now() }) {
  const pending = new Map();
  const timers = new Map();

  const entriesOf = (productId) => pending.get(productId) ?? [];

  const show = (key, productId) => {
    const at = `${key}|${productId}`;
    if (timers.has(at)) return;
    timers.set(
      at,
      setTimeout(() => {
        timers.delete(at);
        void refresh(key, productId);
      }, STEP_REFRESH_MS),
    );
  };

  const stepsOf = (session) => (session.roundSteps ??= agentStepsOf({ folder: session.cwd, now }));

  /** Opens round `number` of `kind` for the next turn of the chat `key` on `productId`; `held` keeps it past that turn's end until `end` closes it. */
  const open = (key, productId, { kind, number = 1, pageId = null, held = false }) => {
    const entries = entriesOf(productId).filter((entry) => !(entry.kind === kind && entry.number === number));
    pending.set(productId, [...entries, { key, kind, number, pageId, ids: [], planning: true, held, steps: null }]);
    void refresh(key, productId);
  };

  /** Feeds one event of a chat agent's turn: its state goes into every placeholder of its turn, and a write into a round file shows that round. */
  const event = (session, event) => {
    if (event.type === 'turn-end' || event.type === 'exit') return;
    const steps = stepsOf(session);
    const before = steps.status();
    steps.handle(event);
    const written =
      event.type === 'tool' && ['Write', 'Edit'].includes(event.name) && event.path
        ? productPathOf(session.root, event.path)
        : null;
    const round = written ? roundOfPath(written.path) : null;
    if (round) {
      const entries = entriesOf(written.productId);
      const entry =
        entries.find((candidate) => sameRound(candidate, round)) ??
        entries.find(({ kind, planning }) => kind === round.kind && planning) ??
        null;
      const next = {
        ...(entry ?? { key: session.key, held: false }),
        kind: round.kind,
        number: round.number,
        pageId: round.pageId,
        target: round.target ?? null,
        after: !!round.after,
        planning: false,
        ids: [...(entry?.ids ?? []), round.variantId].filter(
          (id, index, ids) => id !== null && ids.indexOf(id) === index,
        ),
      };
      pending.set(written.productId, [...entries.filter((candidate) => candidate !== entry), next]);
      void refresh(session.key, written.productId);
      return;
    }
    if (steps.status() === before) return;
    for (const [productId, entries] of pending) {
      if (entries.some(({ key }) => key === session.key)) show(session.key, productId);
    }
  };

  /** Ends the turn of a chat session: its rounds have landed by now or will not, except a held one whose brief the fan-out still takes. */
  const turnEnded = (session) => {
    session.roundSteps?.stop();
    session.roundSteps = null;
    for (const [productId, entries] of pending) {
      const kept = entries.filter(({ key, held }) => key !== session.key || (held && !!session.layoutBrief));
      if (kept.length === entries.length) continue;
      if (kept.length) pending.set(productId, kept);
      else pending.delete(productId);
      void refresh(session.key, productId);
    }
  };

  /** Closes the held round `kind` of `productId`, e.g. once the layout fan-out shows its own placeholders. */
  const end = (productId, kind) => {
    const entries = entriesOf(productId);
    const kept = entries.filter((entry) => entry.kind !== kind);
    if (kept.length === entries.length) return;
    if (kept.length) pending.set(productId, kept);
    else pending.delete(productId);
  };

  const stateTextOf = (entry, steps) =>
    [entry.planning ? PLANNING : DRAWING, steps?.status() ?? null].filter(Boolean).join('\n');

  /** `state` with every pending round of its product that has not landed yet shown as placeholders. */
  const marked = (productId, state, sessionOf = () => null) => {
    let shown = state;
    for (const entry of entriesOf(productId)) {
      const steps = sessionOf(entry.key)?.roundSteps ?? null;
      const drawing = stateTextOf(entry, steps);
      if (entry.kind === 'layout') {
        if (state.page || (state.pageId ?? START_PAGE_ID) !== (entry.pageId ?? START_PAGE_ID)) continue;
        const rounds = shown.layoutRounds ?? [];
        const landed = rounds.find(({ number }) => number === entry.number) ?? null;
        const variants = landed?.variants ?? [];
        const missing = entry.ids.filter((id) => !variants.some((variant) => variant.id === id));
        if (landed && !missing.length) continue;
        const placeholders = entry.ids.length
          ? missing.map((id) => placeholderOf({ id, name: id, drawing }))
          : [placeholderOf({ id: 'plant', name: 'Aufbauten', drawing })];
        const round = {
          ...(landed ?? { number: entry.number, files: 0, note: '', replies: [] }),
          variants: [...variants, ...placeholders].sort(byFileOrder),
        };
        shown = {
          ...shown,
          layoutRounds: landed
            ? rounds.map((candidate) => (candidate === landed ? round : candidate))
            : [...rounds, round].sort((a, b) => a.number - b.number),
        };
        continue;
      }
      if (entry.kind === 'section') {
        const isShown = entry.component
          ? state.page?.components?.some(({ id }) => id === entry.target)
          : (state.pageId ?? START_PAGE_ID) === (entry.pageId ?? START_PAGE_ID);
        if (!isShown) continue;
        const rounds = shown.sectionRounds ?? [];
        const landed = rounds.find((candidate) => isRoundOf(candidate, { ...entry, section: entry.target })) ?? null;
        const alternatives = (landed?.alternatives ?? []).filter(
          ({ id, unreadable }) => !unreadable || !entry.ids.includes(id),
        );
        const missing = entry.ids.filter((id) => !alternatives.some((alternative) => alternative.id === id));
        if (landed && !missing.length) continue;
        const placeholders = missing.map((id) => ({ ...placeholderOf({ id, name: id, drawing }), section: null }));
        const round = {
          ...(landed ?? {
            section: entry.target,
            replace: false,
            ...(entry.after ? { after: true } : {}),
            ...(entry.component ? { component: true } : {}),
            number: entry.number,
            files: 0,
            note: '',
            replies: [],
          }),
          alternatives: [...alternatives, ...placeholders].sort(byFileOrder),
        };
        shown = {
          ...shown,
          sectionRounds: landed
            ? rounds.map((candidate) => (candidate === landed ? round : candidate))
            : [...rounds, round].sort((a, b) => a.section.localeCompare(b.section) || a.number - b.number),
        };
        continue;
      }
      if (entry.kind === 'part') {
        const rounds = shown.partRounds ?? [];
        const record = (state.parts ?? []).find(({ id }) => id === entry.target);
        if (!record || rounds.some(({ partId, number }) => partId === entry.target && number === entry.number)) {
          continue;
        }
        const round = {
          partId: entry.target,
          kind: record.kind,
          number: entry.number,
          note: '',
          replies: [],
          alternatives: [{ ...placeholderOf({ id: 'plant', name: 'Alternativen', drawing }), appearance: {} }],
        };
        shown = { ...shown, partRounds: [...rounds, round] };
        continue;
      }
      const { roundsKey, optionsKey, plural } = FOUNDATIONS[entry.kind];
      const rounds = shown[roundsKey] ?? [];
      if (rounds.some(({ number }) => number === entry.number)) continue;
      const round = {
        number: entry.number,
        note: '',
        replies: [],
        [optionsKey]: [placeholderOf({ id: 'plant', name: plural, drawing })],
      };
      shown = { ...shown, [roundsKey]: [...rounds, round].sort((a, b) => a.number - b.number) };
    }

    return shown;
  };

  const clear = () => {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    pending.clear();
  };

  return { open, event, turnEnded, end, marked, clear };
}
