import { serialized } from './queue.mjs';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { agentStepsOf } from './agent-status.mjs';
import { answerComments } from './comments.mjs';
import { DRAWN_SET, drawnFolderOf, ICON_NAMES } from './icons.mjs';
import { LOGO_DRAWINGS, logoFileOf } from './logo.mjs';
import {
  isRoundOf,
  layoutRoundNumberOf,
  newSectionRoundDirOf,
  roundKindOf,
  sectionRoundDirOf,
  START_PAGE_ID,
} from './page.mjs';
import { jsonTextOf } from './product-write.mjs';

const STEP_REFRESH_MS = 400;

/** The state text inside a placeholder frame while its variant is being drawn. */
export const DRAWING = 'Wird gezeichnet';

const FOUNDATIONS = {
  logo: {
    roundsKey: 'logoRounds',
    optionsKey: 'logos',
    label: 'Logo',
    count: 3,
    file: /^start\/logo-round-(\d+)(?:-([a-z0-9-]+?)(?:-(?:small|inverse))?\.svg|\.json)$/u,
    isDrawn: (folder, number, { id }) => existsSync(join(folder, 'start', logoFileOf(number, id))),
    holds: (path, number, { id }) =>
      [undefined, ...LOGO_DRAWINGS].some((drawing) => path === `start/${logoFileOf(number, id, drawing)}`),
  },
  farben: {
    roundsKey: 'colorRounds',
    optionsKey: 'palettes',
    label: 'Palette',
    file: /^start\/colors-round-(\d+)\.json$/u,
  },
  schrift: {
    roundsKey: 'typographyRounds',
    optionsKey: 'pairings',
    label: 'Schriftpaar',
    file: /^start\/typography-round-(\d+)\.json$/u,
  },
  abstaende: {
    roundsKey: 'spacingRounds',
    optionsKey: 'scales',
    label: 'Abstandsskala',
    file: /^start\/spacing-round-(\d+)\.json$/u,
  },
  icons: {
    roundsKey: 'iconRounds',
    optionsKey: 'sets',
    label: 'Iconset',
    file: /^start\/icons-round-(\d+)\.json$/u,
    isDrawn: (folder, number, { id, set }) => set !== DRAWN_SET || existsSync(join(folder, drawnFolderOf(number, id))),
    holds: (path, number, { id }) => path.startsWith(`${drawnFolderOf(number, id)}/`),
  },
};

/** The `iconSvgs` key of the empty icons a placeholder set shows, so its hidden view is as tall as with drawn ones. */
const BLANK_ICONS = 'placeholder';

const blankIcons = () =>
  Object.fromEntries(ICON_NAMES.map((name) => [name, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>']));

const LAYOUT_FILE =
  /^pages\/([a-z0-9][a-z0-9-]*)\/(layouts-round-\d+)\/(?:data\/)?([a-z0-9][a-z0-9-]*)\.(?:html|css|json|component\.ts|drawings\.html)$/u;
const SECTION_FILE =
  /^(pages|components)\/([a-z0-9][a-z0-9-]*)\/([a-z0-9-]+-round-\d+)\/([a-z0-9][a-z0-9-]*)\.(?:html|css|json|component\.ts|drawings\.html)$/u;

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

/** The round a write to `path` (product-relative, `/`-separated) starts: a foundation round file, or one variant file of a page's layout or section round; null for any other file. */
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
  for (const [kind, { file }] of Object.entries(FOUNDATIONS)) {
    const match = file.exec(path);
    if (match) return { kind, pageId: null, number: Number(match[1]), variantId: match[2] ?? null };
  }

  return null;
};

const ROUND_FOLDER_FILE =
  /^((?:pages|components)\/[^/]+\/[^/]+-round-\d+)\/(?:data\/|icons\/)?([a-z0-9][a-z0-9-]*)[./]/u;

/** The variant of a page or section round the file `path` belongs to, as a path without file type; null for any other file. */
export const variantOfPath = (path) => {
  const [, dir, id] = ROUND_FOLDER_FILE.exec(path) ?? [];

  return dir && roundOfPath(`${dir}/${id}.html`) ? `${dir}/${id}` : null;
};

const PART_FILE = /^(elements|components)\/([a-z0-9][a-z0-9-]*)\/[^/]+\.(?:html|css|component\.ts)$/u;

const workPlaceOf = (path, state) => {
  const [, folder, id] = PART_FILE.exec(path) ?? [];
  if (id) return { id, component: folder === 'components' };
  const round = roundOfPath(path);
  if (!round || !['layout', 'section'].includes(round.kind)) return null;
  const { kind, number, variantId, target = null, component = false } = round;
  if (!component && (state.pageId ?? START_PAGE_ID) !== round.pageId) return null;
  const isLayout = kind === 'layout';
  const options = isLayout
    ? state.layoutRounds?.find((one) => one.number === number)?.variants
    : state.sectionRounds?.find((one) => isSameTarget(one, round))?.alternatives;
  if (options?.some((option) => option.id === variantId))
    return {
      id: target ?? variantId,
      component,
      drawn: { kind: isLayout ? null : roundKindOf(round), round: number, option: variantId },
    };

  return isLayout || round.after ? null : { id: target, component };
};

/** The places of the shown `state` that the files `paths` change: a drawn option of a round, else the section or component they belong to. */
export const workPlacesOf = (paths, state) => {
  const places = paths.map((path) => workPlaceOf(path, state)).filter(Boolean);

  return [...new Map(places.map((place) => [JSON.stringify(place), place])).values()];
};

/** The step whose first round the turn after an adopt opens: the logo without a round yet, else null. */
export const openedFoundationOf = (step, state) =>
  step === 'logo' && !(state[FOUNDATIONS[step].roundsKey] ?? []).length ? step : null;

const productPathOf = (root, path) => {
  const inside = relative(root, path);
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) return null;
  const [productId, ...rest] = inside.split(sep);

  return rest.length ? { productId, path: rest.join('/') } : null;
};

const FIRST_ROUND_COUNT = 3;

const labelsOf = (label, count) =>
  Array.from({ length: count }, (_, index) => ({ id: `plant-${index + 1}`, name: `${label} ${index + 1}` }));

const pageNameIn = ({ pageId, pages = [] }) => {
  const further = pages.find(({ id }) => id === pageId && id !== START_PAGE_ID);

  return further ? { name: further.name } : {};
};

const storedOf = (dir, id) => {
  try {
    return dir ? JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8')) : null;
  } catch {
    return null;
  }
};

/** What the stored `.json` files of a section or component round say it is; `open` while there is none. */
const sectionKindOf = (entry) => {
  const stored = entry.ids.map((id) => storedOf(entry.dir, id)).filter(Boolean);
  if (!stored.length) return 'open';

  return !entry.after && stored.some(({ direct }) => direct === true) ? 'direct' : 'round';
};

const variantPathOf = (path) => path.replace(/\.[^/]*$/u, '').replace(/(\/layouts-round-\d+)\/data\//u, '$1/');

/** The variants of the page and section rounds that stand in the product `folder`, as paths without file type; a draft Studio set aside is none. */
const standingIn = (folder) =>
  ['pages', 'components'].flatMap((dir) => {
    try {
      const paths = readdirSync(join(folder, dir), { recursive: true }).map((path) =>
        [dir, ...path.split(sep)].join('/'),
      );
      const all = new Set(paths);

      return paths
        .filter((path) => path.endsWith('.html') && roundOfPath(path))
        .map(variantPathOf)
        .filter((path) => all.has(`${path}.json`) || !all.has(`${path}.undrawn.json`));
    } catch {
      return [];
    }
  });

const roundKeyOf = ({ kind, number, pageId = null, target = null, after = false, component = false }) =>
  JSON.stringify([kind, number, pageId, target, after, component]);

const foundationRoundsIn = (folder) => {
  try {
    return readdirSync(join(folder, 'start')).map((file) => `start/${file}`);
  } catch {
    return [];
  }
};

/** What stands of the foundation round that the file `path` of the product `folder` belongs to: `isHalf` when `path` is of no drawn option, `cut` the text of the round file with only the drawn ones, null while none is missing. Null for any other file. */
export const foundationRoundOf = (folder, path) => {
  const file = path.replace(/^(start\/(?:logo|icons)-round-\d+)[-/].*$/u, '$1.json');
  const { kind, number } = roundOfPath(file) ?? {};
  if (!FOUNDATIONS[kind]) return null;
  const { optionsKey, isDrawn = () => true, holds } = FOUNDATIONS[kind];
  const data = storedOf(folder, file.replace(/\.json$/u, ''));
  const all = Array.isArray(data?.[optionsKey]) ? data[optionsKey] : [];
  const drawn = all.filter((option) => option && isDrawn(folder, number, option));

  return {
    isHalf: !drawn.length || (path !== file && !drawn.some((option) => holds(path, number, option))),
    cut: drawn.length && drawn.length < all.length ? jsonTextOf({ ...data, cutOff: true, [optionsKey]: drawn }) : null,
  };
};

/** The foundation round files of the product `folder` that name an option without a drawing, by path, each with its text without them. */
export const cutRoundsIn = (folder) =>
  foundationRoundsIn(folder)
    .filter((path) => path.endsWith('.json'))
    .map((path) => [path, foundationRoundOf(folder, path)?.cut])
    .filter(([, text]) => text);

const standingRoundsIn = (folder, standing) =>
  new Set(
    [...standing.map((path) => `${path}.html`), ...foundationRoundsIn(folder)]
      .map(roundOfPath)
      .filter(Boolean)
      .map(roundKeyOf),
  );

const isSameTarget = (round, entry) => isRoundOf(round, { ...entry, section: entry.target });

const textOf = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

const byFileOrder = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const samePage = (entry, round) =>
  entry.kind !== 'layout' || (entry.pageId ?? START_PAGE_ID) === (round.pageId ?? START_PAGE_ID);

const sameRound = (entry, round) =>
  entry.kind === round.kind &&
  entry.number === round.number &&
  samePage(entry, round) &&
  (entry.target ?? null) === (round.target ?? null) &&
  roundKindOf(entry) === roundKindOf(round);

/** The state text inside a placeholder frame while the agent plans its round, before it writes a variant. */
const PLANNING = 'Wird geplant';

/** Tracks the rounds a chat agent has started but not yet written, per product, so Studio shows each at once: a round opened at turn start shows one planning placeholder, and a write into a round file shows that round (a layout round one placeholder per variant) until its files land or the turn ends. */
export function roundStartsOf({ refresh, now = () => performance.now() }) {
  const pending = new Map();
  /** Per product the new rounds whose turn is over and which the shown copy does not hold yet. */
  const landing = new Map();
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

  const keep = (productId, kept) => {
    if (kept.length) pending.set(productId, kept);
    else pending.delete(productId);
  };

  /** Opens round `number` of `kind` for the next turn of the chat `key` on `productId`; `held` keeps it past that turn's end until `end` closes it. `turn` names the turn that draws it, so the end of a turn before it leaves the round open. */
  const open = (key, productId, { kind, number = 1, pageId = null, held = false, turn = null }) => {
    const entries = entriesOf(productId).filter(
      (entry) => !(entry.kind === kind && entry.number === number && samePage(entry, { pageId })),
    );
    pending.set(productId, [...entries, { key, kind, number, pageId, ids: [], planning: true, held, turn }]);
    void refresh(key, productId);
  };

  /** Notes which variants stand when a turn of `session` starts: a write into one of them rewrites it. */
  const turnStarted = (session) => {
    const folder = session.productId ? join(session.root, session.productId) : null;
    const standing = folder ? standingIn(folder) : [];
    session.standing = new Set(standing);
    session.standingRounds = folder ? standingRoundsIn(folder, standing) : new Set();
    session.turnStartedAt = Date.now();
  };

  const isOfRunningTurn = (entry, session) => !entry.turn || entry.turn === session?.unanswered?.[0]?.round;

  const noteWrite = (session, path) => {
    const written = productPathOf(session.root, path);
    const round = written ? roundOfPath(written.path) : null;
    if (!round) return false;
    const entries = entriesOf(written.productId);
    const entry =
      entries.find((candidate) => sameRound(candidate, round)) ??
      entries.find(
        (candidate) => candidate.kind === round.kind && candidate.planning && isOfRunningTurn(candidate, session),
      ) ??
      null;
    const ids = [...(entry?.ids ?? []), round.variantId].filter(
      (id, index, all) => id !== null && all.indexOf(id) === index,
    );
    const standing = written.productId === session.productId ? [...(session.standing ?? [])] : [];
    const variantPath = variantPathOf(written.path);
    const isDrawn = !path.endsWith('.json');
    const answersPins =
      written.productId === session.productId &&
      !session.openTurns?.quiet &&
      !!session.standingRounds?.has(roundKeyOf(round));
    const next = {
      ...(entry ?? { key: session.key, held: false }),
      dir: join(session.root, written.productId, dirname(variantPath)),
      drawn: !!entry?.drawn || isDrawn,
      rewritten: [...(entry?.rewritten ?? []), ...(standing.includes(variantPath) ? [round.variantId] : [])],
      kind: round.kind,
      number: round.number,
      pageId: round.pageId,
      target: round.target ?? null,
      after: !!round.after,
      component: !!round.component,
      planning: false,
      isNew: !!entry?.isNew || !session.standingRounds?.has(roundKeyOf(round)),
      answersPins: !!entry?.answersPins || answersPins,
      ids,
    };
    pending.set(written.productId, [...entries.filter((candidate) => candidate !== entry), next]);
    void refresh(session.key, written.productId);

    return true;
  };

  /** Shows the new rounds a command of `session` wrote: its event names no file. */
  const noteCommandWrites = (session) => {
    if (!session.productId || !session.standingRounds) return;
    const entries = entriesOf(session.productId);
    const folder = join(session.root, session.productId);
    for (const path of standingIn(folder)) {
      const round = roundOfPath(`${path}.html`);
      if (session.standingRounds.has(roundKeyOf(round))) continue;
      const entry = entries.find((candidate) => sameRound(candidate, round));
      if (entry && (entry.key !== session.key || (entry.drawn && entry.ids.includes(round.variantId)))) continue;
      noteWrite(session, join(folder, `${path}.html`));
    }
  };

  /** Feeds one event of a chat agent's turn: its state goes into every placeholder of its turn, and a write into a round file shows that round. */
  const event = (session, event) => {
    if (event.type === 'turn-end' || event.type === 'exit') return;
    const steps = stepsOf(session);
    const before = steps.status();
    steps.handle(event);
    if (event.type === 'tool' && event.name === 'Bash') (session.commands ??= new Set()).add(event.id);
    if (event.type === 'tool-result' && session.commands?.delete(event.id)) noteCommandWrites(session);
    if (event.type === 'tool-result' && session.roundWrites?.delete(event.id))
      void refresh(session.key, session.productId);
    const isWrite = event.type === 'tool' && ['Write', 'Edit'].includes(event.name) && event.path;
    if (isWrite && noteWrite(session, event.path)) {
      if (event.path.endsWith('.json')) (session.roundWrites ??= new Set()).add(event.id);

      return;
    }
    if (steps.status() === before) return;
    for (const [productId, entries] of pending) {
      if (entries.some(({ key }) => key === session.key)) show(session.key, productId);
    }
  };

  const isKeptBy = ({ key, held, turn }, session, ended) =>
    key !== session.key || (held && !!session.layoutBrief) || (turn && !ended.includes(turn));

  /** The rounds to pick from that the ending turn of `session` drew, per product; a direct change is none. */
  const drawnIn = (session, ended = []) =>
    new Map(
      [...pending].flatMap(([productId, entries]) => {
        const drawn = entries.filter(
          (entry) =>
            entry.drawn &&
            !isKeptBy(entry, session, ended) &&
            !entry.ids.some((id) => storedOf(entry.dir, id)?.direct === true),
        );

        return drawn.length ? [[productId, drawn]] : [];
      }),
    );

  /** The page, section and component rounds in the product of `session` that did not stand when its turn started, without those another chat draws. */
  const openedIn = ({ key, root, productId, standingRounds }) => {
    if (!productId || !standingRounds) return [];
    const folder = join(root, productId);
    const others = entriesOf(productId).filter((entry) => entry.key !== key);

    return [...standingRoundsIn(folder, standingIn(folder))].flatMap((round) => {
      const [kind, number, pageId, target, after, component] = JSON.parse(round);
      if (standingRounds.has(round) || !['layout', 'section'].includes(kind)) return [];
      if (others.some((entry) => roundKeyOf(entry) === round)) return [];

      return kind === 'layout'
        ? [{ kind: 'page', targetId: pageId, number, pageId }]
        : [{ kind: roundKindOf({ after, component }), targetId: target, number, pageId }];
    });
  };

  /** Ends the turn of a chat session: its rounds have landed by now or will not, except a held one whose brief the fan-out still takes and one that a turn not in `ended` draws. Returns a promise that resolves once Studio shows the state without them, null when no round ended. */
  const turnEnded = (session, ended = []) => {
    const shown = [];
    session.roundSteps?.stop();
    session.roundSteps = null;
    for (const [productId, entries] of pending) {
      const kept = entries.filter((entry) => isKeptBy(entry, session, ended));
      if (kept.length === entries.length) continue;
      keep(productId, kept);
      const early = entries.filter((entry) => !kept.includes(entry) && isShownEarly(entry));
      if (early.length) landing.set(productId, [...(landing.get(productId) ?? []), ...early]);
      const { turnStartedAt } = session;
      const answering = entries.filter((entry) => entry.answersPins && !kept.includes(entry));
      const answered = answering.length
        ? serialized(join(session.root, productId), () =>
            answerComments(join(session.root, productId), answering, turnStartedAt),
          )
        : null;
      shown.push(answered ? answered.then(() => refresh(session.key, productId)) : refresh(session.key, productId));
    }

    return shown.length ? Promise.all(shown) : null;
  };

  /** Closes the held round `kind` of `productId`, e.g. once the layout fan-out shows its own placeholders. */
  const end = (productId, kind) => {
    const entries = entriesOf(productId);
    const kept = entries.filter((entry) => entry.kind !== kind);
    if (kept.length === entries.length) return;
    keep(productId, kept);
  };

  /** The placeholders of a round with one file set per variant: each started variant that is not among `landed`. Before the agent names one, the first start page round shows its usual number and every other round one. */
  const missingOf = (entry, { landed, label, drawing }) => {
    if (!entry.ids.length && !landed.length) {
      return labelsOf(label, entry.held ? FIRST_ROUND_COUNT : 1).map((option) => placeholderOf({ ...option, drawing }));
    }
    const missing = entry.ids.filter((id) => !landed.some((variant) => variant.id === id));
    const nameOf = (id) => textOf(storedOf(entry.dir, id)?.name) ?? `${label} ${entry.ids.indexOf(id) + 1}`;

    return missing.map((id) => placeholderOf({ id, name: nameOf(id), drawing }));
  };

  const furtherPagesIn = (entries) =>
    entries.flatMap((entry) => {
      if (entry.kind !== 'layout' || (entry.pageId ?? START_PAGE_ID) === START_PAGE_ID) return [];
      const stored = entry.ids.map((id) => textOf(storedOf(entry.dir, id)?.page?.name)).find(Boolean);

      return [{ id: entry.pageId, name: stored ?? 'Neue Seite' }];
    });

  /** The further pages of `productId` that a round in work draws. `besides` leaves out what that chat draws. */
  const pagesOf = (productId, { besides = null } = {}) =>
    furtherPagesIn(entriesOf(productId).filter(({ key }) => key !== besides));

  const landingOf = (productId, isWorkedOn) => {
    if (!isWorkedOn) landing.delete(productId);

    return landing.get(productId) ?? [];
  };

  /** The further pages of `productId` whose round stands as frames in work: Studio lists each until its files land or the work ends. */
  const shownPagesOf = (productId, isWorkedOn = true) =>
    furtherPagesIn([...entriesOf(productId), ...landingOf(productId, isWorkedOn)].filter(isShownEarly));

  const withRewritten = ({ rewritten = [] }, variants) =>
    variants.map((variant) => (rewritten.includes(variant.id) ? { ...variant, inWork: true } : variant));

  const isShownEarly = (entry) => {
    if (!entry.isNew) return false;
    if (entry.kind === 'section') return sectionKindOf(entry) === 'round';

    return entry.kind === 'layout' && !entry.ids.some((id) => storedOf(entry.dir, id)?.direct === true);
  };

  const shownEntriesOf = (productId, isWorkedOn) => {
    const entries = entriesOf(productId);
    const ended = landingOf(productId, isWorkedOn);
    const early = entries.filter((entry) => !entry.held && isShownEarly(entry));

    return [
      ...entries.filter(({ held }) => held),
      ...early,
      ...ended.filter((entry) => !early.some((one) => sameRound(one, entry))),
    ];
  };

  const inWorkOn = (productId, pageId) =>
    [...entriesOf(productId), ...(landing.get(productId) ?? [])]
      .filter((entry) => entry.kind === 'layout' && (entry.pageId ?? START_PAGE_ID) === pageId && entry.number)
      .map(({ number }) => number);

  const inWorkIn = (productId, step) =>
    entriesOf(productId)
      .filter(({ kind }) => kind === step)
      .map(({ number }) => number);

  /** Whether page `pageId` shows the section round `entry`: every page shows one of a shared section, which stands with the start page. */
  const isOnPage = (entry, pageId, frameSectionIds = []) => {
    const ownerId = entry.pageId ?? START_PAGE_ID;

    return (
      ownerId === pageId ||
      (ownerId === START_PAGE_ID && roundKindOf(entry) === 'section' && frameSectionIds.includes(entry.target))
    );
  };

  /** The numbers of the rounds in work at the place `target`, a section of page `pageId` or a component, that stand as frames already. */
  const inWorkAt = (productId, { pageId, target, component = false, after = false, frameSectionIds }) =>
    [...entriesOf(productId), ...(landing.get(productId) ?? [])]
      .filter(
        (entry) =>
          entry.kind === 'section' &&
          isShownEarly(entry) &&
          entry.target === target &&
          roundKindOf(entry) === roundKindOf({ component, after }) &&
          (component || isOnPage(entry, pageId, frameSectionIds)),
      )
      .map(({ number }) => number);

  /** Whether the page, section or component round of the file `path` stands as frames in work that its agent still draws. */
  const isGrowing = (productId, path) => {
    const round = roundOfPath(path);

    return (
      !!round && entriesOf(productId).some((entry) => !entry.held && sameRound(entry, round) && isShownEarly(entry))
    );
  };

  const stateTextOf = (entry, steps) =>
    [entry.planning ? PLANNING : DRAWING, steps?.status() ?? null].filter(Boolean).join('\n');

  /** `state` with every pending round of its product that has not landed yet shown as placeholders. */
  const marked = (productId, state, sessionOf = () => null, { isHeldOnly = false, isWorkedOn = true } = {}) => {
    let shown = state;
    const direct = [];
    for (const entry of isHeldOnly ? shownEntriesOf(productId, isWorkedOn) : entriesOf(productId)) {
      const isEarly = isHeldOnly && !entry.held;
      const session = sessionOf(entry.key);
      const steps = isOfRunningTurn(entry, session) ? (session?.roundSteps ?? null) : null;
      const drawing = stateTextOf(entry, steps);
      if (entry.kind === 'layout') {
        if ((state.pageId ?? START_PAGE_ID) !== (entry.pageId ?? START_PAGE_ID)) continue;
        const rounds = shown.layoutRounds ?? [];
        const landed = rounds.find(({ number }) => number === entry.number) ?? null;
        if (state.page && !isEarly && !(landed && entry.rewritten?.length)) continue;
        const variants = isEarly
          ? (landed?.variants ?? []).map((variant) => ({ ...variant, recommended: false, inWork: true }))
          : withRewritten(entry, landed?.variants ?? []);
        const started = missingOf(entry, { landed: variants, label: 'Variante', drawing });
        if (landed && !started.length && !isEarly && !entry.rewritten?.length) continue;
        const round = {
          ...(landed ?? { number: entry.number, files: 0, note: '', replies: [], ...pageNameIn(state) }),
          variants: [...variants, ...started].sort(byFileOrder),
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
          : isOnPage(entry, state.pageId ?? START_PAGE_ID, state.frameSectionIds);
        if (!isShown) continue;
        const kind = sectionKindOf(entry);
        if (kind === 'direct') {
          direct.push(entry);
          continue;
        }
        const rounds = shown.sectionRounds ?? [];
        const landed = rounds.find((candidate) => isSameTarget(candidate, entry)) ?? null;
        const readable = (landed?.alternatives ?? []).filter(
          ({ id, unreadable }) => !unreadable || !entry.ids.includes(id),
        );
        const alternatives = isEarly
          ? readable.map((alternative) => ({ ...alternative, recommended: false, inWork: true }))
          : withRewritten(entry, readable);
        const missing = missingOf(entry, {
          landed: alternatives,
          label: entry.after ? 'Vorschlag' : 'Alternative',
          drawing,
        });
        const isOpen = kind === 'open' && !alternatives.length;
        const started = isOpen ? missing.slice(0, 1).map((option) => ({ ...option, name: '' })) : missing;
        if (landed && !started.length && !isEarly && !entry.rewritten?.length) continue;
        const sectionless = (option) => ({ ...option, section: null });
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
          alternatives: [...alternatives, ...started.map(sectionless)].sort(byFileOrder),
          ...(isOpen ? { open: true } : {}),
        };
        shown = {
          ...shown,
          sectionRounds: landed
            ? rounds.map((candidate) => (candidate === landed ? round : candidate))
            : [...rounds, round].sort((a, b) => a.section.localeCompare(b.section) || a.number - b.number),
        };
        continue;
      }
      const { roundsKey, optionsKey, label, count = 1 } = FOUNDATIONS[entry.kind];
      const rounds = shown[roundsKey] ?? [];
      const landed = rounds.find(({ number }) => number === entry.number);
      if (landed) {
        if (entry.kind !== 'logo') continue;
        const logos = landed.logos.map((logo) =>
          state.logoSvgs?.[`${entry.number}:${logo.id}`] ? logo : { ...logo, inWork: true, drawing },
        );
        const logoRounds = rounds.map((round) => (round === landed ? { ...round, logos } : round));
        shown = { ...shown, logoRounds };
        continue;
      }
      const round = {
        number: entry.number,
        note: '',
        replies: [],
        [optionsKey]: labelsOf(label, Math.max(count, entry.ids.length)).map((option) => ({
          ...placeholderOf({ ...option, drawing }),
          colors: null,
          ...(entry.kind === 'icons' ? { svgKey: BLANK_ICONS } : {}),
        })),
      };
      shown = {
        ...shown,
        step: shown.step ?? 'logo',
        [roundsKey]: [...rounds, round].sort((a, b) => a.number - b.number),
      };
      if (entry.kind === 'icons') shown = { ...shown, iconSvgs: { ...shown.iconSvgs, [BLANK_ICONS]: blankIcons() } };
    }

    return withoutDirectOf(shown, direct);
  };

  /** A direct change is no round for the person: `state` without its rounds. */
  const withoutDirectOf = (state, entries) => {
    const rounds = state.sectionRounds ?? [];
    const isDirect = (round) => round.direct || entries.some((entry) => isSameTarget(round, entry));
    const kept = rounds.filter((round) => !isDirect(round));

    return kept.length === rounds.length ? state : { ...state, sectionRounds: kept };
  };

  const clear = () => {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    pending.clear();
    landing.clear();
  };

  return {
    open,
    turnStarted,
    event,
    drawnIn,
    openedIn,
    turnEnded,
    end,
    marked,
    pagesOf,
    shownPagesOf,
    inWorkOn,
    inWorkIn,
    inWorkAt,
    isGrowing,
    clear,
  };
}
