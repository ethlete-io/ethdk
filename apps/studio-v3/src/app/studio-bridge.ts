import { FreePageFiles } from './free-page';
import { DOCUMENT, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { defineRootProvider, toInjectFn } from '@ethlete/core';
import { catchError, EMPTY, from, map, merge, mergeMap, Observable, of, scan, share, Subject, tap } from 'rxjs';
import { withoutActivityLines, withoutOpenQuestions } from './chat-items';
import { unwrapIpcErrors } from './ipc-error';
import { zoomKeyOf } from './view-key';
import { SdkPartTier } from './sdk-parts';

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
};

type ViewChange = { productId: string | null; step?: GuideStep; pageId?: string | null; zoom?: ViewZoom };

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

type QuestionSet = { step: GuideStep; questions: Question[] };

export type Answers = Record<string, string[]>;

export type DirectionFont = 'Inter' | 'Jost' | 'Serif';

export type Direction = {
  id: string;
  name: string;
  why: string;
  recommended: boolean;
  colors: { primary: string; background: string; text: string };
  fonts: { heading: DirectionFont; body: DirectionFont };
  radius: number;
  sample: {
    brand: string;
    headline: string;
    subline: string;
    button: string;
    nav: string[];
    cards: { title: string; text: string }[];
  };
};

type DirectionRound = { number: number; note: string; replies: string[]; directions: Direction[] };

export type AdoptedDirection = Direction & { round: number };

export type PaletteColors = {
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

/** How surfaces over pictures look: `alpha` of the surface colour (1 = opaque), backdrop `blur` in px, `edge` alpha of the light edge. */
type PaletteMaterial = { alpha: number; blur: number; edge: number };

export type Palette = { id: string; name: string; why: string; recommended: boolean; colors: PaletteColors };

type PaletteRound = { number: number; note: string; replies: string[]; palettes: Palette[] };

type AdoptedPalette = Palette & { round: number };

export type TypeFace = { font: string; fallback: string; weight: number };

export type Pairing = {
  id: string;
  name: string;
  why: string;
  recommended: boolean;
  heading: TypeFace;
  body: TypeFace;
};

type PairingRound = { number: number; note: string; replies: string[]; pairings: Pairing[] };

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

type ScaleRound = { number: number; note: string; replies: string[]; scales: SpacingScale[] };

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

type IconRound = { number: number; note: string; replies: string[]; cardIcons: string[]; sets: IconChoice[] };

type AdoptedIcons = {
  round: number;
  id: string;
  set: string;
  svgKey: string;
  name: string;
  style: string;
  licence: string;
  cardIcons: string[];
  icons: string[];
};

type IconSvgs = Record<string, Record<string, string>>;

export type SiteIcons = { svgs: Record<string, string>; cardIcons: string[] };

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

export type StartPage = {
  name?: string;
  sections: PageSection[];
  /** The html and css of the page as written; its `sections` then hold only `id`, `name` and `only`. */
  free?: FreePageFiles;
  /** Set on a page drawn as an Angular component: its `page.component.ts` path and the custom elements its template uses that no SDK part matches; `error` when its template does not parse. */
  /** `pageId` names the page whose links are marked when the file lies in the folder of another page. */
  component?: { file: string; unknownElements: string[]; error?: string; pageId?: string };
  /** Set on a free page stored as Angular Bausteine under `elements/` and `components/`. */
  split?: boolean;
  /** On a split page: whether each section, by id, can trade places with the one above and the one below it. */
  moves?: Record<string, { up: boolean; down: boolean }>;
  /** Set on the page of a frame that shows one component of a split page alone: the attribute that places it. */
  alone?: string;
  /** Set on the page of a section alternative of a split page: the id of the section its frame is cropped to. */
  crop?: string;
  /** The components of a split page's product: how often each is used, on which pages and in which elements. */
  components?: {
    id: string;
    name: string;
    uses: number;
    pages: string[];
    elements: string[];
    /** The attribute that places the component alone on each device; null on a device no use of it shows on. */
    alone: Record<'desktop' | 'phone', string | null>;
    /** The one device the component exists on, when it exists on one only. */
    only?: 'phone' | 'desktop';
  }[];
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

type PartKind = 'button' | 'card' | 'scrollable' | 'carousel';

export type PartRecord = {
  id: string;
  name?: string;
  kind: PartKind;
  tier?: SdkPartTier;
  appearance: Record<string, string>;
  inherited: boolean;
  reason?: string;
  planned: string[];
  usedBy: { sectionId: string }[];
  usedOn?: { pageId: string; sectionId: string }[];
};

type PartAlternative = {
  id: string;
  name: string;
  why: string;
  recommended: boolean;
  appearance: Record<string, string>;
  inWork?: boolean;
  /** Set while the alternative is still being drawn: its frame shows this state text in place of the page. */
  drawing?: string;
};

export type PartRound = {
  partId: string;
  kind: PartKind;
  number: number;
  note: string;
  replies: string[];
  alternatives: PartAlternative[];
};

export type SectionAlternative = {
  id: string;
  name: string;
  why: string;
  recommended: boolean;
  /** Of a split page only `name`, and `id` of a new section: `component` then shows it. */
  section: FreeSectionBody;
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
};

type ImageUse = { pageId: string; pageName: string; sectionId: string; section: string; count: number };

export type ProductImage = {
  id: string;
  purpose: string;
  aspect: string;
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
  parts: PartRecord[];
  base: 'sdk' | null;
  partRounds: PartRound[];
  images: ProductImage[];
  imageUrls: Record<string, string>;
  designImageUrls: Record<string, string>;
  dataSets: ProductDataSet[];
  dataRows: Record<string, DataRow[]>;
  settled: { kind: 'section' | 'part' | 'new' | 'component'; targetId: string; number: number }[];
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
  partId?: string;
  pageId?: string;
  componentId?: string;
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
  partId?: string;
  after?: boolean;
  component?: boolean;
  text: string;
  pageId?: string;
};

export type ChatItem =
  | { kind: 'user'; id: string; text: string; comments?: StudioComment[] }
  | { kind: 'agent' | 'error' | 'thinking'; id: string; text: string }
  | { kind: 'event'; id: string; text: string; changeId?: string }
  | { kind: 'questions'; id: string; set: QuestionSet; answered: Answers | null; next?: boolean };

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
  items: ChatItem[];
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
  parts: PartRecord[];
  base: 'sdk' | null;
  partRounds: PartRound[];
  images: ProductImage[];
  imageUrls: Record<string, string>;
  designImageUrls: Record<string, string>;
  dataSets: ProductDataSet[];
  dataRows: Record<string, DataRow[]>;
  settled: { kind: 'section' | 'part' | 'new' | 'component'; targetId: string; number: number }[];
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
    context: string | null;
    contextSection: string | null;
    contextComponent: string | null;
    commentIds: string[];
  }) => Promise<void>;
  answer: (request: { key: string; productId: string | null; answers: Answers; text: string }) => Promise<void>;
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
  addComment: (request: { key: string; productId: string; comment: CommentDraft }) => Promise<void>;
  updateComment: (request: { key: string; productId: string; id: string; text: string }) => Promise<void>;
  deleteComment: (request: { key: string; productId: string; id: string }) => Promise<void>;
  setPartReason: (request: { key: string; productId: string; partId: string; reason: string }) => Promise<void>;
  swapImage: (request: {
    key: string;
    productId: string;
    id: string;
    name: string;
    bytes: Uint8Array;
  }) => Promise<void>;
  setDataRows: (request: { key: string; productId: string; id: string; rows: DataRow[] }) => Promise<void>;
  removePrinciple: (request: { key: string; productId: string; text: string }) => Promise<void>;
  forceBoardStates: () => Promise<void>;
  releaseBoardStates: () => Promise<void>;
  onEvent: (listener: (event: StudioEvent) => void) => () => void;
};

type Action =
  | StudioEvent
  | { key: string; type: 'open'; productId: string | null; step: GuideStep }
  | { key: string; type: 'sent'; kind: 'user' | 'event'; text: string; comments?: StudioComment[]; settles?: boolean }
  | { key: string; type: 'answered'; itemId: string; answers: Answers; text: string }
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

const chatReduce = (chat: Chat, action: Action): Chat => {
  switch (action.type) {
    case 'text':
      return { ...chat, items: upsert(chat.items, { kind: 'agent', id: action.id, text: action.text }) };
    case 'history':
      return chat.items.length ? chat : { ...chat, items: withoutActivityLines(action.items) };
    case 'busy':
      return {
        ...chat,
        busy: action.busy,
        status: null,
        round: null,
        items: action.busy ? chat.items : withoutActivityLines(chat.items),
      };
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
        parts: action.parts ?? [],
        base: action.base ?? null,
        partRounds: action.partRounds ?? [],
        images: action.images ?? [],
        imageUrls: action.imageUrls ?? {},
        designImageUrls: action.designImageUrls ?? {},
        dataSets: action.dataSets ?? [],
        dataRows: action.dataRows ?? {},
        settled: action.settled ?? [],
        comments: action.comments,
        adoptedUpTo: action.adoptedUpTo ?? {},
        undoId: action.undoId ?? null,
      };
    case 'sent':
      return {
        ...chat,
        busy: true,
        status: chat.busy ? chat.status : null,
        round: chat.busy ? chat.round : null,
        items: [
          ...(action.settles
            ? withoutOpenQuestions(chat.items)
            : action.kind === 'user'
              ? withoutNextPages(chat.items)
              : chat.items),
          action.kind === 'user' && action.comments?.length
            ? { kind: 'user', id: nextId(), text: action.text, comments: action.comments }
            : { kind: action.kind, id: nextId(), text: action.text },
        ],
      };
    case 'noted':
      return {
        ...chat,
        items: [...chat.items, { kind: 'event', id: nextId(), text: action.text, changeId: action.changeId }],
      };
    case 'next-page-answered':
      return {
        ...chat,
        items: chat.items.map((item) =>
          item.id === action.itemId && item.kind === 'questions' ? { ...item, answered: action.answers } : item,
        ),
      };
    case 'answered':
      return {
        ...chat,
        busy: true,
        status: null,
        round: null,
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
      items: [],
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
      parts: [],
      base: null,
      partRounds: [],
      images: [],
      imageUrls: {},
      designImageUrls: {},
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

class StudioBridge {
  private document = inject(DOCUMENT);
  private api = (() => {
    const exposed = (this.document.defaultView as (Window & { studioV3?: StudioApi }) | null)?.studioV3;
    return exposed ? unwrapIpcErrors(exposed) : null;
  })();
  private requests$ = new Subject<Observable<Action>>();
  private local$ = new Subject<Action>();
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
      const { productId, step, pageId, zoom } = change;
      this.view = {
        productId,
        steps: productId && step ? { ...view.steps, [productId]: step } : view.steps,
        zooms:
          productId && step && zoom ? { ...view.zooms, [zoomKeyOf({ productId, step, pageId })]: zoom } : view.zooms,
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
    if (productId) this.call(chat.key, (api) => api.addComment({ key: chat.key, productId, comment }));
  }

  public forceBoardStates() {
    void this.api?.forceBoardStates();
  }

  public releaseBoardStates() {
    void this.api?.releaseBoardStates();
  }

  public setPartReason(chat: Chat, request: { partId: string; reason: string }) {
    const productId = chat.productId;
    if (productId) this.call(chat.key, (api) => api.setPartReason({ key: chat.key, productId, ...request }));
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

  /** Sends the text and the drafts `comments` as one message; the drafts become sent comments. */
  public send(
    chat: Chat,
    message: {
      text: string;
      step: GuideStep | null;
      context: string | null;
      contextSection?: string | null;
      contextComponent?: string | null;
      comments?: StudioComment[];
    },
  ) {
    const { text, step, context, contextSection = null, contextComponent = null, comments = [] } = message;
    const commentIds = comments.map((comment) => comment.id);
    this.local$.next({ key: chat.key, type: 'sent', kind: 'user', text, comments });
    this.call(chat.key, (api) =>
      api.send({
        key: chat.key,
        productId: chat.productId,
        text,
        step,
        context,
        contextSection,
        contextComponent,
        commentIds,
      }),
    );
  }

  public answer(chat: Chat, input: { itemId: string; answers: Answers; text: string }) {
    const { itemId, answers, text } = input;
    this.local$.next({ key: chat.key, type: 'answered', itemId, answers, text });
    this.call(chat.key, (api) => api.answer({ key: chat.key, productId: chat.productId, answers, text }));
  }

  public answerNextPage(chat: Chat, { itemId, answers }: { itemId: string; answers: Answers }) {
    const productId = chat.productId;
    if (!productId) return;

    this.local$.next({ key: chat.key, type: 'next-page-answered', itemId, answers });
    this.call(chat.key, (api) => api.answerNextPage({ key: chat.key, productId, answers }));
  }

  private call(key: string, request: (api: StudioApi) => Promise<void>) {
    const api = this.api;
    if (!api) return;

    this.requests$.next(
      from(request(api)).pipe(
        mergeMap(() => EMPTY as Observable<Action>),
        catchError((error: unknown) =>
          from<Action[]>([
            { key, type: 'error', text: error instanceof Error ? error.message : String(error) },
            { key, type: 'busy', busy: false },
          ]),
        ),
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
