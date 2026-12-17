// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type {
  GuideStep,
  PageSection,
  PageSectionType,
  PageWalk,
  SectionAlternative,
  SectionRound,
  StartPage,
  StartState,
} from './studio-bridge';

export type ExplorerNodeState = 'open' | 'running' | 'done';

export type ExplorerSection = { id: string; name: string; state: ExplorerNodeState };

export type ExplorerNode = {
  step: GuideStep;
  name: string;
  state: ExplorerNodeState;
  result: string | null;
  sections: ExplorerSection[];
};

export const SECTION_NAMES: Record<PageSectionType, string> = {
  header: 'Kopf',
  hero: 'Bühne',
  benefits: 'Vorteile',
  products: 'Produkte',
  reviews: 'Stimmen',
  faq: 'Fragen',
  newsletter: 'Newsletter',
  footer: 'Fuß',
};

export type ExplorerGroup = { id: string; name: string | null; nodes: ExplorerNode[] };

export type ExplorerResults = Pick<
  StartState,
  'adopted' | 'colors' | 'typography' | 'spacing' | 'icons' | 'logo' | 'page'
> &
  Partial<Pick<StartState, 'walk'>>;

const ORDER: GuideStep[] = [
  'start',
  'fragen',
  'richtung',
  'farben',
  'schrift',
  'abstaende',
  'icons',
  'logo',
  'startseite',
];

const GROUPS: { id: string; name: string | null; nodes: { step: GuideStep; name: string }[] }[] = [
  { id: 'setup', name: null, nodes: [{ step: 'richtung', name: 'Richtung' }] },
  {
    id: 'foundations',
    name: 'Foundations',
    nodes: [
      { step: 'farben', name: 'Farben' },
      { step: 'schrift', name: 'Schrift' },
      { step: 'abstaende', name: 'Abstände' },
      { step: 'icons', name: 'Icons' },
      { step: 'logo', name: 'Logo' },
    ],
  },
  { id: 'pages', name: 'Seiten', nodes: [{ step: 'startseite', name: 'Startseite' }] },
];

/** The explorer node a guide step belongs to: Start and Fragen lead into Richtung. */
export const nodeStepOf = (step: GuideStep): GuideStep =>
  ORDER.indexOf(step) < ORDER.indexOf('richtung') ? 'richtung' : step;

const resultOf = (step: GuideStep, results: ExplorerResults) =>
  ({
    richtung: results.adopted?.name,
    farben: results.colors?.name,
    schrift: results.typography?.name,
    abstaende: results.spacing?.name,
    icons: results.icons?.name,
    logo: results.logo?.name,
    startseite: results.page ? (results.walk && !results.walk.current ? 'Fertig' : 'Entwurf') : null,
  })[step as string] ?? null;

/** The explorer tree of a product at guide step `current`: a node with an adopted result is done, the node of `current` runs. */
export const explorerOf = (current: GuideStep, results: ExplorerResults): ExplorerGroup[] =>
  GROUPS.map((group) => ({
    ...group,
    nodes: group.nodes.map(({ step, name }) => {
      const result = resultOf(step, results);
      const state: ExplorerNodeState = result ? 'done' : step === nodeStepOf(current) ? 'running' : 'open';

      return { step, name, state, result, sections: step === 'startseite' ? sectionsOf(results) : [] };
    }),
  }));

/** The start page sections in page order: adopted or kept ones are done, the walk's current one runs. */
const sectionsOf = ({ page, walk }: ExplorerResults): ExplorerSection[] =>
  (page?.sections ?? []).map((section) => ({
    id: section.id,
    name: SECTION_NAMES[section.type],
    state: walk && section.id in walk.done ? 'done' : walk?.current === section.id ? 'running' : 'open',
  }));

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

export const KEEP_REPLY = 'Passt';

export const walkRepliesOf = ({
  key,
  page,
  walk,
  marked,
  newest,
}: {
  key: string;
  page: StartPage;
  walk: PageWalk;
  marked: string | null;
  newest: SectionRound | null;
}): { key: string; texts: string[] } | null => {
  if (!walk.current) return { key: `${key}:startseite:done`, texts: page.replies };
  if (marked !== walk.current) return null;
  if (newest)
    return { key: `${key}:startseite:${walk.current}:${newest.number}`, texts: [KEEP_REPLY, ...newest.replies] };

  return { key: `${key}:startseite:${walk.current}`, texts: [KEEP_REPLY, ...page.replies] };
};

export type NoteKind = 'further' | 'none' | 'instead';

export type NoteChip = { id: NoteKind; chip: string; label: string; alternative: string | null; context: string };

export type ChangeReplies = { key: string; texts: string[]; notes?: NoteChip[] };

export type PickedVariant = { round: number; id: string; label: string };

export const isChangeMode = (walk: PageWalk | null | undefined) => !!walk && walk.current === null;

const PAGE_CONTEXT = 'Startseite';

/** The section's name; two sections of one type on a page get their id appended so the agent can tell them apart. */
export const sectionLabelOf = (page: StartPage, section: PageSection) => {
  const name = SECTION_NAMES[section.type];

  return page.sections.filter((candidate) => candidate.type === section.type).length > 1
    ? `${name} (${section.id})`
    : name;
};

export const sectionContextOf = (page: StartPage, section: PageSection) =>
  `${PAGE_CONTEXT} › ${sectionLabelOf(page, section)}`;

export const markedSectionOf = ({
  walk,
  page,
  picked,
}: {
  walk: PageWalk | null | undefined;
  page: StartPage | null | undefined;
  picked: string | null;
}) => {
  if (!walk) return null;
  if (isChangeMode(walk)) return page?.sections.some((section) => section.id === picked) ? picked : null;

  return picked !== null && picked in walk.done ? picked : walk.current;
};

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

export const sectionToolsOf = (page: StartPage, id: string) => {
  const index = page.sections.findIndex((section) => section.id === id);
  if (index < 0) return null;

  return { up: index > 0, down: index < page.sections.length - 1, drop: page.sections.length > 1 };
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

export const replaceRequestOf = (page: StartPage, section: PageSection) => ({
  text: `${sectionLabelOf(page, section)}: Durch etwas anderes ersetzen.`,
  context: sectionContextOf(page, section),
});

export const sectionRoundsOf = (rounds: readonly SectionRound[], section: PageSection) =>
  rounds
    .filter((round) => round.section === section.id)
    .map((round) => ({
      number: round.number,
      note: round.note,
      replies: round.replies,
      title: round.note
        ? ''
        : round.replace
          ? `Ersatz für ${SECTION_NAMES[section.type]}`
          : SECTION_NAMES[section.type],
      plural: 'Alternativen',
      alternatives: round.alternatives.map((alternative: SectionAlternative) => ({
        alternative,
        section: { ...section, type: alternative.type, layout: alternative.layout, content: alternative.content },
      })),
    }));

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
}): ChangeReplies => {
  const own = rounds.filter((round) => round.section === section.id);
  const newest = own.at(-1);
  if (!newest) return { key: `${key}:startseite:change:${section.id}`, texts: page.replies, notes: [] };

  const name = sectionLabelOf(page, section);
  const sectionContext = sectionContextOf(page, section);
  const none: NoteChip = {
    id: 'none',
    chip: 'Nichts davon',
    label: 'Was stört dich an allen?',
    alternative: null,
    context: sectionContext,
  };
  const replyKey = `${key}:startseite:change:${section.id}:${newest.number}`;
  if (newest.replace) {
    const instead: NoteChip = {
      id: 'instead',
      chip: 'Eigene Antwort',
      label: 'Was soll stattdessen hin?',
      alternative: null,
      context: sectionContext,
    };

    return { key: replyKey, notes: [instead, none], texts: newest.replies };
  }
  const shown = selected && own.some((round) => round.number === selected.round) ? selected : null;
  const recommended =
    newest.alternatives.find((alternative) => alternative.recommended) ?? newest.alternatives[0] ?? null;
  const target = shown ?? (recommended ? { round: newest.number, label: recommended.name } : null);
  if (!target) return { key: replyKey, notes: [none], texts: newest.replies };
  const further: NoteChip = {
    id: 'further',
    chip: `Weiter an „${target.label}“`,
    label: `Was soll an „${target.label}“ anders werden?`,
    alternative: target.label,
    context: `${name} „${target.label}“ aus Runde ${target.round}`,
  };

  return { key: replyKey, notes: [further, none], texts: newest.replies };
};

export const noteMessageOf = (chip: NoteChip, note: string) => {
  const text = note.trim();
  if (chip.id === 'none') return text ? `Nichts davon: ${text}` : 'Nichts davon.';
  if (!text) return null;

  return chip.id === 'further' ? `Weiter an „${chip.alternative}“: ${text}` : `Stattdessen: ${text}`;
};
