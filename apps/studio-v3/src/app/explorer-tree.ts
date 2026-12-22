// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type {
  GuideStep,
  PageEntry,
  PageSection,
  PartRecord,
  PartRound,
  ProductDataSet,
  ProductImage,
  SectionAlternative,
  SectionRound,
  StartPage,
  StartState,
} from './studio-bridge';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FrameSectionsRead, FreeSectionMeta } from '../canvas/free-page-frame';

type ExplorerNodeState = 'open' | 'running' | 'done';

export type ExplorerSection = {
  id: string;
  name: string;
  state: ExplorerNodeState;
  note?: string;
  /** The one device the section or element exists on, when it exists on one only. */
  only?: 'phone' | 'desktop';
  /** The components used once, inside this element only: its areas, listed under it. */
  children?: ExplorerSection[];
};

export const PART_NODE_PREFIX = 'part:';

export type ExplorerNode = {
  step: GuideStep;
  pageId?: string;
  name: string;
  state: ExplorerNodeState;
  result: string | null;
  sections: ExplorerSection[];
  /** The elements of a page split into elements, listed as „Bausteine“ instead of its sections. */
  elements: ExplorerSection[];
  /** The components listed under „Bausteine“ after the elements, each noted with its use count; an area of one element is listed under it instead. */
  components?: ExplorerSection[];
};

type ExplorerGroup = { id: string; name: string | null; nodes: ExplorerNode[] };

type ExplorerResults = Pick<StartState, 'adopted' | 'colors' | 'typography' | 'spacing' | 'icons' | 'logo' | 'page'> &
  Partial<Pick<StartState, 'parts' | 'partRounds' | 'pageId' | 'pages'>>;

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
  const named = renames.reduce((current, renamed) => renamed[`components/${current}`] ?? current, id);

  return (
    components?.find((component) => component.id === named) ?? components?.find((component) => component.id === id)
  );
};

/** The page and component a „Bausteine“ component row value names, else null. */
export const componentTargetOf = (value: string) => {
  if (!value.startsWith(ELEMENTS_VALUE_PREFIX)) return null;
  const [pageId, id] = value.slice(ELEMENTS_VALUE_PREFIX.length).split('/');

  return pageId && id ? { pageId, id } : null;
};

/** The tree value of a section (or `part:<id>`) under page `pageId`. */
export const sectionNodeValueOf = (pageId: string | null | undefined, id: string) =>
  !pageId || pageId === START_PAGE_ID ? `${SECTION_VALUE_PREFIX}${id}` : `${PAGE_VALUE_PREFIX}${pageId}/${id}`;

type NodeTarget = { step: GuideStep | null; pageId: string | null; section: string | null; part: string | null };

/** What a tree value or board jump value points at: a page (start or further), a section or part on it, or another step. */
export const nodeTargetOf = (value: string): NodeTarget => {
  const page = value.startsWith(PAGE_VALUE_PREFIX) ? value.slice(PAGE_VALUE_PREFIX.length).split('/') : null;
  const [pageId, rest] = page
    ? [page[0] ?? '', page.slice(1).join('/') || null]
    : value === 'startseite'
      ? [START_PAGE_ID, null]
      : value.startsWith(SECTION_VALUE_PREFIX)
        ? [START_PAGE_ID, value.slice(SECTION_VALUE_PREFIX.length)]
        : [null, null];
  if (pageId === null) return { step: value as GuideStep, pageId: null, section: null, part: null };
  const part = rest?.startsWith(PART_NODE_PREFIX) ? rest.slice(PART_NODE_PREFIX.length) : null;

  return { step: 'startseite', pageId, section: part ? null : rest, part };
};

/** The name of the page a state shows: its page's name, else „Startseite“. */
export const pageNameOf = (page: Pick<StartPage, 'name'> | null | undefined) => page?.name ?? START_PAGE_NAME;

/** An event line about a section of `page`: on a further page it starts with the page name. */
export const pageEventOf = (page: Pick<StartPage, 'name'> | null | undefined, text: string) =>
  pageNameOf(page) === START_PAGE_NAME ? text : `${pageNameOf(page)}: ${text}`;

const replyScopeOf = (page: Pick<StartPage, 'name'> | null | undefined) =>
  pageNameOf(page) === START_PAGE_NAME ? 'startseite' : `seite:${pageNameOf(page)}`;

const ORDER: GuideStep[] = [
  'start',
  'fragen',
  'richtung',
  'logo',
  'farben',
  'schrift',
  'abstaende',
  'icons',
  'startseite',
];

const GROUPS: { id: string; name: string | null; nodes: { step: GuideStep; name: string }[] }[] = [
  { id: 'setup', name: null, nodes: [{ step: 'richtung', name: 'Richtung' }] },
  {
    id: 'foundations',
    name: 'Foundations',
    nodes: [
      { step: 'logo', name: 'Logo' },
      { step: 'farben', name: 'Farben' },
      { step: 'schrift', name: 'Schrift' },
      { step: 'abstaende', name: 'Abstände' },
      { step: 'icons', name: 'Icons' },
    ],
  },
  { id: 'pages', name: 'Seiten', nodes: [{ step: 'startseite', name: 'Startseite' }] },
];

export type BoardView = 'teile' | 'bilder' | 'daten' | 'grundsaetze';

type BoardGroup = { id: BoardView; name: string; items: { id: string; name: string }[] };

export type BoardSelection = { view: BoardView; id: string | null };

const BOARD_VALUE_PREFIX = 'board:';

const BOARD_VIEWS: Record<BoardView, string> = {
  teile: 'Teile',
  bilder: 'Bilder',
  daten: 'Daten',
  grundsaetze: 'Grundsätze',
};

/** The name of a board view: „Teile“, „Bilder“, „Daten“ or „Grundsätze“. */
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

/** The groups „Teile“, „Bilder“, „Daten“ and „Grundsätze“ of a product: its parts a page uses, its images, its data sets and the person's principles, each with its items; a group without an item is left out. */
export const boardGroupsOf = ({
  entries,
  images,
  dataSets,
  principles = [],
}: {
  entries: readonly Pick<BoardEntry, 'id' | 'name'>[];
  images: readonly Pick<ProductImage, 'id' | 'label'>[];
  dataSets: readonly Pick<ProductDataSet, 'id' | 'name'>[];
  principles?: readonly string[];
}): BoardGroup[] =>
  (
    [
      { id: 'teile', name: BOARD_VIEWS.teile, items: entries.map(({ id, name }) => ({ id, name })) },
      { id: 'bilder', name: BOARD_VIEWS.bilder, items: images.map(({ id, label }) => ({ id, name: label || id })) },
      { id: 'daten', name: BOARD_VIEWS.daten, items: dataSets.map(({ id, name }) => ({ id, name })) },
      {
        id: 'grundsaetze',
        name: BOARD_VIEWS.grundsaetze,
        items: principles.map((name, index) => ({ id: principleIdOf(index), name })),
      },
    ] satisfies BoardGroup[]
  ).filter((group) => group.items.length);

/** The explorer node a guide step belongs to: Start and Fragen lead into Richtung. */
export const nodeStepOf = (step: GuideStep): GuideStep =>
  ORDER.indexOf(step) < ORDER.indexOf('richtung') ? 'richtung' : step;

const pageResultOf = (page: StartPage | null | undefined) => (page ? 'Fertig' : null);

const resultOf = (step: GuideStep, results: ExplorerResults) =>
  ({
    richtung: results.adopted?.name,
    farben: results.colors?.name,
    schrift: results.typography?.name,
    abstaende: results.spacing?.name,
    icons: results.icons?.name,
    logo: results.logo?.name,
    startseite: pageResultOf(results.page),
  })[step as string] ?? null;

const areaElementOf = (component: { uses: number; elements?: string[] }) =>
  component.uses === 1 && component.elements?.length === 1 ? component.elements[0] : null;

const componentRowsOf = (
  { id: pageId, page }: PageEntry,
  { pages, elementId = null }: { pages: readonly PageEntry[]; elementId?: string | null },
): ExplorerSection[] =>
  (page?.components ?? [])
    .filter((component) => areaElementOf(component) === elementId)
    .map((component) => {
      const elsewhere = component.pages
        .filter((id) => id !== pageId)
        .map((id) => pages.find((entry) => entry.id === id)?.name ?? id);

      return {
        id: component.id,
        name: component.name,
        state: 'done',
        note: [`${component.uses}×`, ...elsewhere].join(' · '),
        ...(component.only ? { only: component.only } : {}),
      };
    });

const elementRowsOf = (entry: PageEntry, pages: readonly PageEntry[]): ExplorerSection[] =>
  sectionsOf({ page: entry.page }).map((element) => {
    const children = componentRowsOf(entry, { pages, elementId: element.id });

    return children.length ? { ...element, children } : element;
  });

const pageNodesOf = (current: GuideStep, results: ExplorerResults & { pages: readonly PageEntry[] }): ExplorerNode[] =>
  results.pages.map((entry) => {
    const shown = entry.id === (results.pageId ?? START_PAGE_ID);
    const result = pageResultOf(entry.page);
    const state: ExplorerNodeState = result ? 'done' : nodeStepOf(current) === 'startseite' ? 'running' : 'open';

    return {
      step: 'startseite',
      pageId: entry.id,
      name: entry.name,
      state,
      result,
      ...(entry.page?.split
        ? {
            sections: shown ? sectionsOf({ parts: results.parts, partRounds: results.partRounds }) : [],
            elements: elementRowsOf(entry, results.pages),
            components: componentRowsOf(entry, { pages: results.pages }),
          }
        : {
            sections: shown ? sectionsOf({ ...results, page: entry.page }) : sectionsOf({ page: entry.page }),
            elements: [],
          }),
    };
  });

/** The explorer tree of a product at guide step `current`: a node with an adopted result is done, the node of `current` runs; „Seiten“ holds one node per page, the start page first. */
export const explorerOf = (current: GuideStep, results: ExplorerResults): ExplorerGroup[] =>
  GROUPS.map((group) => ({
    ...group,
    nodes: group.nodes.flatMap(({ step, name }): ExplorerNode[] => {
      if (step === 'startseite' && results.pages?.length)
        return pageNodesOf(current, { ...results, pages: results.pages });
      const result = resultOf(step, results);
      const state: ExplorerNodeState = result ? 'done' : step === nodeStepOf(current) ? 'running' : 'open';

      return [{ step, name, state, result, sections: step === 'startseite' ? sectionsOf(results) : [], elements: [] }];
    }),
  }));

/** The tree value of an explorer node. */
export const nodeValueOf = (node: Pick<ExplorerNode, 'step' | 'pageId'>) =>
  node.pageId ? pageNodeValueOf(node.pageId) : node.step;

/** The parts a page shows and that have an open round: a part no section uses has nothing to preview. */
export const pendingPartsOf = (parts: readonly PartRecord[] = [], rounds: readonly PartRound[] = []) =>
  parts.filter((part) => part.usedBy.length > 0 && rounds.some((round) => round.partId === part.id));

/** The page sections in page order, each done, then the parts with an open round. */
const sectionsOf = ({ page, parts, partRounds }: Partial<ExplorerResults>): ExplorerSection[] => [
  ...(page?.sections ?? []).map((section) => ({
    id: section.id,
    name: sectionLabelOf(page as StartPage, section),
    state: 'done' as const,
    ...(section.only ? { only: section.only } : {}),
  })),
  ...pendingPartsOf(parts, partRounds).map((part) => ({
    id: `${PART_NODE_PREFIX}${part.id}`,
    name: partNameOf(part),
    state: 'running' as const,
  })),
];

/** The selected node: `requested` when it is done or running, else the running node, else the last done one. */
export const selectedNodeOf = (groups: ExplorerGroup[], requested: GuideStep | null): GuideStep => {
  const nodes = groups.flatMap((group) => group.nodes);
  const wanted = requested ? nodeStepOf(requested) : null;
  const reachable = nodes.filter((node) => node.state !== 'open');

  return (
    reachable.find((node) => node.step === wanted)?.step ??
    nodes.find((node) => node.state === 'running')?.step ??
    reachable.at(-1)?.step ??
    'richtung'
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

export type ChangeReplies = { key: string; texts: string[]; notes?: NoteChip[]; sends?: Record<string, string> };

export const buildPageMessageOf = (name: string) => `Bau die Seite ${name}.`;

export const withPageChipsOf = (
  replies: ChangeReplies,
  { missingPages, turn }: { missingPages: string[]; turn: number },
): ChangeReplies => {
  if (!missingPages.length) return replies;
  const sends = Object.fromEntries(missingPages.map((name) => [`${name} bauen`, buildPageMessageOf(name)]));

  return {
    key: `${replies.key}:pages:${missingPages.join('|')}:${turn}`,
    texts: [...replies.texts, ...Object.keys(sends)],
    ...(replies.notes ? { notes: replies.notes } : {}),
    sends,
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

/** Whether section `id` of `page` can be selected. */
export const sectionPickableOf = ({ page, id }: { page: StartPage | null | undefined; id: string }) =>
  !!page?.sections.some((section) => section.id === id);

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

  return section ? { kind: 'section', section } : { kind: 'none' };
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
  const name = sectionLabelOf(page, section);

  return { up: `${name} nach oben verschoben.`, down: `${name} nach unten verschoben.`, drop: `${name} weggelassen.` }[
    action
  ];
};

export const replaceContextOf = (page: StartPage, section: PageSection) =>
  `${sectionContextOf(page, section)} › ersetzen`;

export const replaceWishOf = ({ page, section, wish }: { page: StartPage; section: PageSection; wish: string }) => ({
  text: `${sectionLabelOf(page, section)}: Durch etwas anderes ersetzen. Stattdessen: ${wish}`,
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

/** The rounds of `component`, each alternative on the page, cropped to the first section that uses it. */
export const componentRoundsOf = (
  rounds: readonly SectionRound[],
  { component, page }: { component: PageComponent; page: StartPage },
) => {
  const crop = page.sections.find(({ id }) => component.elements.includes(id))?.id;

  return rounds
    .filter((round) => isRoundsOf(round, { section: component.id, component: true }))
    .map((round) => ({
      kind: 'component' as const,
      targetId: component.id,
      number: round.number,
      note: '',
      replies: round.replies,
      title: component.name,
      plural: 'Alternativen',
      alternatives: round.alternatives.map((alternative) => ({
        alternative,
        page: { ...page, component: alternative.component, ...(crop ? { crop } : {}) },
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

/** The rounds that add a section after `section`, titled by the section they follow. */
export const newSectionRoundsOf = (
  rounds: readonly SectionRound[],
  { section, page }: { section: PageSection; page: StartPage },
) =>
  rounds
    .filter((round) => isRoundsOf(round, { section: section.id, after: true }))
    .map((round) => ({
      number: round.number,
      note: '',
      replies: round.replies,
      title: `Neuer Abschnitt nach ${sectionLabelOf(page, section)}`,
      plural: 'Alternativen',
      alternatives: round.alternatives.map((alternative) => ({ alternative, section: shownOf(section, alternative) })),
    }));

/** The German name of a part: the name its record carries, else one from its kind; never its id. */
export const partNameOf = (record: Pick<PartRecord, 'kind' | 'name'> | null | undefined) => {
  if (record?.name) return record.name;
  if (record?.kind === 'card') return 'Karte';
  if (record?.kind === 'scrollable') return 'Reihe';
  if (record?.kind === 'carousel') return 'Karussell';

  return record?.kind === 'button' ? 'Button' : 'Bauteil';
};

/** The page cropped to the first section that uses the part, one on both devices before one on a single device; a page Studio did not split shows whole. */
const partPageOf = (page: StartPage, record: PartRecord): StartPage => {
  if (!page.split) return page;
  const users = page.sections.filter(({ id }) => record.usedBy.some((use) => use.sectionId === id));
  const crop = (users.find(({ only }) => !only) ?? users[0])?.id;

  return crop ? { ...page, crop } : page;
};

/** A part's rounds with each alternative drawn on the page, with the part's appearance replaced by the alternative's. */
export const partRoundsOf = (
  rounds: readonly PartRound[],
  { record, parts, page }: { record: PartRecord; parts: readonly PartRecord[]; page: StartPage },
) => {
  const shown = partPageOf(page, record);

  return rounds
    .filter((round) => round.partId === record.id)
    .map((round) => ({
      kind: 'part' as const,
      targetId: record.id,
      number: round.number,
      note: round.note,
      replies: round.replies,
      title: round.note ? '' : partNameOf(record),
      plural: 'Alternativen',
      alternatives: round.alternatives.map((alternative) => ({
        alternative,
        page: shown,
        parts: parts.map((part) => (part.id === record.id ? { ...part, appearance: alternative.appearance } : part)),
      })),
    }));
};

/** The part the canvas shows when no section is marked: `picked` while it has an open round, else the part of the last round; a part no section uses is never shown on its own. */
export const markedPartOf = (
  rounds: readonly PartRound[],
  { parts, picked = null }: { parts?: readonly PartRecord[]; picked?: string | null } = {},
) => {
  const shown = parts ? pendingPartsOf(parts, rounds) : null;
  const holds = (id: string) =>
    shown ? shown.some((part) => part.id === id) : rounds.some((round) => round.partId === id);
  if (picked && holds(picked)) return picked;

  return [...rounds].reverse().find((round) => holds(round.partId))?.partId ?? null;
};

type RoundTarget = { kind: 'section' | 'part' | 'new' | 'component'; targetId: string; number: number };

/** The target of the newest round in `next` that `previous` did not have: the one an agent reply just answered. */
export const answeredTargetOf = (previous: readonly RoundTarget[], next: readonly RoundTarget[]) => {
  const had = new Set(previous.map((round) => `${round.kind}:${round.targetId}:${round.number}`));

  return next.filter((round) => !had.has(`${round.kind}:${round.targetId}:${round.number}`)).at(-1) ?? null;
};

type ChangeTarget = {
  replyKey: string;
  name: string;
  context: string;
  contextSection: string | null;
  contextComponent?: string | null;
  rounds: readonly {
    number: number;
    replace: boolean;
    replies: string[];
    alternatives: readonly { name: string; recommended: boolean }[];
  }[];
};

const repliesOfTarget = (
  { replyKey, name, context, contextSection, contextComponent, rounds }: ChangeTarget,
  selected: PickedVariant | null,
) => {
  const newest = rounds.at(-1);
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

/** The reply chips of a component's rounds, the same as for a section. */
export const changeComponentRepliesOf = ({
  key,
  page,
  component,
  rounds,
  selected,
}: {
  key: string;
  page: StartPage;
  component: { id: string; name: string };
  rounds: readonly SectionRound[];
  selected: PickedVariant | null;
}): ChangeReplies =>
  repliesOfTarget(
    {
      replyKey: `${key}:${replyScopeOf(page)}:change:component:${component.id}`,
      name: component.name,
      context: `Komponente „${component.name}“`,
      contextSection: null,
      contextComponent: component.id,
      rounds: rounds.filter((round) => isRoundsOf(round, { section: component.id, component: true })),
    },
    selected,
  );

/** The reply chips of a part's rounds, the same as for a section: "Weiter an" the shown or recommended alternative, "Nichts davon". */
export const changePartRepliesOf = ({
  key,
  page,
  partId,
  parts = [],
  rounds,
  selected,
}: {
  key: string;
  page: StartPage;
  partId: string;
  parts?: readonly PartRecord[];
  rounds: readonly PartRound[];
  selected: PickedVariant | null;
}): ChangeReplies =>
  repliesOfTarget(
    {
      replyKey: `${key}:${replyScopeOf(page)}:change:part:${partId}`,
      name: partNameOf(parts.find((part) => part.id === partId)),
      context: `${pageNameOf(page)} › ${partNameOf(parts.find((part) => part.id === partId))}`,
      contextSection: null,
      rounds: rounds.filter((round) => round.partId === partId).map((round) => ({ ...round, replace: false })),
    },
    selected,
  );

export const noteMessageOf = (chip: NoteChip, note: string) => {
  const text = note.trim();
  if (!text) return null;
  if (chip.id === 'none') return `Nichts davon: ${text}`;

  return chip.id === 'further' ? `Weiter an „${chip.alternative}“: ${text}` : `Stattdessen: ${text}`;
};

type PartBase = 'sdk' | null;

type PartTag = 'geerbt' | 'überschrieben';

export type BoardAppearance = { id: string; label: string; appearance: Record<string, string>; proposed: boolean };

type BoardUse = { pageId: string; sectionId: string; section: string; count: number; countLabel: string };

export type BoardEntry = {
  id: string;
  name: string;
  kind: PartRecord['kind'];
  appearances: BoardAppearance[];
  pages: { name: string; total: number; sections: BoardUse[] }[];
  tag: PartTag | null;
  reason: string | null;
};

const BOARD_STATES = ['default', 'hover', 'focus', 'disabled'] as const;

export type BoardState = (typeof BOARD_STATES)[number];

/** The states a part kind has: a card has no hover, focus or disabled look of its own. */
export const statesOf = (kind: PartRecord['kind']): readonly BoardState[] =>
  kind === 'button' ? BOARD_STATES : ['default'];

/** "geerbt" or "überschrieben" for a part of a product on the SDK base; without the base no tag. */
export const tagOf = (record: Pick<PartRecord, 'inherited'>, base: PartBase): PartTag | null =>
  base === 'sdk' ? (record.inherited ? 'geerbt' : 'überschrieben') : null;

/** What a data-set or image use is called on a board: a free page has no sections, so its use (empty `section`) names the page. */
export const useLabelOf = ({ pageName, section }: { pageName: string; section: string }) =>
  section ? `${pageName} · ${section}` : `Seite ${pageName}`;

const countLabelOf = (count: number) => (count > 1 ? ` ${count}×` : '');

const usesOf = (part: PartRecord, shownPageId: string) =>
  part.usedOn ?? part.usedBy.map((use) => ({ pageId: shownPageId, sectionId: use.sectionId }));

const boardPagesOf = (
  pages: readonly { id: string; name: string; page: StartPage }[],
  uses: readonly { pageId: string; sectionId: string }[],
) =>
  pages.flatMap(({ id, name, page }) => {
    const sections = page.sections
      .filter((section) => uses.some((use) => use.pageId === id && use.sectionId === section.id))
      .map((section): BoardUse => {
        const count = uses.filter((use) => use.pageId === id && use.sectionId === section.id).length;

        return {
          pageId: id,
          sectionId: id === START_PAGE_ID ? section.id : sectionNodeValueOf(id, section.id),
          section: sectionLabelOf(page, section),
          count,
          countLabel: countLabelOf(count),
        };
      });

    return sections.length ? [{ name, total: sections.reduce((sum, use) => sum + use.count, 0), sections }] : [];
  });

/** The parts the product's pages really use, each with its appearances (current, then proposals of an open round), usage per page and section, and tag; a part no section of any page uses has no entry. A further page's use jumps by its tree value. */
export const boardOf = ({
  parts,
  partRounds,
  page,
  base,
  pageId = START_PAGE_ID,
  pages,
}: {
  parts: readonly PartRecord[];
  partRounds: readonly PartRound[];
  page: StartPage | null;
  base: PartBase;
  pageId?: string | null;
  pages?: readonly PageEntry[];
}): BoardEntry[] => {
  const shownId = pageId ?? START_PAGE_ID;
  const listed = pages?.length
    ? pages.filter((entry): entry is PageEntry & { page: StartPage } => entry.page !== null)
    : page
      ? [{ id: shownId, name: pageNameOf(page), page }]
      : [];
  if (!listed.length) return [];

  return parts
    .filter((part) => usesOf(part, shownId).length > 0)
    .map((part) => {
      const uses = usesOf(part, shownId);
      const newest = partRounds.filter((round) => round.partId === part.id).at(-1);

      return {
        id: part.id,
        name: partNameOf(part),
        kind: part.kind,
        appearances: [
          { id: 'current', label: 'Aktuell', appearance: part.appearance, proposed: false },
          ...(newest?.alternatives ?? []).map((alternative) => ({
            id: alternative.id,
            label: alternative.name,
            appearance: alternative.appearance,
            proposed: true,
          })),
        ],
        pages: boardPagesOf(listed, uses),
        tag: tagOf(part, base),
        reason: base === 'sdk' && !part.inherited ? (part.reason ?? null) : null,
      };
    });
};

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
