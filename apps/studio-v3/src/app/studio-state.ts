// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { SourcePlace } from '../canvas/source-mark';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ColorTheme, SurfaceTheme } from '@ethlete/core';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FixedOrder, FrameError, OrderPlaces, PieceSpace } from './canvas-messages';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasWork } from './canvas-silence';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { InputDefinition, InputUse, InputValue, RowInputs, ShownInputs } from './component-inputs';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FONTS } from './fonts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FreePageFiles } from './free-page';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { SectionView } from './section-stack';

export type GuideStep = 'start' | 'fragen' | 'logo' | 'farben' | 'schrift' | 'abstaende' | 'icons' | 'startseite';

export const GUIDE_STEPS: { id: GuideStep; name: string }[] = [
  { id: 'start', name: 'Start' },
  { id: 'fragen', name: 'Ein paar Fragen' },
  { id: 'logo', name: 'Logo' },
  { id: 'farben', name: 'Farben' },
  { id: 'schrift', name: 'Schrift' },
  { id: 'abstaende', name: 'Abstände' },
  { id: 'icons', name: 'Icons' },
  { id: 'startseite', name: 'Startseite' },
];

/** The guide steps after the questions, in order. */
export const RESULT_STEPS = GUIDE_STEPS.filter(({ id }) => id !== 'start' && id !== 'fragen');

export const laterStepOf = (a: GuideStep, b: GuideStep | null) =>
  b && GUIDE_STEPS.findIndex((step) => step.id === b) > GUIDE_STEPS.findIndex((step) => step.id === a) ? b : a;

export type Product = { id: string; name: string; step: GuideStep | null };

export type ViewZoom = { scale: number; tx: number; ty: number };

export type ViewState = {
  productId: string | null;
  steps: Record<string, GuideStep>;
  zooms: Record<string, ViewZoom>;
  sections: Record<string, Record<string, SectionView>>;
};

export type ViewChange = {
  productId: string | null;
  step?: GuideStep;
  pageId?: string | null;
  zoom?: ViewZoom;
  sections?: Record<string, SectionView>;
};

export type ProjectInfo = { path: string; name: string; products: Product[]; view: ViewState };

export type Question = {
  id: string;
  text: string;
  options: { id: string; label: string; alone?: boolean }[];
  recommended: string[];
  why: string;
  choice: 'single' | 'multiple';
  freeText: boolean;
};

export type QuestionSet = { step: GuideStep; questions: Question[]; picturesFor?: string; whileDrawing?: boolean };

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
  foundations?: { schrift: Pairing };
};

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

type PaletteRound = {
  number: number;
  note: string;
  replies: string[];
  palettes: (Palette & Drawn & { weak?: string })[];
};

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

export type LogoChoice = {
  id: string;
  name: string;
  why: string;
  recommended: boolean;
  colors?: Direction['colors'];
  inWork?: boolean;
};

type LogoRound = { number: number; note: string; replies: string[]; logos: LogoChoice[] };

type AdoptedLogo = LogoChoice & { round: number; file: string; own?: true };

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
  row?: RowInputs;
  markup?: string;
};

export type PartRef = { kind: 'product' | 'sdk'; id: string };

/** The parts one place of a part stands in, the outermost first; empty when it stands on the page itself. */
export type PartChain = PartRef[];

type FrameMembers = Readonly<Record<string, unknown>>;

/** The values a frame gives the members of its page, and those of each part by the attribute that places it. */
export type FrameCondition = {
  members: FrameMembers;
  parts: readonly { attribute: string; members: FrameMembers }[];
  /** The ids of the elements the frame presses in this order once the page is drawn. */
  press?: string[];
  /** The element shown in states of the browser, in the browser's own words: `<selector>:hover`. */
  when?: string;
};

export type StartPage = {
  name?: string;
  sections: PageSection[];
  /** The html and css of the page as written; its `sections` then hold only `id`, `name` and `only`. */
  free?: FreePageFiles;
  /** Set on a page drawn as an Angular component: its `page.component.ts` path and the custom elements its template uses that no SDK part matches; `error` when its template does not parse. */
  /** `pageId` names the page whose links are marked when the file lies in the folder of another page. */
  component?: {
    file: string;
    unknownElements: string[];
    error?: string;
    /** The page draws although `error` names rules it still breaks. */
    draws?: boolean;
    pageId?: string;
    dataSets?: Omit<ProductDataSet, 'uses'>[];
    frameData?: { rows: Record<string, DataRow[]>; renamed: Record<string, string> | null };
    /** The class that reads a renamed set by its original ID, or the page class when omitted. */
    setsReader?: string;
    /** The members the frame gives the page and its parts before it shows. */
    condition?: FrameCondition;
  };
  /** The page drawn in further conditions, in the order of its drawings file. */
  drawings?: { id: string; name: string; condition: FrameCondition; error?: string }[];
  /** Set on a free page stored as Angular Bausteine under `elements/` and `components/`. */
  split?: boolean;
  /** Set on the page of a frame that shows one component alone: the attribute that places it, or the paths of its places, of which the first the page draws shows. */
  alone?: string | SdkPartPlace['path'][];
  /** Set beside the paths of `alone`: the key the frame answers with, and the inputs whose rendered values it reads. */
  /** The attribute of the component the page is a drawing of. */
  drawingOf?: string;
  /** What the drawing leaves out while it is open. */
  leaving?: LeavingRows;
  placeSize?: PlaceSize;
  /** `own` counts the paths that lead to the element itself, before those of its openers. `isMeasured`: the page is drawn whole and only answers where it shows `alone`. */
  aloneUse?: { key: string; inputs: readonly string[]; own?: number; row?: RowInputs; isMeasured?: true };
  /** The place whose component stands alone, and the values tried out on it by input. */
  trial?: {
    use: Pick<InputUse, 'sectionId' | 'component' | 'row'> | null;
    values: Record<string, InputValue>;
    /** The row of the place's loop that fills the inputs bound to it, as far as `values` does not. */
    entry?: number;
    pairs?: readonly TriedPair[];
  };
  /** The sections of a split page that open alone as a component does, each under the id `sectionPartIdOf` gives it. */
  sectionParts?: NonNullable<StartPage['components']>;
  /** The components of a split page's product: how often each is used, on which pages and in which elements. */
  components?: {
    id: string;
    name: string;
    uses: number;
    pages: string[];
    elements: string[];
    places?: ComponentPlaceGroup[];
    chains: PartChain[];
    inputFields?: InputDefinition[];
    inputUses?: InputUse[];
    /** The attribute that places the component alone on each device; null on a device no use of it shows on. */
    alone: Record<'desktop' | 'phone', string | null>;
    /** The one device the component exists on, when it exists on one only. */
    only?: 'phone' | 'desktop';
    /** The state of the design a place measured now belongs to. */
    placeStand?: string;
    /** The drawings of the component in their order, each with its folder as `id` and a design component of its own; one Studio made from a measured place has no `name`, and the `device` and `page` of that place. `isPlaceOld`: the design changed since the place was measured. `isPlaceGone`: nothing stands there any more, so it shows the state before until no page is found to show the component. */
    drawings?: {
      id: string;
      name: string;
      file: string;
      device?: 'desktop' | 'phone';
      page?: string;
      isPlaceOld?: boolean;
      isPlaceGone?: boolean;
      /** Set on a table of the values of the inputs; `isRest` on the one that holds the look at rest. */
      isTable?: boolean;
      isRest?: boolean;
      /** Set on the first drawing when a cell of a table shows the same: it stands only while a value is tried. */
      isTriedOnly?: boolean;
      isSizedByPlace?: boolean;
      row?: RowInputs;
      error?: string;
    }[];
  }[];
  sdkParts?: {
    id: string;
    name: string;
    places: SdkPartPlace[];
    chains: PartChain[];
    /** The inputs a field can hold, by the class of the component. */
    inputFields?: Record<string, InputDefinition[]>;
    inputStarts?: Record<string, ShownInputs>;
    /** The drawings Studio made of the component class `kind`, each with the one value it shows of every input, else the one the SDK starts with. */
    drawings?: { id: string; name: string; file: string; kind: string; inputs: ShownInputs; error?: string }[];
  }[];
};

/** What leaves a drawing because it looks like another row of it: the `ids` of its rows, columns and lines, and the `names` to add to the title at rest. */
export type LeavingRows = {
  ids: string[];
  /** Single cells of a table that leave, as `line column`. */
  cells?: string[];
  names: Partial<Record<'rows' | 'columns' | 'lines', string>>;
  /** What the rows and columns that stay in a table of an own component stand for too. */
  notes?: string[];
  pairs?: PairRow[];
  isGone?: boolean;
};

export type PairRow = Omit<TriedPair, 'slot'> & { title: string; also?: string };

/** `values` drawn in the row or column `slot` of an SDK drawing, found again by `id`. `lists` fill the inputs that hold an empty list. */
export type TriedPair = {
  slot: string;
  id: string;
  values: Record<string, InputValue>;
  lists?: Readonly<Record<string, readonly unknown[]>>;
};

export type LeavingDrawings = Record<string, LeavingRows>;

/** `waiting` holds what leaves a component until it is compared, `choices` how often Studio had chosen other uses for its inputs when it was. */
export type SdkLeaving = {
  type: 'sdk-leaving';
  productId: string;
  parts: Record<string, LeavingDrawings>;
  waiting: Record<string, LeavingDrawings>;
  choices: Record<string, number>;
};

export type PageLook = {
  direction: Omit<Direction, 'sample' | 'foundations'>;
  foundations: {
    farben: Omit<AdoptedPalette, 'round'>;
    schrift: Omit<AdoptedPairing, 'round'>;
    abstaende: Omit<AdoptedScale, 'round'>;
    icons: Omit<AdoptedIcons, 'round'>;
  };
};

type LayoutVariant = {
  id: string;
  name: string;
  why: string;
  recommended: boolean;
  layout: string | null;
  page: StartPage | null;
  /** The colours, type, spacing and icons the page brings; null for the product's own. */
  look?: PageLook | null;
  /** Set while Studio's check of the round has an open finding: shown marked "in Arbeit", every action refused. */
  inWork?: boolean;
  /** Set while the variant is still being drawn: its frames show this state text in place of the page. */
  drawing?: string;
};

type LayoutRound = { number: number; note: string; replies: string[]; name?: string; variants: LayoutVariant[] };

/** The rows of the page an alternative changes on each device, set once Studio measured a change outside its section. */
export type ChangedPlaces = Partial<Record<'desktop' | 'phone', { top: number; bottom: number }>>;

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
  /** Set on an alternative of a component that has a drawing: its first drawing with the alternative in it, at the `row` it stands in. */
  drawn?: NonNullable<StartPage['component']> & { row?: RowInputs };
  /** Set on an alternative of a split page whose files Studio cannot read: `component.error` says why. */
  unreadable?: boolean;
  /** Set while Studio's check of the round has an open finding: shown marked "in Arbeit", every action refused. */
  inWork?: boolean;
  /** Set while the alternative is still being drawn: its frame shows this state text in place of the page. */
  drawing?: string;
  places?: ChangedPlaces;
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

/** One edit of data set `id`: `fields` go into the row the person saw as `shown[at]`, or into a new row when `at` is null; `fields` null removes the row. */
export type DataRowEdit = { id: string; shown: DataRow[]; at: number | null; fields: DataRow | null };

export type ProductDataSet = {
  id: string;
  name: string;
  source: string;
  /** The kind of entry its rows name by their `id`, which then stays as it is. */
  entries?: string;
  fields: Record<string, string>;
  rows: DataRow[];
  uses: DataUse[];
};

/** The newest round of a part nobody picked or discarded yet; `count` is how many of its variants are drawn. */
export type OpenRound = {
  kind: 'page' | 'section' | 'new' | 'component';
  targetId: string;
  number: number;
  count: number;
  /** Of a section every page shows. */
  isShared?: boolean;
};

/** A round a message opened, on the page `pageId`; null for one of a component. */
export type OpenedRound = Pick<OpenRound, 'kind' | 'targetId' | 'number'> & { pageId: string | null };

export type PageEntry = { id: string; name: string; page: StartPage | null; openRounds?: OpenRound[] };

/** The new ids of the parts one naming of a split page renamed, by the part's old key (`components/<id>`). */
type Renames = Record<string, string>;

export type StartState = {
  step: GuideStep | null;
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
  openWishes: string[];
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
  steps?: Steps;
  /** How many steps in the history of the product led to this state since Studio runs. */
  stepsTaken?: number;
};

export type CommentDraft = {
  step: GuideStep;
  round: number | null;
  adoptedRound: number | null;
  device: 'desktop' | 'phone' | null;
  option: string;
  optionName: string;
  section: string | null;
  /** The SDK component under the pin, for the agent only. */
  sdkPart?: string;
  x: number;
  y: number;
  text: string;
  pageId?: string;
  componentId?: string;
  sdk?: { part: string; sections: string[]; drawn?: string[] };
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

export type AdoptRequest = {
  step: GuideStep;
  round: number;
  /** The picked option; absent with `drop`. */
  id?: string;
  /** Settles the round without a pick. */
  drop?: boolean;
  section?: string;
  after?: boolean;
  component?: boolean;
  text: string;
  pageId?: string;
};

/** A picture or a text file (`isText`) on a message; `file` is its place in the product, absent until it is stored; until then `url` shows a picture. A `pasted` one stays with the chat. */
export type ChatPicture = {
  name: string;
  file?: string;
  url?: string;
  pasted?: boolean;
  isText?: boolean;
  stills?: string[];
};

export type PickedPicture = { path: string; name: string; pasted?: boolean; isText?: boolean };

export const pastedFileOf = (name: string) => `start/pictures/${name}`;

export type PickedPictures = { pictures: PickedPicture[]; refused: string | null };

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
  | { kind: 'agent' | 'thinking'; id: string; text: string }
  | { kind: 'error'; id: string; text: string; isLogin?: boolean }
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
  /** The step of the last read state of the product; `step` can be ahead of it by a question. */
  productStep: GuideStep | null;
  busy: boolean;
  /** The ids of the message the agent works on, as the main process said; empty between two messages. */
  running: string[];
  /** The id of the pick the agent follows up on; its line in `items` has another one. */
  runningPick: string | null;
  /** Whether the running message started the page round that is drawn. */
  runningRound: boolean;
  /** The last press on stop: the message it meant, and whether that message cannot be stopped. */
  stop: { id: string; isRefused: boolean } | null;
  /** The messages the agent does not have yet, by id: `sent` until the main process says that it `waits`, `taking` while it is taken back. */
  waiting: Record<string, 'sent' | 'waits' | 'taking'>;
  /** The rounds the agent opened for a message, by its id. */
  openedBy: Record<string, OpenedRound[]>;
  /** The text of a stopped or taken back message until the input field has it. */
  givenBack: string | null;
  /** Which beginning of all chats, counted since Studio started, the newest message, answer or pick of the person is; 0 before the first. */
  begun: number;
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
  openWishes: string[];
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
  steps: Steps;
  stands: Record<string, Stand>;
  states: KeptState[];
  stepping: boolean;
  stepsTaken: number;
  /** Whether a step in the history brought the last change of the open rounds, not the agent. */
  isRoundStep: boolean;
};

/** The state of a product a check is about to end on, before the canvas shows it. */
export type AskedStates = { productId: string; page: StartPage; dataSets: ProductDataSet[] };

export type StatesAsked = { type: 'states-asked'; id: number; asked: AskedStates | null };

/** A drawing of `component`, or of the page itself without one, that names a browser state nothing in it can have. */
export type MissingState = { component: string | null; words: string };

/** Where the person is at the moment a fault is reported. */
export type FaultPlace = { productId: string | null } & Record<string, unknown>;

export type StudioEvent =
  | StatesAsked
  | SdkLeaving
  | { type: 'project'; project: ProjectInfo | null }
  | { key: string; type: 'text'; id: string; text: string; before?: string[] }
  | { key: string; type: 'history'; items: ChatItem[] }
  | { key: string; type: 'busy'; busy: boolean }
  | { key: string; type: 'settled' }
  | { key: string; type: 'steps'; steps: Steps }
  | { key: string; type: 'stands'; stands: Record<string, Stand>; states: KeptState[] }
  | { key: string; type: 'delivered'; ids: string[]; isPick?: boolean; isRound?: boolean; isBeside?: boolean }
  | { key: string; type: 'waiting'; ids: string[] }
  | { key: string; type: 'taken-back'; ids: string[] }
  | { key: string; type: 'rounds-opened'; ids: string[]; rounds: OpenedRound[] }
  | { key: string; type: 'pictures-stored'; messageId: string; pictures: ChatPicture[] }
  | { key: string; type: 'status'; text: string; round?: RoundStatus }
  | { key: string; type: 'thinking-finished'; id: string; text: string }
  | { key: string; type: 'error'; text: string; id?: string; isLogin?: boolean }
  | { key: string; type: 'login'; error: string | null }
  | { key: string; type: 'noted'; text: string; changeId?: string }
  | { key: string; type: 'order-stepped' }
  | { key: string; type: 'sections-stepped'; pageId: string; sections: string[] }
  | { key: string; type: 'chat-asked' }
  | { key: string; type: 'page-shown'; pageId: string }
  | { key: string; type: 'order-written'; place: string }
  | { key: string; type: 'product'; productId: string }
  | { key: string; type: 'questions'; set: QuestionSet; next?: boolean; id?: string }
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

/** What a stop took back; `isRefused` when the agent is in a phase that cannot be stopped, neither of both when its work had landed. */
export type StopResult =
  | {
      isStopped: true;
      isRefused: false;
      ids: string[];
      text: string;
      pictures: PickedPicture[];
      commentIds: string[];
    }
  | { isStopped: false; isRefused: boolean };
/** A waiting message that was taken back; not `isTaken` when the agent has it. */
export type TakeBackResult =
  { isTaken: true; text: string; pictures: PickedPicture[]; commentIds: string[] } | { isTaken: false };

export type Stand = { state: string | null; undone: boolean };

export type KeptState = {
  id: string;
  ids: string[];
  isFirst: boolean;
  isOutside: boolean;
  isOrder?: boolean;
  isCurrent: boolean;
  undone: boolean;
};

export type StepDirection = 'undo' | 'redo';

export type Steps = Record<StepDirection, boolean> & {
  off?: string[];
  offText?: string;
  offSteps?: Partial<Record<StepDirection, string>>;
};

export type PlaceSize = Pick<DrawingPlace, 'width' | 'height' | 'places'>;

/** How wide the page makes a component in one place, and how high where the component has no height without it. */
export type SizeAtPlace = { width: number; height?: number };

/** Where a component was first seen on the pages: `path` leads from the page to its element, `width` is the measured one in px, `height` too where something in the component has none without it. */
export type DrawingPlace = {
  component: string;
  page: string;
  device: 'desktop' | 'phone';
  width: number;
  height?: number;
  /** The size of each use on the page that shows, this one first. */
  places?: SizeAtPlace[];
  path: SourcePlace[];
  stand?: string;
};

/** With `isSizeOnly` the drawings of the agent take its size, and no drawing is made from it. */
export type MeasuredPlace = DrawingPlace & { isSizeOnly?: boolean };

export type CanvasPlace = 'studio' | 'prototype-window';

export type StudioApi = {
  canvasUrl: string;
  /** The one name under which Studio may open the window of the prototype. */
  prototypeWindow?: string;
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
    contextElement: string | null;
    renamesSeen: number;
    frameErrors: FrameError[];
    commentIds: string[];
    picked: PickedPicture[];
    messageId: string;
  }) => Promise<void>;
  stop: (request: { key: string; productId: string; messageId: string }) => Promise<StopResult>;
  takeBack: (request: { key: string; productId: string | null; messageId: string }) => Promise<TakeBackResult>;
  answer: (request: {
    key: string;
    productId: string | null;
    answers: Answers;
    text: string;
    picked: PickedPicture[];
    messageId: string;
  }) => Promise<void>;
  answerNextPage: (request: { key: string; productId: string; answers: Answers }) => Promise<void>;
  answerBeside: (request: { key: string; productId: string; set: QuestionSet; answers: Answers }) => Promise<void>;
  agentSettings: (claudeConfigDir?: string) => Promise<AgentSettingsView>;
  setAgentSettings: (settings: AgentSettings, shownKey: string | null) => Promise<AgentSettings>;
  fault: {
    onKey: (listener: () => void) => () => void;
    press: (where: FaultPlace) => Promise<string>;
    record: (id: string, text: string) => Promise<void>;
    stop: (where: FaultPlace) => Promise<string>;
    keep: (id: string, text: string) => Promise<void>;
    drop: (id: string) => Promise<void>;
  };
  rememberView: (change: ViewChange) => Promise<void>;
  watchProduct: (request: { key: string; productId: string }) => Promise<void>;
  adopt: (request: { key: string; productId: string } & AdoptRequest) => Promise<void>;
  /** The component whose view is open, null for none: it is compared before all others. */
  openComponent: (request: { productId: string; part: string | null }) => Promise<void>;
  showPage: (request: { key: string; productId: string; pageId: string }) => Promise<void>;
  undoState: (request: { key: string; productId: string; isOffered?: boolean }) => Promise<Steps>;
  redoState: (request: { key: string; productId: string }) => Promise<Steps>;
  goToState: (request: { key: string; productId: string; state: string }) => Promise<Steps>;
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
  /** What sets the order of the piece `from`, if no hand can change it, else the places beside its own `section` where the new order holds; it writes nothing. */
  fixedPieceOrder: (
    request: Omit<Parameters<StudioApi['orderPieces']>[0], 'key' | 'to'>,
  ) => Promise<{ fixed?: FixedOrder; places?: OrderPlaces }>;
  /** Writes the piece `from` of `pieces` at the index `to` into its source file, as one step of the history. `pieces` are the `data-studio-at` of all pieces the parent draws, in the order before the move, `rows` per piece its loop and index there, `space` how the free space of their row moves, `text` is their `data-studio-text`, `drawing` the id of the drawing they were pulled in where a part stands open alone, and `place` is the `data-studio-at` of the piece after it. Where the place in the source is not clear nothing is written, and `reason` says why for the agent, or `fixed` what sets the order. With `to` as `from` it only asks for `fixed`. Null when another project was opened before its turn. */
  orderPieces: (request: {
    key: string;
    productId: string;
    pieces: string[];
    rows: string[];
    space: PieceSpace | null;
    text: string;
    from: number;
    to: number;
    pageId?: string | null;
    drawing?: string | null;
    section?: string | null;
  }) => Promise<{ isWritten: true; place: string } | { isWritten: false; reason?: string; fixed?: FixedOrder } | null>;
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
  setDataRow: (request: { key: string; productId: string } & DataRowEdit) => Promise<void>;
  /** Has the own drawing of a component made from `place`; `isDrawn` is false when nothing stands there any more. */
  placeDrawing: (request: { key: string; productId: string } & MeasuredPlace) => Promise<{ isDrawn: boolean } | null>;
  /** Forces the browser states that the drawings on the canvas are marked with. */
  showBrowserStates: () => Promise<void>;
  showStudio: () => Promise<void>;
  canvasWork: (place: CanvasPlace) => Promise<CanvasWork | null>;
  answerNamedStates: (answer: { id: number; missing: MissingState[] }) => Promise<void>;
  removePrinciple: (request: { key: string; productId: string; text: string }) => Promise<void>;
  onEvent: (listener: (event: StudioEvent) => void) => () => void;
};
