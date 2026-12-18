// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type {
  GuideStep,
  PageSection,
  PageSectionType,
  PageWalk,
  PartRecord,
  PartRound,
  SectionAlternative,
  SectionRound,
  StartPage,
  StartState,
} from './studio-bridge';

export type ExplorerNodeState = 'open' | 'running' | 'done';

export type ExplorerSection = { id: string; name: string; state: ExplorerNodeState };

export const PART_NODE_PREFIX = 'part:';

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
  Partial<Pick<StartState, 'walk' | 'parts' | 'partRounds'>>;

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

/** The parts a page shows and that have an open round: a part no section uses has nothing to preview. */
export const pendingPartsOf = (parts: readonly PartRecord[] = [], rounds: readonly PartRound[] = []) =>
  parts.filter((part) => part.usedBy.length > 0 && rounds.some((round) => round.partId === part.id));

/** The start page sections in page order (adopted or kept ones are done, the walk's current one runs), then the parts with an open round. */
const sectionsOf = ({ page, walk, parts, partRounds }: ExplorerResults): ExplorerSection[] => [
  ...(page?.sections ?? []).map((section) => ({
    id: section.id,
    name: sectionLabelOf(page as StartPage, section),
    state: (walk && section.id in walk.done
      ? 'done'
      : walk?.current === section.id
        ? 'running'
        : 'open') as ExplorerNodeState,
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
}): ChangeReplies | null => {
  if (!walk.current) return { key: `${key}:startseite:done`, texts: page.replies, notes: [] };
  if (marked !== walk.current) return null;
  if (newest)
    return { key: `${key}:startseite:${walk.current}:${newest.number}`, texts: [KEEP_REPLY, ...newest.replies] };

  return { key: `${key}:startseite:${walk.current}`, texts: [KEEP_REPLY, ...page.replies] };
};

export type NoteKind = 'further' | 'none' | 'instead';

export type NoteChip = {
  id: NoteKind;
  chip: string;
  label: string;
  alternative: string | null;
  context: string;
  contextSection: string | null;
};

export type ChangeReplies = { key: string; texts: string[]; notes?: NoteChip[] };

export type PickedVariant = { round: number; id: string; label: string };

export const isChangeMode = (walk: PageWalk | null | undefined) => !!walk && walk.current === null;

const PAGE_CONTEXT = 'Startseite';

const nameOf = (section: PageSection) => section.name ?? ('type' in section ? SECTION_NAMES[section.type] : section.id);

const shownOf = ({
  section,
  alternative,
  replace,
}: {
  section: PageSection;
  alternative: SectionAlternative;
  replace: boolean;
}): PageSection =>
  'section' in alternative
    ? { id: section.id, ...alternative.section, why: alternative.why }
    : {
        id: section.id,
        type: alternative.type,
        layout: alternative.layout,
        content: alternative.content,
        why: section.why,
        ...(section.name === undefined ? {} : { name: section.name }),
        ...(replace ? { name: alternative.name } : {}),
      };

/** The section's name; a later section of the same name on a page gets the next free number (never its id) so the agent can tell them apart. */
export const sectionLabelOf = (page: StartPage, section: PageSection) => {
  const known = page.sections.some((candidate) => candidate.id === section.id);
  const sections = known ? page.sections : [...page.sections, section];
  const names = new Set(sections.map(nameOf));
  const labels: string[] = [];
  for (const candidate of sections) {
    const name = nameOf(candidate);
    let label = name;
    for (let number = 2; labels.includes(label); number++) {
      label = `${name} ${number}`;
      if (names.has(label)) label = name;
    }
    labels.push(label);
    if (candidate.id === section.id) return label;
  }

  return nameOf(section);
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

/** Whether a section can be selected right now: any section in change mode, only the current or a finished one during the page walk. */
export const sectionPickableOf = ({
  walk,
  page,
  id,
}: {
  walk: PageWalk | null | undefined;
  page: StartPage | null | undefined;
  id: string;
}) => {
  if (!walk || !page?.sections.some((section) => section.id === id)) return false;

  return isChangeMode(walk) || walk.current === id || id in walk.done;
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

export const replaceContextOf = (page: StartPage, section: PageSection) =>
  `${sectionContextOf(page, section)} › ersetzen`;

export const replaceWishOf = ({ page, section, wish }: { page: StartPage; section: PageSection; wish: string }) => ({
  text: `${sectionLabelOf(page, section)}: Durch etwas anderes ersetzen. Stattdessen: ${wish}`,
  context: replaceContextOf(page, section),
  contextSection: section.id,
});

export const sectionRoundsOf = (
  rounds: readonly SectionRound[],
  target: PageSection | { section: PageSection; page: StartPage },
) => {
  const { section, page } = 'section' in target ? target : { section: target, page: undefined };

  return rounds
    .filter((round) => round.section === section.id)
    .map((round) => ({
      number: round.number,
      note: '',
      replies: round.replies,
      title: page ? sectionLabelOf(page, section) : nameOf(section),
      plural: 'Alternativen',
      alternatives: round.alternatives.map((alternative: SectionAlternative) => {
        const shown = shownOf({ section, alternative, replace: round.replace });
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

/** The German name of a part: the name its record carries, else one from its kind and the slots that use it; never its id. */
export const partNameOf = (record: Pick<PartRecord, 'kind' | 'usedBy' | 'name'> | null | undefined) => {
  if (record?.name) return record.name;
  if (record?.kind === 'card') return 'Karte';
  if (record?.kind !== 'button') return 'Bauteil';
  const slots = record.usedBy.map((use) => use.slot);
  if (slots.length > 0 && slots.every((slot) => slot.endsWith('.secondary'))) return 'Zweitbutton';
  if (slots.length > 0 && slots.every((slot) => slot.startsWith('header.'))) return 'Kopfbutton';

  return 'Hauptbutton';
};

/** A part's rounds with each alternative laid on the page: only the sections that use the part, with the part's appearance replaced by the alternative's. */
export const partRoundsOf = (
  rounds: readonly PartRound[],
  { record, parts, page }: { record: PartRecord; parts: readonly PartRecord[]; page: StartPage },
) => {
  const users = new Set(record.usedBy.map((use) => use.sectionId));
  const sections = page.sections
    .filter((section) => users.has(section.id))
    .map((section) => ({ ...section, name: sectionLabelOf(page, section) }));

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
        page: { sections, replies: [] } satisfies StartPage,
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

type RoundTarget = { kind: 'section' | 'part'; targetId: string; number: number };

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
  texts: string[];
  rounds: readonly {
    number: number;
    replace: boolean;
    replies: string[];
    alternatives: readonly { name: string; recommended: boolean }[];
  }[];
};

const repliesOfTarget = (
  { replyKey, name, context, contextSection, texts, rounds }: ChangeTarget,
  selected: PickedVariant | null,
) => {
  const newest = rounds.at(-1);
  if (!newest) return { key: replyKey, texts, notes: [] } satisfies ChangeReplies;

  const none: NoteChip = {
    id: 'none',
    chip: 'Nichts davon',
    label: 'Was stört dich an allen?',
    alternative: null,
    context,
    contextSection,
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
      replyKey: `${key}:startseite:change:${section.id}`,
      name: sectionLabelOf(page, section),
      context: sectionContextOf(page, section),
      contextSection: section.id,
      texts: page.replies,
      rounds: rounds.filter((round) => round.section === section.id),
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
      replyKey: `${key}:startseite:change:part:${partId}`,
      name: partNameOf(parts.find((part) => part.id === partId)),
      context: `${PAGE_CONTEXT} › ${partNameOf(parts.find((part) => part.id === partId))}`,
      contextSection: null,
      texts: page.replies,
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

export type PartBase = 'sdk' | null;

export type PartTag = 'geerbt' | 'überschrieben';

export type BoardAppearance = { id: string; label: string; appearance: Record<string, string>; proposed: boolean };

export type BoardUse = { sectionId: string; section: string; count: number; countLabel: string };

export type BoardPreview = { sectionId: string; html: string; css: string };

export type BoardEntry = {
  id: string;
  name: string;
  kind: PartRecord['kind'];
  appearances: BoardAppearance[];
  pages: { name: string; total: number; sections: BoardUse[] }[];
  tag: PartTag | null;
  reason: string | null;
  preview: BoardPreview | null;
};

export const BOARD_STATES = ['default', 'hover', 'focus', 'disabled'] as const;

export type BoardState = (typeof BOARD_STATES)[number];

/** The states a part kind has: a card has no hover, focus or disabled look of its own. */
export const statesOf = (kind: PartRecord['kind']): readonly BoardState[] =>
  kind === 'button' ? BOARD_STATES : ['default'];

/** "geerbt" or "überschrieben" for a part of a product on the SDK base; without the base no tag. */
export const tagOf = (record: Pick<PartRecord, 'inherited'>, base: PartBase): PartTag | null =>
  base === 'sdk' ? (record.inherited ? 'geerbt' : 'überschrieben') : null;

const countLabelOf = (count: number) => (count > 1 ? ` ${count}×` : '');

const sectionNameOf = (page: StartPage, sectionId: string) => {
  const section = page.sections.find((candidate) => candidate.id === sectionId);

  return section ? sectionLabelOf(page, section) : SECTION_NAMES.hero;
};

const instancesOf = (section: PageSection | undefined, slot: string) => {
  const items = section && 'content' in section ? section.content['items'] : undefined;

  return slot === 'tile' && Array.isArray(items) ? items.length : 1;
};

const previewOf = (page: StartPage, use: readonly { sectionId: string }[]): BoardPreview | null => {
  for (const { sectionId } of use) {
    const section = page.sections.find((candidate) => candidate.id === sectionId);
    if (section && !('type' in section)) return { sectionId, html: section.html, css: section.css };
  }

  return null;
};

/** The parts a page really uses, each with its appearances (current, then proposals of an open round), usage per section and tag; a part no section uses has no entry. */
export const boardOf = ({
  parts,
  partRounds,
  page,
  base,
}: {
  parts: readonly PartRecord[];
  partRounds: readonly PartRound[];
  page: StartPage | null;
  base: PartBase;
}): BoardEntry[] =>
  !page
    ? []
    : parts
        .filter((part) => part.usedBy.length > 0)
        .map((part) => {
          const sections = [...new Set(part.usedBy.map((use) => use.sectionId))].map((sectionId) => {
            const count = part.usedBy
              .filter((use) => use.sectionId === sectionId)
              .reduce(
                (sum, use) =>
                  sum +
                  instancesOf(
                    page.sections.find((section) => section.id === sectionId),
                    use.slot,
                  ),
                0,
              );

            return { sectionId, section: sectionNameOf(page, sectionId), count, countLabel: countLabelOf(count) };
          });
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
            pages: [{ name: 'Startseite', total: sections.reduce((sum, use) => sum + use.count, 0), sections }],
            tag: tagOf(part, base),
            reason: base === 'sdk' && !part.inherited ? (part.reason ?? null) : null,
            preview: previewOf(page, part.usedBy),
          };
        });
