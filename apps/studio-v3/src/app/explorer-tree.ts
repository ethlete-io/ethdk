// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type { GuideStep, PageSectionType, PageWalk, SectionRound, StartPage, StartState } from './studio-bridge';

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
