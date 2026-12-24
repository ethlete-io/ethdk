import { FONTS } from './fonts';
import { SectionView } from './section-stack';
import { InputDefinition, InputUse, InputValue } from './component-inputs';
import { FreePageFiles } from './free-page';
import { DOCUMENT, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ColorTheme, defineRootProvider, SurfaceTheme, toInjectFn } from '@ethlete/core';
import {
  catchError,
  concat,
  defer,
  EMPTY,
  filter,
  forkJoin,
  from,
  map,
  merge,
  mergeMap,
  Observable,
  ObservableInput,
  of,
  scan,
  share,
  Subject,
  switchMap,
  take,
  tap,
} from 'rxjs';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FrameError } from './canvas-messages';
import { withDeliveredLines, withHistory, withNoted, withoutActivityLines, withoutOpenQuestions } from './chat-items';
import { unwrapIpcErrors } from './ipc-error';
import { zoomKeyOf } from './view-key';

export type GuideStep =
  'start' | 'fragen' | 'richtung' | 'logo' | 'farben' | 'schrift' | 'abstaende' | 'icons' | 'startseite';

export const GUIDE_STEPS: { id: GuideStep; name: string }[] = [
  { id: 'start', name: 'Start' },
  { id: 'fragen', name: 'Ein paar Fragen' },
  { id: 'richtung', name: 'Richtung' },
  { id: 'logo', name: 'Logo' },
  { id: 'farben', name: 'Farben' },
  { id: 'schrift', name: 'Schrift' },
  { id: 'abstaende', name: 'Abstände' },
  { id: 'icons', name: 'Icons' },
  { id: 'startseite', name: 'Startseite' },
];

const laterStepOf = (a: GuideStep, b: GuideStep | null) =>
  b && GUIDE_STEPS.findIndex((step) => step.id === b) > GUIDE_STEPS.findIndex((step) => step.id === a) ? b : a;

export const UNSURE_ID = 'unsure';

export type Product = { id: string; name: string; step: GuideStep | null };

export type ViewZoom = { scale: number; tx: number; ty: number };

type ViewState = {
  productId: string | null;
  steps: Record<string, GuideStep>;
  zooms: Record<string, ViewZoom>;
  sections: Record<string, Record<string, SectionView>>;
};

type ViewChange = {
  productId: string | null;
  step?: GuideStep;
  pageId?: string | null;
  zoom?: ViewZoom;
  sections?: Record<string, SectionView>;
};

type ProjectInfo = { path: string; name: string; products: Product[]; view: ViewState };

export type Question = {
  id: string;
  text: string;
  options: { id: string; label: string }[];
  recommended: string[];
  why: string;
  choice: 'single' | 'multiple';
  freeText: boolean;
};

type QuestionSet = { step: GuideStep; questions: Question[]; picturesFor?: string };

export type Answers = Record<string, string[]>;

export type DirectionFont = (typeof FONTS)[number]['family'];

export type Direction = {
  id: string;
  name: string;
  why: string;
  recommended: boolean;
  colors: { primary: string; background: string; text: string };
  fonts: { heading: DirectionFont; body: DirectionFont };
  radius: number;
  sample: { brand: string };
};

type DirectionRound = { number: number; note: string; replies: string[]; directions: Direction[] };

export type AdoptedDirection = Direction & { round: number };

export type FlatPaletteColors = {
  primary: string;
  accent: string;
  background: string;
  surface: string;
  border: string;
  text: string;
  textMuted: string;
  success: string;
  warning: string;
  danger: string;
  material?: PaletteMaterial;
};

export type PaletteColors =
  (FlatPaletteColors & { themes?: never }) | (Partial<FlatPaletteColors> & { themes: ProductThemes });

/** SDK themes under names of the product, which are not the ones Studio registers. */
export type ProductThemes = {
  surfaceThemes: (Omit<SurfaceTheme, 'name'> & { name: string })[];
  colorThemes: ColorTheme[];
};

/** How surfaces over pictures look: `alpha` of the surface colour (1 = opaque), backdrop `blur` in px, `edge` alpha of the light edge. */
type PaletteMaterial = { alpha: number; blur: number; edge: number };

export type Palette = { id: string; name: string; why: string; recommended: boolean; colors: FlatPaletteColors };

/** An option of a round that the agent still draws. */
type Drawn = { inWork?: boolean };

type PaletteRound = { number: number; note: string; replies: string[]; palettes: (Palette & Drawn)[] };

type AdoptedPalette = Omit<Palette, 'colors'> & { round: number; colors: PaletteColors };

export type TypeFace = { font: string; fallback: string; weight: number };

export type Pairing = {
  id: string;
  name: string;
  why: string;
  recommended: boolean;
  heading: TypeFace;
  body: TypeFace;
};

type PairingRound = { number: number; note: string; replies: string[]; pairings: (Pairing & Drawn)[] };

type AdoptedPairing = Pairing & { round: number };

type SpacingRadius = { sm: number; md: number; lg: number };

export type SpacingScale = {
  id: string;
  name: string;
  why: string;
  recommended: boolean;
  base: number;
  steps: number[];
  radius: SpacingRadius;
};

type ScaleRound = { number: number; note: string; replies: string[]; scales: (SpacingScale & Drawn)[] };

type AdoptedScale = SpacingScale & { round: number };

type IconChoice = {
  id: string;
  set: string;
  svgKey: string;
  name: string;
  style: string;
  licence: string;
  why: string;
  recommended: boolean;
};

type IconRound = { number: number; note: string; replies: string[]; sets: IconChoice[] };

type AdoptedIcons = {
  round: number;
  id: string;
  set: string;
  svgKey: string;
  name: string;
  style: string;
  licence: string;
  icons: string[];
};

type IconSvgs = Record<string, Record<string, string>>;

export type SiteIcons = { svgs: Record<string, string> };

type LogoChoice = { id: string; name: string; why: string; recommended: boolean; inWork?: boolean };

type LogoRound = { number: number; note: string; replies: string[]; logos: LogoChoice[] };

type AdoptedLogo = LogoChoice & { round: number; file: string };

type FreeSectionBody = { name: string; purpose: string; html: string; css: string };

export type PageSection = FreeSectionBody & {
  id: string;
  why: string;
  /** Set on a free page section that declares `data-only`: the one device it exists on. */
  only?: 'phone' | 'desktop';
};

type SdkInput = { name: string } & ({ value: unknown; isDefault?: boolean } | { expression: string });

export type ComponentPlace = {
  section: string;
  component: string | null;
  path: { file: string; offset: number }[];
  /** The paths of the elements that open the templates the place stands in, the nearest first: what the page shows while they are closed. */
  openers?: { file: string; offset: number }[][];
  only: 'desktop' | 'phone' | null;
  count: number | null;
};

export type ComponentPlaceGroup = [
  section: string,
  hosts: [offset: number, directory: string][],
  offsets: number[],
  count?: ComponentPlace['count'],
  only?: ComponentPlace['only'],
];

export type SdkPartPlace = ComponentPlace & {
  kind: string;
  inputs: SdkInput[];
  markup?: string;
};

export type StartPage = {
  name?: string;
  sections: PageSection[];
  /** The html and css of the page as written; its `sections` then hold only `id`, `name` and `only`. */
  free?: FreePageFiles;
  /** Set on a page drawn as an Angular component: its `page.component.ts` path and the custom elements its template uses that no SDK part matches; `error` when its template does not parse. */
  /** `pageId` names the page whose links are marked when the file lies in the folder of another page. */
  /** `dataSets` are the own data sets of a page round variant: its frames draw them in place of the product's sets with the same id. */
  component?: {
    file: string;
    unknownElements: string[];
    error?: string;
    pageId?: string;
    dataSets?: Omit<ProductDataSet, 'uses'>[];
  };
  /** Set on a free page stored as Angular Bausteine under `elements/` and `components/`. */
  split?: boolean;
  /** On a split page: whether each section, by id, can trade places with the one above and the one below it. */
  moves?: Record<string, { up: boolean; down: boolean }>;
  /** Set on the page of a frame that shows one component alone: the attribute that places it, or the paths of its places, of which the first the page draws shows. */
  alone?: string | SdkPartPlace['path'][];
  /** Set beside the paths of `alone`: the key the frame answers with, and the inputs whose rendered values it reads. */
  aloneUse?: { key: string; inputs: readonly string[] };
  /** The place whose component stands alone, and the values tried out on it by input. */
  trial?: {
    use: Pick<InputUse, 'sectionId' | 'component'> | null;
    values: Record<string, InputValue>;
  };
  /** Set on the page of a section alternative of a split page: the id of the section its frame is cropped to. */
  crop?: string;
  /** The components of a split page's product: how often each is used, on which pages and in which elements. */
  components?: {
    id: string;
    name: string;
    uses: number;
    pages: string[];
    elements: string[];
    places?: ComponentPlaceGroup[];
    /** Whether it stands on the page outside of any other component. */
    isPlaced: boolean;
    /** The ids of the components it stands in. */
    within: string[];
    inputFields?: InputDefinition[];
    inputUses?: InputUse[];
    /** The attribute that places the component alone on each device; null on a device no use of it shows on. */
    alone: Record<'desktop' | 'phone', string | null>;
    /** The one device the component exists on, when it exists on one only. */
    only?: 'phone' | 'desktop';
  }[];
  sdkParts?: { id: string; name: string; places: SdkPartPlace[] }[];
};

type LayoutVariant = {
  id: string;
  name: string;
  why: string;
  recommended: boolean;
  layout: string | null;
  page: StartPage | null;
  /** Set while Studio's check of the round has an open finding: shown marked "in Arbeit", every action refused. */
  inWork?: boolean;
  /** Set while the variant is still being drawn: its frames show this state text in place of the page. */
  drawing?: string;
};

type LayoutRound = { number: number; note: string; replies: string[]; name?: string; variants: LayoutVariant[] };

export type SectionAlternative = {
  id: string;
  name: string;
  why: string;
  recommended: boolean;
  /** Of a split page only `name`, and `id` of a new section: `component` then shows it. */
  section: FreeSectionBody & {
    id?: string;
    /** Set on a new section: the id of the section it follows, null at the start of the page. */
    after?: string | null;
    /** Set on a new section Studio can draw: the id of the section right above it on the page, null when there is none. */
    standsAfter?: string | null;
  };
  /** Set on an alternative of a split page: the page drawn with the alternative in the section's place. */
  component?: StartPage['component'];
  /** Set on an alternative of a split page whose files Studio cannot read: `component.error` says why. */
  unreadable?: boolean;
  /** Set while Studio's check of the round has an open finding: shown marked "in Arbeit", every action refused. */
  inWork?: boolean;
  /** Set while the alternative is still being drawn: its frame shows this state text in place of the page. */
  drawing?: string;
};

export type SectionRound = {
  section: string;
  replace: boolean;
  after?: boolean;
  /** Set on a round that changes a component: `section` is then the id of the component. */
  component?: boolean;
  number: number;
  note: string;
  replies: string[];
  alternatives: SectionAlternative[];
  /** Set on a pending round as long as the agent has not said whether it is one or a direct change. */
  open?: boolean;
};

/** A section or component the agent changes directly. */
export type ChangingTarget = { id: string; component: boolean };

type ImageUse = { pageId: string; pageName: string; sectionId: string; section: string; count: number };

export type ProductImage = {
  id: string;
  purpose?: string;
  aspect?: string;
  label: string;
  fit?: 'contain';
  file: string | null;
  uses: ImageUse[];
};

type DataUse = { pageId: string; pageName: string; sectionId: string; section: string };

export type DataRow = Record<string, string>;

export type ProductDataSet = {
  id: string;
  name: string;
  source: string;
  fields: Record<string, string>;
  rows: DataRow[];
  uses: DataUse[];
};

export type PageEntry = { id: string; name: string; page: StartPage | null };

/** The new ids of the parts one naming of a split page renamed, by the part's old key (`components/<id>`). */
type Renames = Record<string, string>;

export type StartState = {
  step: GuideStep | null;
  rounds: DirectionRound[];
  colorRounds: PaletteRound[];
  typographyRounds: PairingRound[];
  spacingRounds: ScaleRound[];
  iconRounds: IconRound[];
  logoRounds: LogoRound[];
  /** The namings of the product's split page since Studio runs, oldest first. */
  renames?: Renames[];
  layoutRounds: LayoutRound[];
  adopted: AdoptedDirection | null;
  colors: AdoptedPalette | null;
  typography: AdoptedPairing | null;
  spacing: AdoptedScale | null;
  icons: AdoptedIcons | null;
  iconSvgs: IconSvgs;
  logo: AdoptedLogo | null;
  logoSvgs: Record<string, string>;
  page: StartPage | null;
  pageId: string | null;
  pages: PageEntry[];
  missingPages: string[];
  principles: string[];
  sectionRounds: SectionRound[];
  changing?: ChangingTarget[];
  base: 'sdk' | null;
  images: ProductImage[];
  imageUrls: Record<string, string>;
  designImageUrls: Record<string, string>;
  /** The address of each picture kept with the chat, by its `file` on the message. */
  pastedUrls: Record<string, string>;
  dataSets: ProductDataSet[];
  dataRows: Record<string, DataRow[]>;
  settled: { kind: 'section' | 'new' | 'component'; targetId: string; number: number }[];
  comments: StudioComment[];
  adoptedUpTo: Partial<Record<GuideStep, number>>;
  undoId?: string | null;
};

type CommentDraft = {
  step: GuideStep;
  round: number | null;
  adoptedRound: number | null;
  device: 'desktop' | 'phone' | null;
  option: string;
  optionName: string;
  section: string | null;
  x: number;
  y: number;
  text: string;
  pageId?: string;
  componentId?: string;
  sdk?: { part: string; sections: string[] };
  sectionId?: string;
  sectionY?: number;
  newSection?: boolean;
  width?: number;
};

export type StudioComment = CommentDraft & {
  id: string;
  createdAt: string | null;
  sentAt: string | null;
  afterRound: number | null;
  afterPageRound?: number;
};

type AdoptRequest = {
  step: GuideStep;
  round: number;
  id: string;
  section?: string;
  after?: boolean;
  component?: boolean;
  text: string;
  pageId?: string;
};

/** A picture or a text file (`isText`) on a message; `file` is its place in the product, absent until it is stored. A `pasted` one stays with the chat. */
export type ChatPicture = { name: string; file?: string; pasted?: boolean; isText?: boolean; stills?: string[] };

type PickedPicture = { path: string; name: string; pasted?: boolean; isText?: boolean };

export const pastedFileOf = (name: string) => `start/pictures/${name}`;

type PickedPictures = { pictures: PickedPicture[]; refused: string | null };

export type ChatItem =
  | {
      kind: 'user';
      id: string;
      text: string;
      waits?: boolean;
      about?: string;
      comments?: StudioComment[];
      pictures?: ChatPicture[];
      /** Sent while given files still arrive; it leaves with them. */
      held?: boolean;
    }
  | { kind: 'agent' | 'error' | 'thinking'; id: string; text: string }
  | { kind: 'event'; id: string; text: string; changeId?: string }
  | {
      kind: 'questions';
      id: string;
      set: QuestionSet;
      answered: Answers | null;
      next?: boolean;
      pictures?: ChatPicture[];
    };

type RoundVariantStatus = {
  id: string;
  name: string;
  why: string;
  state: string;
  usage: string;
  steps: string[];
  error: string | null;
};

type RoundStatus = { variants: RoundVariantStatus[] };

export type Chat = {
  key: string;
  productId: string | null;
  step: GuideStep;
  busy: boolean;
  status: string | null;
  round: RoundStatus | null;
  /** Whether `items` holds the history of the product; a line of a running agent can come before it. */
  historyRead: boolean;
  stateRead: boolean;
  items: ChatItem[];
  /** The pictures that go along with the next message, and the line that names what was left out. */
  picked: PickedPictures;
  /** The reads of given files that still run; a message sent meanwhile waits for them. */
  arriving: string[];
  rounds: DirectionRound[];
  colorRounds: PaletteRound[];
  typographyRounds: PairingRound[];
  spacingRounds: ScaleRound[];
  iconRounds: IconRound[];
  logoRounds: LogoRound[];
  renames: Renames[];
  layoutRounds: LayoutRound[];
  adopted: AdoptedDirection | null;
  colors: AdoptedPalette | null;
  typography: AdoptedPairing | null;
  spacing: AdoptedScale | null;
  icons: AdoptedIcons | null;
  iconSvgs: IconSvgs;
  logo: AdoptedLogo | null;
  logoSvgs: Record<string, string>;
  page: StartPage | null;
  pageId: string | null;
  pages: PageEntry[];
  missingPages: string[];
  principles: string[];
  sectionRounds: SectionRound[];
  changing?: ChangingTarget[];
  base: 'sdk' | null;
  images: ProductImage[];
  imageUrls: Record<string, string>;
  designImageUrls: Record<string, string>;
  /** The address of each picture kept with the chat, by its `file` on the message. */
  pastedUrls: Record<string, string>;
  dataSets: ProductDataSet[];
  dataRows: Record<string, DataRow[]>;
  settled: { kind: 'section' | 'new' | 'component'; targetId: string; number: number }[];
  comments: StudioComment[];
  adoptedUpTo: Partial<Record<GuideStep, number>>;
  undoId: string | null;
};

type StudioEvent =
  | { type: 'project'; project: ProjectInfo | null }
  | { key: string; type: 'text'; id: string; text: string }
  | { key: string; type: 'history'; items: ChatItem[] }
  | { key: string; type: 'busy'; busy: boolean }
  | { key: string; type: 'settled' }
  | { key: string; type: 'delivered'; ids: string[] }
  | { key: string; type: 'pictures-stored'; messageId: string; pictures: ChatPicture[] }
  | { key: string; type: 'status'; text: string; round?: RoundStatus }
  | { key: string; type: 'thinking-finished'; id: string; text: string }
  | { key: string; type: 'error'; text: string }
  | { key: string; type: 'noted'; text: string; changeId?: string }
  | { key: string; type: 'product'; productId: string }
  | { key: string; type: 'questions'; set: QuestionSet; next?: boolean }
  | ({ key: string; type: 'start' } & StartState);

export type AgentSettings = {
  cli: 'claude' | 'codex';
  model?: string;
  codexModel?: string;
  claudeConfigDir?: string;
  claudeEffort?: string;
  codexEffort?: string;
};

type AgentOptions = {
  model?: string;
  models: { name: string; effort?: string }[];
  efforts: string[];
};

export type AgentSettingsView = {
  settings: AgentSettings;
  claude: AgentOptions & { configDir: string };
  codex: AgentOptions & { effort?: string };
};

type SectionRequest = { key: string; productId: string; section: string; pageId: string | null };

type StudioApi = {
  canvasUrl: string;
  project: () => Promise<ProjectInfo | null>;
  openProject: () => Promise<ProjectInfo | null>;
  openInEditor: () => Promise<void>;
  startChat: (request: { key: string; base: 'sdk' | null }) => Promise<void>;
  send: (request: {
    key: string;
    productId: string | null;
    text: string;
    step: GuideStep | null;
    lead: string | null;
    about: string | null;
    context: string | null;
    openRound: string | null;
    contextSection: string | null;
    contextComponent: string | null;
    renamesSeen: number;
    frameErrors: FrameError[];
    commentIds: string[];
    picked: PickedPicture[];
    messageId: string;
  }) => Promise<void>;
  answer: (request: {
    key: string;
    productId: string | null;
    answers: Answers;
    text: string;
    picked: PickedPicture[];
    messageId: string;
  }) => Promise<void>;
  answerNextPage: (request: { key: string; productId: string; answers: Answers }) => Promise<void>;
  agentSettings: (claudeConfigDir?: string) => Promise<AgentSettingsView>;
  setAgentSettings: (settings: AgentSettings) => Promise<AgentSettings>;
  rememberView: (change: ViewChange) => Promise<void>;
  watchProduct: (request: { key: string; productId: string }) => Promise<void>;
  adopt: (request: { key: string; productId: string } & AdoptRequest) => Promise<void>;
  showPage: (request: { key: string; productId: string; pageId: string }) => Promise<void>;
  moveSection: (request: SectionRequest & { delta: -1 | 1; text: string }) => Promise<void>;
  dropSection: (request: SectionRequest & { text: string }) => Promise<void>;
  undoChange: (request: { key: string; productId: string; id: string }) => Promise<void>;
  addComment: (request: {
    key: string;
    productId: string;
    comment: CommentDraft;
    renamesSeen: number;
  }) => Promise<void>;
  updateComment: (request: { key: string; productId: string; id: string; text: string }) => Promise<void>;
  deleteComment: (request: { key: string; productId: string; id: string }) => Promise<void>;
  swapImage: (request: {
    key: string;
    productId: string;
    id: string;
    name: string;
    bytes: Uint8Array;
  }) => Promise<void>;
  /** The path of a dropped file or folder; empty when it is not on this disk. */
  picturePath: (file: File) => string;
  /** The paths picked in the dialog; empty when it is cancelled. */
  pickPictures: () => Promise<string[]>;
  /** Holds the place of message `messageId` among all that goes to the agent, until it is sent or let go. */
  holdPlace: (request: { key: string; messageId: string }) => Promise<void>;
  letPlaceGo: (request: { key: string; messageId: string }) => Promise<void>;
  readPictures: (paths: string[]) => Promise<PickedPictures>;
  /** Holds pictures that have no path of their own; `bytes` is null for one that cannot be read. */
  holdPictures: (files: { name: string; bytes: Uint8Array | null }[]) => Promise<PickedPictures>;
  setDataRows: (request: { key: string; productId: string; id: string; rows: DataRow[] }) => Promise<void>;
  removePrinciple: (request: { key: string; productId: string; text: string }) => Promise<void>;
  onEvent: (listener: (event: StudioEvent) => void) => () => void;
};

type Action =
  | StudioEvent
  | { key: string; type: 'open'; productId: string | null; step: GuideStep }
  | {
      key: string;
      type: 'sent';
      kind: 'user' | 'event';
      text: string;
      about?: string | null;
      comments?: StudioComment[];
      settles?: boolean;
      id?: string;
      held?: boolean;
    }
  | { key: string; type: 'pictures-arriving'; id: string }
  | { key: string; type: 'pictures-arrived'; id: string }
  | { key: string; type: 'pictures-picked'; id: string; picked: PickedPictures }
  | { key: string; type: 'pictures-taken'; messageId: string; taken: PickedPicture[]; held: boolean }
  | { key: string; type: 'pictures-dropped' }
  | { key: string; type: 'pasted-dropped'; path: string }
  | { key: string; type: 'pasted-shown'; urls: Record<string, string> }
  | { key: string; type: 'answered'; itemId: string; answers: Answers; held: boolean }
  | { key: string; type: 'next-page-answered'; itemId: string; answers: Answers };

type State = { project: ProjectInfo | null; loaded: boolean; chats: Record<string, Chat> };

const INITIAL: State = { project: null, loaded: false, chats: {} };

let localId = 0;

const nextId = () => `local-${++localId}`;

const upsert = (items: ChatItem[], item: ChatItem) => {
  const index = items.findIndex((candidate) => candidate.id === item.id);

  return index === -1 ? [...items, item] : items.map((candidate, at) => (at === index ? item : candidate));
};

const sameSet = (a: QuestionSet, b: QuestionSet) => JSON.stringify(a) === JSON.stringify(b);

const withoutNextPages = (items: ChatItem[]) =>
  items.filter((item) => !(item.kind === 'questions' && item.next && !item.answered));

const NO_PICTURES: PickedPictures = { pictures: [], refused: null };

const withPicked = (current: PickedPictures, { pictures, refused }: PickedPictures): PickedPictures => {
  const known = new Set(current.pictures.map(({ path }) => path));

  return { pictures: [...current.pictures, ...pictures.filter(({ path }) => !known.has(path))], refused };
};

const withStoredPictures = (items: ChatItem[], { id, pictures }: { id: string; pictures: ChatPicture[] }) =>
  items.flatMap((item) => {
    if (item.id !== id) return [item];
    if (item.kind === 'questions') return [{ ...item, pictures }];
    if (item.kind !== 'user') return [item];

    return pictures.length || item.text || item.comments?.length ? [{ ...item, pictures }] : [];
  });

/** The comments that already belong to a message which waits for its files. */
export const heldCommentIdsOf = (items: ChatItem[]) =>
  new Set(
    items.flatMap((item) => (item.kind === 'user' && item.held ? (item.comments ?? []).map(({ id }) => id) : [])),
  );

const withTakenPictures = (
  items: ChatItem[],
  { messageId, taken, held }: { messageId: string; taken: PickedPicture[]; held: boolean },
) => {
  const pictures = taken.map(({ name, pasted, isText }): ChatPicture =>
    pasted ? { name, pasted, file: pastedFileOf(name) } : isText ? { name, isText } : { name },
  );

  return items.flatMap((item) => {
    if (item.id !== messageId || item.kind !== 'user') return [item];
    if (held && !pictures.length && !item.text && !item.comments?.length) return [];

    return [{ ...item, held: false, ...(pictures.length ? { pictures } : {}) }];
  });
};

/** Whether a picked picture goes with the next message: one for the product waits until the chat has a product. */
export const goesAlong = (chat: Pick<Chat, 'productId'>, picture: PickedPicture) =>
  !!chat.productId || !!picture.pasted;

const withWork = (chat: Chat): Chat => (chat.busy ? chat : { ...chat, busy: true, status: null, round: null });

const chatReduce = (chat: Chat, action: Action): Chat => {
  switch (action.type) {
    case 'text':
      return { ...chat, items: upsert(chat.items, { kind: 'agent', id: action.id, text: action.text }) };
    case 'history':
      return chat.historyRead
        ? chat
        : { ...chat, historyRead: true, items: withHistory(chat.items, withoutActivityLines(action.items)) };
    case 'busy':
      return {
        ...chat,
        busy: action.busy,
        status: null,
        round: null,
        items: action.busy ? chat.items : withoutActivityLines(chat.items),
      };
    case 'delivered':
      return { ...chat, items: withDeliveredLines(chat.items, action.ids) };
    case 'settled':
      return { ...chat, items: withoutOpenQuestions(chat.items) };
    case 'status':
      return chat.busy ? { ...chat, status: action.text, round: action.round ?? null } : chat;
    case 'thinking-finished':
      return { ...chat, items: upsert(chat.items, { kind: 'thinking', id: action.id, text: action.text }) };
    case 'error':
      return { ...chat, items: [...chat.items, { kind: 'error', id: nextId(), text: action.text }] };
    case 'product':
      return { ...chat, productId: action.productId };
    case 'questions':
      if (chat.items.some((item) => item.kind === 'questions' && !item.answered && sameSet(item.set, action.set))) {
        return chat;
      }

      return {
        ...chat,
        step: laterStepOf(chat.step, action.set.step),
        items: action.set.questions.length
          ? [...chat.items, { kind: 'questions', id: nextId(), set: action.set, answered: null, next: action.next }]
          : chat.items,
      };
    case 'start':
      return {
        ...chat,
        stateRead: true,
        step: laterStepOf(chat.step, action.step),
        rounds: action.rounds,
        colorRounds: action.colorRounds,
        typographyRounds: action.typographyRounds,
        spacingRounds: action.spacingRounds,
        iconRounds: action.iconRounds,
        adopted: action.adopted,
        colors: action.colors,
        typography: action.typography,
        spacing: action.spacing,
        icons: action.icons,
        iconSvgs: action.iconSvgs,
        logoRounds: action.logoRounds,
        layoutRounds: action.layoutRounds ?? [],
        renames: action.renames ?? [],
        logo: action.logo,
        logoSvgs: action.logoSvgs,
        page: action.page ?? null,
        pageId: action.pageId ?? null,
        pages: action.pages ?? [],
        missingPages: action.missingPages ?? [],
        principles: action.principles ?? [],
        sectionRounds: action.sectionRounds ?? [],
        changing: action.changing ?? [],
        base: action.base ?? null,
        images: action.images ?? [],
        imageUrls: action.imageUrls ?? {},
        designImageUrls: action.designImageUrls ?? {},
        pastedUrls: { ...chat.pastedUrls, ...action.pastedUrls },
        dataSets: action.dataSets ?? [],
        dataRows: action.dataRows ?? {},
        settled: action.settled ?? [],
        comments: action.comments,
        adoptedUpTo: action.adoptedUpTo ?? {},
        undoId: action.undoId ?? null,
      };
    case 'pictures-arriving':
      return { ...chat, arriving: [...chat.arriving, action.id] };
    case 'pictures-arrived':
      return { ...chat, arriving: chat.arriving.filter((id) => id !== action.id) };
    case 'pictures-picked':
      return chat.arriving.includes(action.id) ? { ...chat, picked: withPicked(chat.picked, action.picked) } : chat;
    case 'pictures-taken':
      return {
        ...(action.held ? withWork(chat) : chat),
        picked: {
          pictures: chat.picked.pictures.filter((picture) => !action.taken.includes(picture)),
          refused: action.taken.length && !action.held ? null : chat.picked.refused,
        },
        items: withTakenPictures(chat.items, action),
      };
    case 'pictures-dropped':
      return {
        ...chat,
        arriving: [],
        picked: { pictures: chat.picked.pictures.filter(({ pasted }) => pasted), refused: null },
      };
    case 'pasted-dropped':
      return {
        ...chat,
        picked: { ...chat.picked, pictures: chat.picked.pictures.filter(({ path }) => path !== action.path) },
      };
    case 'pasted-shown':
      return { ...chat, pastedUrls: { ...chat.pastedUrls, ...action.urls } };
    case 'pictures-stored':
      return { ...chat, items: withStoredPictures(chat.items, { id: action.messageId, pictures: action.pictures }) };
    case 'sent':
      return {
        ...(action.held ? chat : withWork(chat)),
        items: [
          ...(action.settles
            ? withoutOpenQuestions(chat.items)
            : action.kind === 'user'
              ? withoutNextPages(chat.items)
              : chat.items),
          action.kind === 'user'
            ? {
                kind: 'user',
                id: action.id ?? nextId(),
                text: action.text,
                ...(action.about ? { about: action.about } : {}),
                ...(action.comments?.length ? { comments: action.comments } : {}),
                ...(action.held ? { held: true } : {}),
              }
            : { kind: action.kind, id: nextId(), text: action.text },
        ],
      };
    case 'noted':
      return withNoted(chat, { kind: 'event', id: nextId(), text: action.text, changeId: action.changeId });
    case 'next-page-answered':
      return {
        ...chat,
        items: chat.items.map((item) =>
          item.id === action.itemId && item.kind === 'questions' ? { ...item, answered: action.answers } : item,
        ),
      };
    case 'answered':
      return {
        ...(action.held ? chat : withWork(chat)),
        items: chat.items.map((item) =>
          item.id === action.itemId && item.kind === 'questions' ? { ...item, answered: action.answers } : item,
        ),
      };
    default:
      return chat;
  }
};

const reduce = (state: State, action: Action): State => {
  if (action.type === 'project') {
    const sameProject = action.project?.path === state.project?.path;

    return { project: action.project, loaded: true, chats: sameProject ? state.chats : {} };
  }

  const current = state.chats[action.key];
  if (action.type === 'open') {
    if (current) return state;
    const chat: Chat = {
      key: action.key,
      productId: action.productId,
      step: action.step,
      busy: false,
      status: null,
      round: null,
      historyRead: action.productId === null,
      stateRead: action.productId === null,
      items: [],
      picked: NO_PICTURES,
      arriving: [],
      rounds: [],
      colorRounds: [],
      typographyRounds: [],
      spacingRounds: [],
      iconRounds: [],
      adopted: null,
      colors: null,
      typography: null,
      spacing: null,
      icons: null,
      iconSvgs: {},
      logoRounds: [],
      layoutRounds: [],
      renames: [],
      logo: null,
      logoSvgs: {},
      page: null,
      pageId: null,
      pages: [],
      missingPages: [],
      principles: [],
      sectionRounds: [],
      base: null,
      images: [],
      imageUrls: {},
      designImageUrls: {},
      pastedUrls: {},
      dataSets: [],
      dataRows: {},
      settled: [],
      comments: [],
      adoptedUpTo: {},
      undoId: null,
    };

    return { ...state, chats: { ...state.chats, [action.key]: chat } };
  }
  if (!current) return state;

  return { ...state, chats: { ...state.chats, [action.key]: chatReduce(current, action) } };
};

const errorOf = (key: string, error: unknown): Action => ({
  key,
  type: 'error',
  text: error instanceof Error ? error.message : String(error),
});

class StudioBridge {
  private document = inject(DOCUMENT);
  private api = (() => {
    const exposed = (this.document.defaultView as (Window & { studioV3?: StudioApi }) | null)?.studioV3;
    return exposed ? unwrapIpcErrors(exposed) : null;
  })();
  private requests$ = new Subject<Observable<Action>>();
  private local$ = new Subject<Action>();
  private arrived$ = new Subject<string>();
  private view: ViewState | null = null;

  public readonly available = this.api !== null;
  public readonly canvasUrl = this.api?.canvasUrl ?? 'canvas.html';

  private events$: Observable<StudioEvent> = this.api
    ? new Observable<StudioEvent>((subscriber) => this.api?.onEvent((event) => subscriber.next(event))).pipe(share())
    : EMPTY;

  private state = toSignal(
    merge(
      this.events$,
      this.local$,
      this.requests$.pipe(mergeMap((request) => request)),
      this.api ? this.projectRequest(this.api.project()) : of<Action>({ type: 'project', project: null }),
    ).pipe(scan(reduce, INITIAL)),
    { initialValue: INITIAL },
  );

  public project() {
    return this.state().project;
  }

  public loaded() {
    return this.state().loaded;
  }

  public chats() {
    return this.state().chats;
  }

  public openProject() {
    if (this.api) this.requests$.next(this.projectRequest(this.api.openProject()));
  }

  public openInEditor() {
    return this.api?.openInEditor() ?? Promise.resolve();
  }

  public startProduct(base: 'sdk' | null) {
    const key = `new-${Date.now()}`;
    this.local$.next({ key, type: 'open', productId: null, step: 'start' });
    this.call(key, (api) => api.startChat({ key, base }));

    return key;
  }

  public openProduct(product: Product) {
    const step = laterStepOf(product.step ?? 'start', this.view?.steps[product.id] ?? null);
    this.local$.next({ key: product.id, type: 'open', productId: product.id, step });
    this.call(product.id, (api) => api.watchProduct({ key: product.id, productId: product.id }));
  }

  public agentSettings(claudeConfigDir?: string) {
    return this.api?.agentSettings(claudeConfigDir) ?? Promise.resolve(null);
  }

  public saveAgentSettings(settings: AgentSettings) {
    return this.api?.setAgentSettings(settings) ?? Promise.resolve(settings);
  }

  public remembered() {
    return this.view;
  }

  public remember(change: ViewChange) {
    const view = this.view;
    if (view) {
      const { productId, step, pageId, zoom, sections } = change;
      this.view = {
        productId,
        steps: productId && step ? { ...view.steps, [productId]: step } : view.steps,
        zooms:
          productId && step && zoom ? { ...view.zooms, [zoomKeyOf({ productId, step, pageId })]: zoom } : view.zooms,
        sections: productId && sections ? { ...view.sections, [productId]: sections } : view.sections,
      };
    }
    void this.api?.rememberView(change).catch(() => undefined);
  }

  public adopt(chat: Chat, request: AdoptRequest) {
    const productId = chat.productId;
    if (!productId) return;

    this.local$.next({ key: chat.key, type: 'busy', busy: true });
    this.call(chat.key, (api) =>
      api.adopt({ key: chat.key, productId, ...(chat.pageId ? { pageId: chat.pageId } : {}), ...request }),
    );
  }

  public moveSection(chat: Chat, request: { section: string; delta: -1 | 1; text: string }) {
    const productId = chat.productId;
    if (!productId) return;

    this.call(chat.key, (api) => api.moveSection({ key: chat.key, productId, pageId: chat.pageId, ...request }));
  }

  public dropSection(chat: Chat, request: { section: string; text: string }) {
    const productId = chat.productId;
    if (!productId) return;

    this.call(chat.key, (api) => api.dropSection({ key: chat.key, productId, pageId: chat.pageId, ...request }));
  }

  /** Takes back the newest change of the page, `id`. */
  public undoChange(chat: Chat, id: string) {
    const productId = chat.productId;
    if (!productId) return;

    this.local$.next({ key: chat.key, type: 'busy', busy: true });
    this.call(chat.key, (api) => api.undoChange({ key: chat.key, productId, id }));
  }

  public showPage(chat: Chat, pageId: string) {
    const productId = chat.productId;
    if (productId) this.call(chat.key, (api) => api.showPage({ key: chat.key, productId, pageId }));
  }

  public addComment(chat: Chat, comment: CommentDraft) {
    const productId = chat.productId;
    const renamesSeen = chat.renames.length;
    if (productId) this.call(chat.key, (api) => api.addComment({ key: chat.key, productId, comment, renamesSeen }));
  }

  /** Replaces the placeholder image `id` with the real `file`; every use of the image shows it. */
  public swapImage(chat: Chat, { id, file }: { id: string; file: File }) {
    const productId = chat.productId;
    if (!productId) return;

    this.call(chat.key, (api) =>
      file
        .arrayBuffer()
        .then((buffer) =>
          api.swapImage({ key: chat.key, productId, id, name: file.name, bytes: new Uint8Array(buffer) }),
        ),
    );
  }

  /** Replaces the rows of data set `id`; every section that repeats over it shows them. */
  public setDataRows(chat: Chat, request: { id: string; rows: DataRow[] }) {
    const productId = chat.productId;
    if (productId) this.call(chat.key, (api) => api.setDataRows({ key: chat.key, productId, ...request }));
  }

  /** Removes the principle `text` from the brief; new sessions no longer get it. */
  public removePrinciple(chat: Chat, text: string) {
    const productId = chat.productId;
    if (!productId) return;

    this.local$.next({ key: chat.key, type: 'noted', text: `Grundsatz entfernt: „${text}“` });
    this.call(chat.key, (api) => api.removePrinciple({ key: chat.key, productId, text }));
  }

  public updateComment(chat: Chat, draft: { id: string; text: string }) {
    const productId = chat.productId;
    if (productId) this.call(chat.key, (api) => api.updateComment({ key: chat.key, productId, ...draft }));
  }

  public deleteComment(chat: Chat, id: string) {
    const productId = chat.productId;
    if (productId) this.call(chat.key, (api) => api.deleteComment({ key: chat.key, productId, id }));
  }

  /** Opens the picture dialog; what the person picks goes along with the next message of `chat`. */
  public pickPictures(chat: Chat) {
    const api = this.api;
    if (!api) return;

    this.requests$.next(
      from(api.pickPictures()).pipe(
        tap((paths) => {
          if (paths.length) this.pickedRequest(chat.key, api.readPictures(paths));
        }),
        mergeMap(() => EMPTY),
        catchError((error: unknown) => of(errorOf(chat.key, error))),
      ),
    );
  }

  /** Puts dropped picture files and folders on the next message of `chat`. */
  public dropPictures(chat: Chat, files: File[]) {
    const api = this.api;
    if (!api) return;
    const paths = files.map((file) => api.picturePath(file)).filter(Boolean);
    if (paths.length) this.pickedRequest(chat.key, api.readPictures(paths));
    const loose = files.filter((file) => !api.picturePath(file));
    if (loose.length) this.pastePictures(chat, loose);
  }

  /** Puts files without a path on the next message of `chat`; a picture among them never becomes one of the product. */
  public pastePictures(chat: Chat, files: File[]) {
    const api = this.api;
    if (!api) return;
    const read = files.map((file) =>
      from(file.arrayBuffer()).pipe(
        map((buffer) => ({ name: file.name, bytes: new Uint8Array(buffer) })),
        catchError(() => of({ name: file.name, bytes: null })),
      ),
    );
    const held$ = forkJoin(read).pipe(
      switchMap((read) =>
        forkJoin(read.map((file) => from(api.holdPictures([file])).pipe(map((held) => ({ held, bytes: file.bytes }))))),
      ),
      map((all) => {
        const urls: Record<string, string> = {};
        for (const { held, bytes } of all) {
          for (const { name, pasted } of held.pictures) {
            if (bytes && pasted) urls[pastedFileOf(name)] = URL.createObjectURL(new Blob([bytes]));
          }
        }
        this.local$.next({ key: chat.key, type: 'pasted-shown', urls });

        return {
          pictures: all.flatMap(({ held }) => held.pictures),
          refused: all.flatMap(({ held }) => held.refused ?? []).join(' ') || null,
        };
      }),
    );
    this.pickedRequest(chat.key, held$);
  }

  public dropPasted(chat: Chat, { path, name }: PickedPicture) {
    const url = chat.pastedUrls[pastedFileOf(name)];
    if (url) URL.revokeObjectURL(url);
    this.local$.next({ key: chat.key, type: 'pasted-dropped', path });
  }

  /** Takes the picked files off the next message of `chat`, also those that still arrive. */
  public clearPictures(chat: Chat) {
    this.local$.next({ key: chat.key, type: 'pictures-dropped' });
    this.arrived$.next(chat.key);
  }

  /** Sends the text, the picked pictures and the drafts `comments` as one message; the drafts become sent comments. The chat shows `about` above the text; `lead` goes before it for the agent only. */
  public send(
    chat: Chat,
    message: {
      text: string;
      lead?: string;
      about?: string;
      step: GuideStep | null;
      context: string | null;
      /** The round that waits for a pick, with all its options; only the agent gets it. */
      openRound?: string | null;
      contextSection?: string | null;
      contextComponent?: string | null;
      /** The errors the frames of the open view show; only the agent gets them. */
      frameErrors?: FrameError[];
      comments?: StudioComment[];
    },
  ) {
    const { text, step, context, contextSection = null, contextComponent = null, comments = [] } = message;
    const frameErrors = message.frameErrors ?? [];
    const about = message.about ?? (contextSection || contextComponent ? context : null);
    const commentIds = comments.map((comment) => comment.id);
    const messageId = nextId();
    const held = this.isArriving(chat.key);
    this.local$.next({
      key: chat.key,
      type: 'sent',
      kind: 'user',
      id: messageId,
      text,
      about,
      comments,
      held,
    });
    this.sendWithPicked(chat.key, {
      messageId,
      held,
      request: (api, { productId, picked }) =>
        api.send({
          key: chat.key,
          productId,
          text,
          lead: message.lead ?? null,
          about,
          step,
          context,
          openRound: message.openRound ?? null,
          contextSection,
          contextComponent,
          renamesSeen: chat.renames.length,
          frameErrors,
          commentIds,
          picked,
          messageId,
        }),
    });
  }

  public answer(chat: Chat, input: { itemId: string; answers: Answers; text: string }) {
    const { itemId, answers, text } = input;
    const item = chat.items.find(({ id }) => id === itemId);
    const pictureQuestion = item?.kind === 'questions' && item.set.picturesFor ? item.set.questions[0] : undefined;
    const skipsPictures = pictureQuestion && answers[pictureQuestion.id]?.[0] === 'skip';
    const held = this.isArriving(chat.key);
    this.local$.next({ key: chat.key, type: 'answered', itemId, answers, held });
    this.sendWithPicked(chat.key, {
      messageId: itemId,
      held,
      goes: (picture) => !skipsPictures || !!picture.isText,
      request: (api, { productId, picked }) =>
        api.answer({ key: chat.key, productId, answers, text, picked, messageId: itemId }),
    });
  }

  public answerNextPage(chat: Chat, { itemId, answers }: { itemId: string; answers: Answers }) {
    const productId = chat.productId;
    if (!productId) return;

    this.local$.next({ key: chat.key, type: 'next-page-answered', itemId, answers });
    this.call(chat.key, (api) => api.answerNextPage({ key: chat.key, productId, answers }));
  }

  private isArriving(key: string) {
    return !!this.chats()[key]?.arriving.length;
  }

  /** Calls `request` with the picked files that go along with message `messageId`; a `held` one once all given files are there. */
  private sendWithPicked(
    key: string,
    {
      messageId,
      held,
      goes = () => true,
      request,
    }: {
      messageId: string;
      held: boolean;
      goes?: (file: PickedPicture) => boolean;
      request: (api: StudioApi, given: { productId: string | null; picked: PickedPicture[] }) => Promise<void>;
    },
  ) {
    const deliver = () => {
      const chat = this.chats()[key];
      if (!chat?.items.some(({ id }) => id === messageId)) {
        if (held) this.call(key, (api) => api.letPlaceGo({ key, messageId }));

        return;
      }
      const picked = chat.picked.pictures.filter((picture) => goesAlong(chat, picture) && goes(picture));
      this.local$.next({ key, type: 'pictures-taken', messageId, taken: picked, held });
      this.call(key, (api) => request(api, { productId: chat.productId, picked }));
    };
    if (!held) {
      deliver();

      return;
    }
    this.call(key, (api) => api.holdPlace({ key, messageId }));
    this.requests$.next(
      this.arrived$.pipe(
        filter((arrived) => arrived === key && !this.isArriving(key)),
        take(1),
        tap(deliver),
        mergeMap(() => EMPTY),
      ),
    );
  }

  private pickedRequest(key: string, request: ObservableInput<PickedPictures>) {
    const id = nextId();
    this.local$.next({ key, type: 'pictures-arriving', id });
    this.requests$.next(
      concat(
        from(request).pipe(
          map((picked): Action => ({ key, type: 'pictures-picked', id, picked })),
          catchError((error: unknown) => of(errorOf(key, error))),
        ),
        defer(() => {
          this.local$.next({ key, type: 'pictures-arrived', id });
          this.arrived$.next(key);

          return EMPTY;
        }),
      ),
    );
  }

  private call(key: string, request: (api: StudioApi) => Promise<void>) {
    const api = this.api;
    if (!api) return;

    this.requests$.next(
      from(request(api)).pipe(
        mergeMap(() => EMPTY as Observable<Action>),
        catchError((error: unknown) => from<Action[]>([errorOf(key, error), { key, type: 'busy', busy: false }])),
      ),
    );
  }

  private projectRequest(request: Promise<ProjectInfo | null>): Observable<Action> {
    return from(request).pipe(
      tap((project) => {
        this.view = project?.view ?? null;
      }),
      map((project): Action => ({ type: 'project', project })),
      catchError(() => of<Action>({ type: 'project', project: null })),
    );
  }
}

const STUDIO_BRIDGE_DEF = /* @__PURE__ */ defineRootProvider(() => new StudioBridge());

export const injectStudioBridge = /* @__PURE__ */ toInjectFn(STUDIO_BRIDGE_DEF);
