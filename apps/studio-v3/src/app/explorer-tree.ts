// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type {
  Chat,
  GuideStep,
  PageEntry,
  PageSection,
  ProductDataSet,
  ProductImage,
  SectionAlternative,
  SectionRound,
  StartPage,
  StartState,
} from './studio-state';
import { RESULT_STEPS } from './studio-state.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FrameSectionsRead, FreeSectionMeta } from '../canvas/free-page-frame';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasSelection } from './canvas-layout';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ComponentPlace } from './canvas-messages';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { MarkedUse } from './used-places';

type ExplorerNodeState = 'open' | 'running' | 'done';

export type ExplorerSection = {
  id: string;
  name: string;
  state: ExplorerNodeState;
  note?: string;
  /** The one device the section or element exists on, when it exists on one only. */
  only?: 'phone' | 'desktop';
};

export type ExplorerNode = {
  step: GuideStep;
  pageId?: string;
  name: string;
  state: ExplorerNodeState;
  result: string | null;
  sections: ExplorerSection[];
  /** The elements of a page split into elements, listed under „Aufbau“ instead of its sections. */
  elements: ExplorerSection[];
  /** The conditions the page is drawn in, in the order of its drawings file. */
  drawings?: { id: string; name: string }[];
};

type ExplorerGroup = { id: string; name: string; nodes: ExplorerNode[] };

type ExplorerResults = Pick<StartState, 'adopted' | 'colors' | 'typography' | 'spacing' | 'icons' | 'logo' | 'page'> &
  Partial<Pick<StartState, 'pageId' | 'pages'>>;

export const START_PAGE_ID = 'start';

const START_PAGE_NAME = 'Startseite';

const PAGE_VALUE_PREFIX = 'seite:';

const SECTION_VALUE_PREFIX = 'startseite/';

/** The tree value of a page node: `startseite` for the start page, `seite:<id>` for every further page. */
export const pageNodeValueOf = (pageId: string | null | undefined) =>
  !pageId || pageId === START_PAGE_ID ? 'startseite' : `${PAGE_VALUE_PREFIX}${pageId}`;

export const ELEMENTS_VALUE_PREFIX = 'bausteine:';

/** The tree value of the „Bausteine“ list under page `pageId`. */
export const elementsNodeValueOf = (pageId: string | null | undefined) =>
  `${ELEMENTS_VALUE_PREFIX}${pageId ?? START_PAGE_ID}`;

/** The tree value of component `id` in the „Bausteine“ list under page `pageId`. */
export const componentNodeValueOf = (pageId: string | null | undefined, id: string) =>
  `${elementsNodeValueOf(pageId)}/${id}`;

export const pickedComponentOf = <T extends { id: string }>(
  components: readonly T[] | undefined,
  { id, renames }: { id: string; renames: readonly Record<string, string>[] },
) => {
  const named = renames.reduce((current, renamed) => {
    const section = sectionOfPart(current);
    if (section === null) return renamed[`components/${current}`] ?? current;
    const next = renamed[current];

    return next ? sectionPartIdOf(next) : current;
  }, id);

  return (
    components?.find((component) => component.id === named) ?? components?.find((component) => component.id === id)
  );
};

const SECTION_PART_PREFIX = 'elements/';

/** The id a section has among the parts of its page that open alone; a component there has its plain id. */
export const sectionPartIdOf = (section: string) => `${SECTION_PART_PREFIX}${section}`;

/** The section the part `id` stands for; null for a component. */
export const sectionOfPart = (id: string | null | undefined) =>
  id?.startsWith(SECTION_PART_PREFIX) ? id.slice(SECTION_PART_PREFIX.length) : null;

/** The parts of a page that open alone: its components and its sections. */
export const pagePartsOf = (page: Pick<StartPage, 'components' | 'sectionParts'> | null | undefined) => [
  ...(page?.components ?? []),
  ...(page?.sectionParts ?? []),
];

/** The page and component a „Bausteine“ component row value names, else null. */
export const componentTargetOf = (value: string) => {
  if (!value.startsWith(ELEMENTS_VALUE_PREFIX)) return null;
  const [pageId, id] = value.slice(ELEMENTS_VALUE_PREFIX.length).split('/');

  return pageId && id ? { pageId, id } : null;
};

/** The tree value of a section under page `pageId`. */
export const sectionNodeValueOf = (pageId: string | null | undefined, id: string) =>
  !pageId || pageId === START_PAGE_ID ? `${SECTION_VALUE_PREFIX}${id}` : `${PAGE_VALUE_PREFIX}${pageId}/${id}`;

const DRAWING_VALUE_PREFIX = 'zustand:';

/** The tree value of the drawing `id` of page `pageId`. */
export const drawingNodeValueOf = (pageId: string | null | undefined, id: string) =>
  `${DRAWING_VALUE_PREFIX}${pageId ?? START_PAGE_ID}/${id}`;

/** The page and drawing a row value names, else null. */
export const drawingTargetOf = (value: string) => {
  if (!value.startsWith(DRAWING_VALUE_PREFIX)) return null;
  const [pageId, id] = value.slice(DRAWING_VALUE_PREFIX.length).split('/');

  return pageId && id ? { pageId, id } : null;
};

const drawingsOf = (page: StartPage | null | undefined): Pick<ExplorerNode, 'drawings'> =>
  page?.drawings?.length ? { drawings: page.drawings.map(({ id, name }) => ({ id, name })) } : {};

type NodeTarget = { step: GuideStep | null; pageId: string | null; section: string | null };

/** What a tree value or board jump value points at: a page (start or further), a section on it, or another step. */
export const nodeTargetOf = (value: string): NodeTarget => {
  const page = value.startsWith(PAGE_VALUE_PREFIX) ? value.slice(PAGE_VALUE_PREFIX.length).split('/') : null;
  const [pageId, rest] = page
    ? [page[0] ?? '', page.slice(1).join('/') || null]
    : value === 'startseite'
      ? [START_PAGE_ID, null]
      : value.startsWith(SECTION_VALUE_PREFIX)
        ? [START_PAGE_ID, value.slice(SECTION_VALUE_PREFIX.length)]
        : [null, null];
  if (pageId === null) return { step: value as GuideStep, pageId: null, section: null };

  return { step: 'startseite', pageId, section: rest };
};

/** The name of the page a state shows: its page's name, else „Startseite“. */
export const pageNameOf = (page: Pick<StartPage, 'name'> | null | undefined) => page?.name ?? START_PAGE_NAME;

/** An event line about a section of `page`: on a further page it starts with the page name. */
export const pageEventOf = (page: Pick<StartPage, 'name'> | null | undefined, text: string) =>
  pageNameOf(page) === START_PAGE_NAME ? text : `${pageNameOf(page)}: ${text}`;

const replyScopeOf = (page: Pick<StartPage, 'name'> | null | undefined) =>
  pageNameOf(page) === START_PAGE_NAME ? 'startseite' : `seite:${pageNameOf(page)}`;

const FOUNDATION_NODES = RESULT_STEPS.filter(({ id }) => id !== 'startseite').map(({ id, name }) => ({
  step: id,
  name,
}));
const FIRST_NODE = RESULT_STEPS[0]?.id ?? 'startseite';

const GROUPS: { id: string; name: string; nodes: { step: GuideStep; name: string }[] }[] = [
  {
    id: 'foundations',
    name: 'Foundations',
    nodes: FOUNDATION_NODES,
  },
  { id: 'pages', name: 'Seiten', nodes: [{ step: 'startseite', name: 'Startseite' }] },
];

export type BoardView = 'bilder' | 'daten' | 'grundsaetze';

type BoardGroup = { id: Exclude<BoardView, 'bilder'>; name: string; items: { id: string; name: string }[] };

export type BoardSelection = { view: BoardView; id: string | null };

const BOARD_VALUE_PREFIX = 'board:';

const BOARD_VIEWS: Record<BoardView, string> = {
  bilder: 'Bilder',
  daten: 'Daten',
  grundsaetze: 'Grundsätze',
};

/** The name of a board view: „Bilder“, „Daten“ or „Grundsätze“. */
export const boardViewNameOf = (view: BoardView) => BOARD_VIEWS[view];

/** The tree value of a board group (`board:<view>`) or of one of its items (`board:<view>/<id>`). */
export const boardValueOf = ({ view, id }: BoardSelection) =>
  id ? `${BOARD_VALUE_PREFIX}${view}/${id}` : `${BOARD_VALUE_PREFIX}${view}`;

/** The board view and item a tree value points at, or null for any other value. */
export const boardTargetOf = (value: string): BoardSelection | null => {
  if (!value.startsWith(BOARD_VALUE_PREFIX)) return null;
  const [view, ...rest] = value.slice(BOARD_VALUE_PREFIX.length).split('/');
  if (!view || !(view in BOARD_VIEWS)) return null;

  return { view: view as BoardView, id: rest.join('/') || null };
};

/** The id of principle number `index` (0-based) on the board: its 1-based number. */
export const principleIdOf = (index: number) => String(index + 1);

/** The data sets a page of the product reads; a set only an open round reads is none of them. */
export const usedDataSetsOf = <T extends Pick<ProductDataSet, 'uses'>>(dataSets: readonly T[]) =>
  dataSets.filter(({ uses }) => uses.length > 0);

/** The groups „Daten“ and „Grundsätze“ of a product: the data sets its pages read and the person's principles, each with its items; a group without an item is left out. */
export const boardGroupsOf = ({
  dataSets,
  principles = [],
}: {
  dataSets: readonly Pick<ProductDataSet, 'id' | 'name' | 'uses'>[];
  principles?: readonly string[];
}): BoardGroup[] =>
  (
    [
      { id: 'daten', name: BOARD_VIEWS.daten, items: usedDataSetsOf(dataSets).map(({ id, name }) => ({ id, name })) },
      {
        id: 'grundsaetze',
        name: BOARD_VIEWS.grundsaetze,
        items: principles.map((name, index) => ({ id: principleIdOf(index), name })),
      },
    ] satisfies BoardGroup[]
  ).filter((group) => group.items.length);

/** The name of the item a board shows, or null while it shows the whole view or the item is gone. */
export const boardItemNameOf = (
  { view, id }: BoardSelection,
  {
    images,
    ...sources
  }: Parameters<typeof boardGroupsOf>[0] & { images: readonly Pick<ProductImage, 'id' | 'label'>[] },
) => {
  const items =
    view === 'bilder'
      ? images.map((image) => ({ id: image.id, name: image.label || image.id }))
      : boardGroupsOf(sources).find((group) => group.id === view)?.items;

  return items?.find((item) => item.id === id)?.name ?? null;
};

/** The explorer node a guide step belongs to: Start and Fragen lead into the first one. */
export const nodeStepOf = (step: GuideStep): GuideStep => (step === 'start' || step === 'fragen' ? FIRST_NODE : step);

const pageResultOf = (page: StartPage | null | undefined) => (page ? 'Fertig' : null);

const resultOf = (step: GuideStep, results: ExplorerResults) =>
  ({
    farben: results.colors?.name,
    schrift: results.typography?.name,
    abstaende: results.spacing?.name,
    icons: results.icons?.name,
    logo: results.logo?.name,
    startseite: pageResultOf(results.page),
  })[step as string] ?? null;

const pageNodesOf = (current: GuideStep, results: ExplorerResults & { pages: readonly PageEntry[] }): ExplorerNode[] =>
  results.pages.map((entry) => {
    const result = pageResultOf(entry.page);
    const state: ExplorerNodeState = result ? 'done' : nodeStepOf(current) === 'startseite' ? 'running' : 'open';

    return {
      step: 'startseite',
      pageId: entry.id,
      name: entry.name,
      state,
      result,
      ...drawingsOf(entry.page),
      ...(entry.page?.split
        ? {
            sections: [],
            elements: sectionsOf({ page: entry.page }),
          }
        : {
            sections: sectionsOf({ page: entry.page }),
            elements: [],
          }),
    };
  });

/** The explorer tree of a product at guide step `current`: a node with an adopted result is done, the node of `current` runs; „Seiten“ holds one node per page, the start page first. Until a page is picked, the logo is the only foundation. */
export const explorerOf = (current: GuideStep, results: ExplorerResults): ExplorerGroup[] => {
  const isPicked = !!results.page || !!results.pages?.some(({ page }) => page);

  return GROUPS.map((group) => ({
    ...group,
    nodes: group.nodes.flatMap(({ step, name }): ExplorerNode[] => {
      if (!isPicked && step !== FIRST_NODE && step !== 'startseite') return [];
      if (step === 'startseite' && results.pages?.length)
        return pageNodesOf(current, { ...results, pages: results.pages });
      const result = resultOf(step, results);
      const state: ExplorerNodeState = result ? 'done' : step === nodeStepOf(current) ? 'running' : 'open';

      const isPage = step === 'startseite';
      const sections = isPage ? sectionsOf(results) : [];

      return [{ step, name, state, result, ...(isPage && drawingsOf(results.page)), sections, elements: [] }];
    }),
  }));
};

/** The tree value of an explorer node. */
export const nodeValueOf = (node: Pick<ExplorerNode, 'step' | 'pageId'>) =>
  node.pageId ? pageNodeValueOf(node.pageId) : node.step;

/** The page sections in page order, each done. */
const sectionsOf = ({ page }: Pick<ExplorerResults, 'page'>): ExplorerSection[] =>
  (page?.sections ?? []).map((section) => ({
    id: section.id,
    name: sectionLabelOf(page as StartPage, section),
    state: 'done' as const,
    ...(section.only ? { only: section.only } : {}),
  }));

/** The node the canvas shows while none is picked: an own logo while the questions run and until the start page has a round to show. */
export const waitingNodeOf = ({
  step,
  logo,
  layoutRounds,
  page,
}: Pick<Chat, 'step' | 'logo' | 'layoutRounds' | 'page'>): GuideStep | null =>
  ['start', 'fragen', 'startseite'].includes(step) && logo?.own && !page && !layoutRounds.length ? 'logo' : null;

/** The selected node: `requested` when it is done or running, else the running node, else the last done one. */
export const selectedNodeOf = (groups: ExplorerGroup[], requested: GuideStep | null): GuideStep => {
  const nodes = groups.flatMap((group) => group.nodes);
  const wanted = requested ? nodeStepOf(requested) : null;
  const reachable = nodes.filter((node) => node.state !== 'open');

  return (
    reachable.find((node) => node.step === wanted)?.step ??
    nodes.find((node) => node.state === 'running')?.step ??
    reachable.at(-1)?.step ??
    FIRST_NODE
  );
};

/** The chips of a page without a marked section: none of its own, keyed per page. */
export const pageRepliesOf = ({ key, page }: { key: string; page: StartPage }): ChangeReplies => ({
  key: `${key}:${replyScopeOf(page)}:done`,
  texts: [],
  notes: [],
});

type NoteKind = 'further' | 'none' | 'instead';

export type NoteChip = {
  id: NoteKind;
  chip: string;
  label: string;
  alternative: string | null;
  context: string;
  contextSection: string | null;
  contextComponent?: string | null;
};

export type ChangeReplies = { key: string; texts: string[]; notes?: NoteChip[] };

export const withPageChipsOf = (
  replies: ChangeReplies,
  { openWishes, turn }: { openWishes: string[]; turn: number },
): ChangeReplies => {
  if (!openWishes.length) return replies;

  return {
    key: `${replies.key}:pages:${openWishes.join('|')}:${turn}`,
    texts: [...replies.texts, ...openWishes],
    ...(replies.notes ? { notes: replies.notes } : {}),
  };
};

type PickedVariant = { round: number; id: string; label: string };

const shownOf = (section: PageSection, alternative: SectionAlternative): PageSection => ({
  id: section.id,
  ...alternative.section,
  why: alternative.why,
});

/** The section's name; a later section of the same name on a page gets the next free number (never its id) so the agent can tell them apart. */
export const sectionLabelOf = (page: StartPage, section: Pick<PageSection, 'id' | 'name'>) => {
  const known = page.sections.some((candidate) => candidate.id === section.id);
  const sections = known ? page.sections : [...page.sections, section];
  const names = new Set(sections.map((candidate) => candidate.name));
  const labels: string[] = [];
  for (const candidate of sections) {
    const { name } = candidate;
    let label = name;
    for (let number = 2; labels.includes(label); number++) {
      label = `${name} ${number}`;
      if (names.has(label)) label = name;
    }
    labels.push(label);
    if (candidate.id === section.id) return label;
  }

  return section.name;
};

export const sectionContextOf = (page: StartPage, section: PageSection) =>
  `${pageNameOf(page)} › ${sectionLabelOf(page, section)}`;

export const markedSectionOf = ({ page, picked }: { page: StartPage | null | undefined; picked: string | null }) =>
  page?.sections.some((section) => section.id === picked) ? picked : null;

export const framePickOf = ({
  changeMode,
  frame,
  section,
}: {
  changeMode: boolean;
  frame: { page: StartPage | null; round: number | null };
  section: string | null;
}): { kind: 'section'; section: string } | { kind: 'frame' } | { kind: 'none' } => {
  if (!changeMode || !frame.page || frame.round !== null) return { kind: 'frame' };

  return section !== null ? { kind: 'section', section } : { kind: 'none' };
};

export type SectionTools = { up: boolean; down: boolean; drop: boolean; isFixed?: true };

/** Up and down move a section only where the page's `moves` allows it; the page keeps at least one section of its own. A section without `moves` is one of the start page's frame and stays in its place (`isFixed`). */
export const sectionToolsOf = (page: StartPage, id: string): SectionTools | null => {
  if (!page.sections.some((section) => section.id === id)) return null;
  const move = page.moves?.[id];
  if (!move) return { up: false, down: false, drop: false, isFixed: true };

  return { ...move, drop: page.sections.filter((section) => page.moves?.[section.id]).length > 1 };
};

export const sectionEventOf = ({
  page,
  section,
  action,
}: {
  page: StartPage;
  section: PageSection;
  action: 'up' | 'down' | 'drop';
}) => {
  const name = `„${sectionLabelOf(page, section)}“`;

  return { up: `${name} nach oben verschoben.`, down: `${name} nach unten verschoben.`, drop: `${name} weggelassen.` }[
    action
  ];
};

export const replaceContextOf = (page: StartPage, section: PageSection) =>
  `${sectionContextOf(page, section)} › ersetzen`;

export const replaceWishOf = ({ page, section, wish }: { page: StartPage; section: PageSection; wish: string }) => ({
  text: wish,
  lead: `${sectionLabelOf(page, section)}: Durch etwas anderes ersetzen. Stattdessen:`,
  about: sectionContextOf(page, section),
  context: replaceContextOf(page, section),
  contextSection: section.id,
});

type RoundOwner = { section: string; after?: boolean; component?: boolean };

/** Whether `round` belongs to `owner`: a component can have the id of a section, so its id alone does not tell. */
export const isRoundsOf = (round: RoundOwner, owner: RoundOwner) =>
  round.section === owner.section && !!round.after === !!owner.after && !!round.component === !!owner.component;

export const roundKindOf = ({ component, after }: Omit<RoundOwner, 'section'>) =>
  component ? ('component' as const) : after ? ('new' as const) : ('section' as const);

type PageComponent = NonNullable<StartPage['components']>[number];

/** The rounds of `component`, each alternative on the whole page, on the devices that show the section `at`, or else the first that uses it. */
export const componentRoundsOf = (
  rounds: readonly SectionRound[],
  { component, page, at }: { component: PageComponent; page: StartPage; at?: string | null },
) => {
  const using = page.sections.filter(({ id }) => component.elements.includes(id));
  const shownIn = using.find(({ id }) => id === at) ?? using[0];

  return rounds
    .filter((round) => isRoundsOf(round, { section: component.id, component: true }))
    .map((round) => ({
      kind: 'component' as const,
      targetId: component.id,
      only: shownIn?.only,
      sectionId: shownIn?.id,
      number: round.number,
      note: '',
      replies: round.replies,
      open: round.open,
      title: component.name,
      plural: 'Alternativen',
      alternatives: round.alternatives.map((alternative) => ({
        alternative,
        page: { ...page, component: alternative.component },
      })),
    }));
};

export const sectionRoundsOf = (
  rounds: readonly SectionRound[],
  target: PageSection | { section: PageSection; page: StartPage },
) => {
  const { section, page } = 'section' in target ? target : { section: target, page: undefined };

  return rounds
    .filter((round) => isRoundsOf(round, { section: section.id }))
    .map((round) => ({
      number: round.number,
      note: '',
      replies: round.replies,
      open: round.open,
      title: page ? sectionLabelOf(page, section) : section.name,
      plural: 'Alternativen',
      alternatives: round.alternatives.map((alternative: SectionAlternative) => {
        const shown = shownOf(section, alternative);
        const labelled = page
          ? {
              ...shown,
              name: sectionLabelOf(
                { ...page, sections: page.sections.map((entry) => (entry.id === section.id ? shown : entry)) },
                shown,
              ),
            }
          : shown;

        return { alternative, section: labelled };
      }),
    }));
};

/** The target of the rounds that add sections: each of their proposals has its own place on the page. */
export const NEW_SECTIONS = 'new-sections';

export const newSectionRoundsOf = (rounds: readonly SectionRound[]) =>
  rounds
    .filter((round) => isRoundsOf(round, { section: NEW_SECTIONS, after: true }))
    .map((round) => ({
      number: round.number,
      note: '',
      replies: round.replies,
      open: round.open,
      title: 'Neue Abschnitte',
      plural: 'Vorschläge',
      alternatives: round.alternatives.map((alternative) => ({
        alternative,
        sectionId: alternative.section?.id ?? NEW_SECTIONS,
      })),
    }));

type RoundTarget = { kind: 'page' | 'section' | 'new' | 'component'; targetId: string; number: number };

const roundIdentityOf = ({ kind, targetId, number }: RoundTarget) => `${kind}:${targetId}:${number}`;
export const roundMarksPage = (kind: RoundTarget['kind'] | null) => kind === null || kind === 'page' || kind === 'new';

export const answeredTargetOf = (previous: readonly RoundTarget[], next: readonly RoundTarget[]) => {
  const had = new Set(previous.map(roundIdentityOf));
  const started = next.filter((round) => !had.has(roundIdentityOf(round)));

  return started.filter(({ kind }) => roundMarksPage(kind)).at(-1) ?? started.at(-1) ?? null;
};

type PageScope = { key: string; pageId: string };
export type SectionPick = PageScope & {
  section: string;
  components?: readonly ComponentPlace[];
  used?: MarkedUse | null;
  /** Names what is open over the page and was clicked in; `isInside` when something in it carries the mark. */
  open?: { key: string; isInside: boolean };
};
type ComponentPick = PageScope & {
  id: string;
  renamesBefore: number;
  /** The place on the page the component was reached from, null for the page itself; not set when the person opened the component by itself. */
  from?: SectionPick | null;
};
type SdkPick = PageScope & { sdkRow: string };
export type CanvasMark = {
  place: SectionPick | ComponentPick | SdkPick | null;
  /** The section whose rounds the canvas shows: the last one marked that has some, also while something else is marked. */
  shownSection: SectionPick | null;
  selection: CanvasSelection | null;
  seen: readonly RoundTarget[];
};
export type MarkSource = {
  scope: PageScope | null;
  step: GuideStep;
  rounds: readonly RoundTarget[];
  renamesBefore: number;
};

export const placedAt = (
  place: CanvasMark['place'],
  { shownSection, seen }: Pick<CanvasMark, 'shownSection' | 'seen'>,
): Pick<CanvasMark, 'place' | 'shownSection'> => {
  if (!place) return { place, shownSection };
  if (!('section' in place)) return { place, shownSection: null };
  const hasRounds = seen.some(({ kind, targetId }) => kind === 'section' && targetId === place.section);

  return { place, shownSection: hasRounds ? place : shownSection };
};

const samePage = (a: PageScope | null, b: PageScope | null) => a?.key === b?.key && a?.pageId === b?.pageId;

export const markForRounds = (
  { scope, step, rounds, renamesBefore }: MarkSource,
  previous?: { source: MarkSource; value: CanvasMark },
): CanvasMark => {
  const same = previous && samePage(scope, previous.source.scope) ? previous.value : null;
  const before = previous?.value.place ?? null;
  const place = same || (before && samePage(scope, before)) ? before : null;
  const answered = step === 'startseite' && same && answeredTargetOf(same.seen, rounds);
  const known = new Set(rounds.map(roundIdentityOf));
  const seen = [
    ...rounds,
    ...(same?.seen.filter((round) => round.kind === 'component' && !known.has(roundIdentityOf(round))) ?? []),
  ];
  const selection = previous?.source.step === step ? (same?.selection ?? null) : null;
  const shown = { shownSection: same?.shownSection ?? null, seen };
  if (!scope || !answered) return { ...placedAt(place, shown), selection, seen };

  if (roundMarksPage(answered.kind)) return { place: null, shownSection: null, selection: null, seen };
  if (answered.kind === 'component') {
    const from = place && 'id' in place ? place.from : place && 'section' in place ? place : null;

    return { ...placedAt({ ...scope, id: answered.targetId, renamesBefore, from }, shown), selection: null, seen };
  }

  return { ...placedAt({ ...scope, section: answered.targetId }, shown), selection: null, seen };
};

type ChangeTarget = {
  replyKey: string;
  name: string;
  context: string;
  contextSection: string | null;
  contextComponent?: string | null;
  rounds: readonly {
    number: number;
    open?: boolean;
    replace: boolean;
    replies: string[];
    alternatives: readonly { name: string; recommended: boolean }[];
  }[];
};

const repliesOfTarget = (
  { replyKey, name, context, contextSection, contextComponent, rounds }: ChangeTarget,
  selected: PickedVariant | null,
) => {
  const newest = rounds.filter((round) => !round.open).at(-1);
  if (!newest) return { key: replyKey, texts: [], notes: [] } satisfies ChangeReplies;

  const none: NoteChip = {
    id: 'none',
    chip: 'Nichts davon',
    label: 'Was stört dich an allen?',
    alternative: null,
    context,
    contextSection,
    contextComponent,
  };
  const key = `${replyKey}:${newest.number}`;
  if (newest.replace) {
    const instead: NoteChip = {
      id: 'instead',
      chip: 'Eigene Antwort',
      label: 'Was soll stattdessen hin?',
      alternative: null,
      context,
      contextSection,
      contextComponent,
    };

    return { key, notes: [instead, none], texts: newest.replies } satisfies ChangeReplies;
  }
  const shown = selected && rounds.some((round) => round.number === selected.round) ? selected : null;
  const recommended =
    newest.alternatives.find((alternative) => alternative.recommended) ?? newest.alternatives[0] ?? null;
  const target = shown ?? (recommended ? { round: newest.number, label: recommended.name } : null);
  if (!target) return { key, notes: [none], texts: newest.replies } satisfies ChangeReplies;
  const further: NoteChip = {
    id: 'further',
    chip: `Weiter an „${target.label}“`,
    label: `Was soll an „${target.label}“ anders werden?`,
    alternative: target.label,
    context: `${name} „${target.label}“ aus Runde ${target.round}`,
    contextSection,
    contextComponent,
  };

  return { key, notes: [further, none], texts: newest.replies } satisfies ChangeReplies;
};

export const changeRepliesOf = ({
  key,
  page,
  section,
  rounds,
  selected,
}: {
  key: string;
  page: StartPage;
  section: PageSection;
  rounds: readonly SectionRound[];
  selected: PickedVariant | null;
}): ChangeReplies =>
  repliesOfTarget(
    {
      replyKey: `${key}:${replyScopeOf(page)}:change:${section.id}`,
      name: sectionLabelOf(page, section),
      context: sectionContextOf(page, section),
      contextSection: section.id,
      rounds: rounds.filter((round) => isRoundsOf(round, { section: section.id })),
    },
    selected,
  );

/** The reply chips of a component's rounds, the same as for a section; `marked` is its place on the page when it is marked there. */
export const changeComponentRepliesOf = ({
  key,
  page,
  component,
  rounds,
  selected,
  marked = null,
}: {
  key: string;
  page: StartPage;
  component: { id: string; name: string };
  rounds: readonly SectionRound[];
  selected: PickedVariant | null;
  marked?: { context: string; section: string } | null;
}): ChangeReplies =>
  repliesOfTarget(
    {
      replyKey: `${key}:${replyScopeOf(page)}:change:component:${component.id}`,
      name: component.name,
      context: marked?.context ?? `Komponente „${component.name}“`,
      contextSection: marked?.section ?? null,
      contextComponent: component.id,
      rounds: rounds.filter((round) => isRoundsOf(round, { section: component.id, component: true })),
    },
    selected,
  );

/** The message of a note typed for `chip`: the person's `text`, and the `lead` only the agent reads before it. */
export const noteSendOf = (chip: NoteChip, note: string) => {
  const text = note.trim();
  if (!text) return null;
  if (chip.id === 'none') return { text, lead: 'Nichts davon:' };

  return { text, lead: chip.id === 'further' ? `Weiter an „${chip.alternative}“:` : 'Stattdessen:' };
};

/** What a data-set or image use is called on a board: a free page has no sections, so its use (empty `section`) names the page. */
export const useLabelOf = ({ pageName, section }: { pageName: string; section: string }) =>
  section ? `${pageName} · ${section}` : `Seite ${pageName}`;

/** One page's rendered section lists, one per frame with the desktop frame first, as one ordered list: a section only a later frame shows follows its predecessor there. */
export const renderedSectionsUnionOf = (lists: readonly (readonly FreeSectionMeta[])[]) => {
  const merged: FreeSectionMeta[] = [];
  for (const list of lists) {
    list.forEach((section, at) => {
      if (merged.some(({ id }) => id === section.id)) return;
      const before = list
        .slice(0, at)
        .reverse()
        .find((candidate) => merged.some(({ id }) => id === candidate.id));
      merged.splice(before ? merged.findIndex(({ id }) => id === before.id) + 1 : 0, 0, section);
    });
  }

  return merged;
};

/** The rendered sections of each component page on the canvas, by component file, from the reads of its frames (`reads` by frame id); a read of another file, from before a page switch, does not count, and a file is left out while any of its frames reads a broken section rule. */
export const renderedSectionsByFileOf = (
  frames: readonly { id: string; device: 'desktop' | 'phone' | null; page: StartPage | null }[],
  reads: Readonly<Record<string, FrameSectionsRead>>,
) => {
  const byFile = new Map<string, FrameSectionsRead[]>();
  for (const frame of [...frames].sort((a, b) => Number(a.device === 'phone') - Number(b.device === 'phone'))) {
    const file = frame.page?.component?.file;
    const read = reads[frame.id];
    if (file && read?.file === file) byFile.set(file, [...(byFile.get(file) ?? []), read]);
  }

  return Object.fromEntries(
    [...byFile]
      .filter(([, list]) => list.every(({ error }) => error === null))
      .map(([file, list]) => [file, renderedSectionsUnionOf(list.map(({ sections }) => sections))]),
  );
};

const sectionsKeyOf = (sections: readonly FreeSectionMeta[]) =>
  JSON.stringify(sections.map(({ id, name, only }) => [id, name, only ?? null]));

const withRenderedPageOf = (page: StartPage | null, rendered: Readonly<Record<string, readonly FreeSectionMeta[]>>) => {
  const sections = page?.component ? rendered[page.component.file] : undefined;
  if (!page || !sections || sectionsKeyOf(page.sections) === sectionsKeyOf(sections)) return page;

  return { ...page, sections: sections as PageSection[] };
};

/** `chat` with the sections of each page drawn as an Angular component replaced by the ones its frames rendered, by component file: a section its template adds at runtime then shows in Explorer and can be picked. */
export const withRenderedSectionsOf = <T extends { page: StartPage | null; pages: PageEntry[] }>(
  chat: T,
  rendered: Readonly<Record<string, readonly FreeSectionMeta[]>>,
): T => {
  const page = withRenderedPageOf(chat.page, rendered);
  const pages = chat.pages.map((entry) => {
    const shown = withRenderedPageOf(entry.page, rendered);

    return shown === entry.page ? entry : { ...entry, page: shown };
  });

  return page === chat.page && pages.every((entry, at) => entry === chat.pages[at]) ? chat : { ...chat, page, pages };
};
