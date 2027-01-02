import {
  afterRenderEffect,
  ApplicationRef,
  booleanAttribute,
  Component,
  computed,
  ChangeDetectorRef,
  ComponentRef,
  createComponent,
  DestroyRef,
  CSP_NONCE,
  DOCUMENT,
  effect,
  ElementRef,
  EnvironmentInjector,
  ErrorHandler,
  inject,
  Injector,
  input,
  linkedSignal,
  NgZone,
  RendererFactory2,
  signal,
  viewChildren,
  Type,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  Observable,
  distinctUntilChanged,
  animationFrames,
  animationFrameScheduler,
  auditTime,
  catchError,
  EMPTY,
  filter,
  finalize,
  fromEvent,
  map,
  merge,
  of,
  skip,
  Subject,
  switchMap,
  take,
  takeUntil,
  takeWhile,
  tap,
  throwError,
} from 'rxjs';
import { injectRenderer, signalElementMutations } from '@ethlete/core';
import { FrameDevice, labelUnitOf, observeBorderBoxes } from '../app/canvas-layout';
import { DESIGN_DEVICES, PAGE_PHONE_W } from '../app/design-devices';
import { markCurrentPage, pageIdOfPath } from '../app/current-page';
import { designHostStyleOf, productThemesOf, withoutThemeVars } from '../app/direction-theme';
import { sectionLabelOf, sectionOfPart, sectionPartIdOf } from '../app/explorer-tree';
import {
  Direction,
  PairRow,
  Pairing,
  PaletteColors,
  ProductDataSet,
  SiteIcons,
  SpacingScale,
  StartPage,
} from '../app/studio-state';
import { SdkDrawn } from '../app/sdk-screen';
import { aloneElementAt, aloneElementPathAt } from './alone-outline-dom';
import { LocalRect } from './free-page-frame';
import { isDrawn } from './page-outline-dom';
import { rectHolds, shownRectOf } from '../app/canvas-layout';
import { shownPageIdOf } from '../app/current-page';
import { clipAround, openAreaOf, openAreasIn, openAreasOver } from './open-areas-dom';
import { pageElementAt } from './opened-outline';
import { pressedFileIn, sourceFileOf } from './pressed-file';
import { FollowedPiece, followedElementIn } from './followed-piece';
import { foundationsOf, ValueRow, valueRowsOf } from '../app/element-values';
import { drawnValuesOf } from './drawn-values';
import {
  areStatesForced,
  dropStates,
  forgetForced,
  isShownAsNamed,
  markStates,
  NamedState,
  stillCopyOf,
  WHEN_ATTRIBUTE,
} from './browser-states';
import { componentTrial, placeElementOf } from './component-trial';
import { ShownEntries, ShownInputs } from '../app/component-inputs';
import {
  AloneBox,
  AloneTarget,
  aloneBoxOf,
  aloneBoxPartsOf,
  drawingBoxOf,
  EVEN_GROUND_ATTRIBUTE,
  groundsBeyondPageOf,
  isSameBox,
  showBausteinAlone,
  showPageWhole,
  shownUseIn,
  tableUseSizeOf,
} from './baustein-alone';
import { STUDIO_ASSETS, studioAssetsOf } from './design-assets';
import { STUDIO_BRAND, studioBrandOf } from './design-brand';
import { STUDIO_DATA, STUDIO_FRAME, STUDIO_OWN_SETS, StudioData } from './design-data';
import { frameConditionOf } from './frame-condition';
import { Pressed, pressInFrame$ } from './frame-press';
import { bausteinFileOf, bausteinFolderOf, folderOf } from './design-frame-urls';
import { drawCountOf, errorTextOf, injectDesignFrames } from './design-frames';
import { provideFrameErrors } from './frame-errors';
import { DesignCompileError, importDesign$ } from './design-import';
import { evenGroundOf } from './alone-ground';
import { injectGroundChanges } from './logo-ground';
import { MarkedComponent } from '../app/canvas-messages';
import { SoughtPlaces } from '../app/used-places';
import { soughtElementsOf } from './sought-places-dom';
import { freeSectionDomOf, renderedSectionAt, sdkNameAtIn } from './free-section-dom';
import { hasFrameModal } from './frame-modals';
import { createFrameOverlays } from './frame-overlays';
import { frameCssOf, frameThemeDirectivesOf, provideFrameThemes } from './frame-themes';
import { watchMoves } from './marked-motion';
import { injectCanvasZoom } from './canvas-zoom';
import { drawingPlaceIn, drawingScreenIn, keepRoomIn, keepWidthIn, openDrawingIn } from './drawing-place';
import { carryWrittenSizes, sizeByPlaceIn } from './drawing-size';
import { EndlessMotions, inClockOf, keepRealTime, PageClock } from './page-clock';
import { canvasTimer$, pageRest$ } from './page-rest';
import { runtimeErrorText$ } from './runtime-error-text';
import { elementsAtPath } from './source-place';
import { InputValue } from '../app/component-inputs';
import { leaveOut, widenTitles } from './sdk-use-left';
import { firstOriginOf, laidOutOf, makeRoomFor, Opened, openedBoxesOf, placeUses } from './sdk-use-place';
import {
  layOutValueTables,
  PAIR_ROWS,
  pairRowsIn,
  pairsIn,
  sizeTitles,
  stackableValueTablesIn,
  USE_TRIED_ATTRIBUTE,
} from './sdk-use-rows';
import { sdkSettingsOf } from './sdk-settings';
import { sourcePlaceTextOf } from './source-mark';
import { isValueTable, layGroundUnder } from './table-ground';
import { keepNamesReadable$, namesOnGroundOf } from './table-names';
import { FONT_LOADS } from './new-fonts';

/** Only for a change that never reaches the window: its page is then drawn as the window has it. */
const STANDING_WAIT = 3000;

const painted$ = () => animationFrames().pipe(skip(1), take(1));

const componentOf = (module: Record<string, unknown>) => {
  const found = Object.values(module).find((value) => typeof value === 'function' && 'ɵcmp' in value);
  if (!found) throw new Error('Die Datei exportiert keine Angular-Komponente');

  return found as unknown as Type<unknown>;
};

const GUARDED = new WeakSet<object>();

type OwnSetsSource = { file: string; text: string; reader: string | null };
type OnDestroy = DestroyRef['onDestroy'];

type ComponentDef = {
  id: string;
  selectors: readonly (readonly unknown[])[];
  directiveDefs: readonly ComponentDef[] | (() => readonly ComponentDef[]) | null;
  consts?: readonly unknown[] | (() => unknown) | null;
};

const defOf = (type: Type<unknown>) => (type as unknown as { ɵcmp: ComponentDef }).ɵcmp;

const bausteinDefsIn = (file: string, type: Type<unknown>) => {
  const folders = new Map<string, ComponentDef>();
  const visit = ({ directiveDefs }: ComponentDef) => {
    for (const def of (typeof directiveDefs === 'function' ? directiveDefs() : directiveDefs) ?? []) {
      for (const attribute of def.selectors.flat()) {
        const folder = typeof attribute === 'string' ? bausteinFolderOf(file, attribute) : null;
        if (!folder || folders.has(folder)) continue;
        folders.set(folder, def);
        visit(def);
      }
    }
  };
  visit(defOf(type));

  return folders;
};

const bausteinFoldersIn = (file: string, type: Type<unknown>) => [...bausteinDefsIn(file, type).keys()];

const ALONE_WAIT = 3000;
const NOT_DRAWN_LIMIT = 500;
/** How long the window may take to force the states; after it the note stands in place of the drawing. */
const STATES_WAIT = 3000;

/** Whether a template of `type` in `file`, or of a Baustein in it, names a state of the browser. */
const namesState = (file: string, type: Type<unknown>) =>
  [defOf(type), ...bausteinDefsIn(file, type).values()].some(({ consts }) => {
    const all = (typeof consts === 'function' ? consts() : consts) as readonly unknown[] | null | undefined;

    return JSON.stringify(all ?? []).includes(`"${WHEN_ATTRIBUTE}"`);
  });

/** Whether the page of `type` was compiled from the templates `alone` counts its places in. */
const isInStep = (alone: Exclude<AloneTarget, string>, type: Type<unknown>) => {
  const places = new Set<unknown>();
  const visited = new Set<ComponentDef>();
  const collect = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (typeof value === 'string') places.add(value);
  };
  const visit = (def: ComponentDef) => {
    if (visited.has(def)) return;
    visited.add(def);
    collect(typeof def.consts === 'function' ? def.consts() : def.consts);
    const { directiveDefs } = def;
    ((typeof directiveDefs === 'function' ? directiveDefs() : directiveDefs) ?? []).forEach(visit);
  };
  visit(defOf(type));

  return alone.every((path) => path.every((place) => places.has(sourcePlaceTextOf(place))));
};

const isPlacedIn = (attribute: string, { file, type }: { file: string; type: Type<unknown> }) => {
  const folder = bausteinFolderOf(file, attribute);

  return !!folder && bausteinFoldersIn(file, type).includes(folder);
};

const firstLineOf = (error: unknown) => (error instanceof Error ? error.message : String(error)).split('\n')[0] ?? '';

const rowsTextOf = (sets: readonly Pick<ProductDataSet, 'id' | 'rows'>[]) =>
  JSON.stringify(Object.fromEntries(sets.map(({ id, rows }) => [id, rows])));
const rowsOfText = (text: string): StudioData => Object.assign(Object.create(null), JSON.parse(text));

const originOf = ({ origin }: { origin?: unknown }) => (origin instanceof Event ? origin.target : origin);

@Component({
  selector: 'et-design-component-site',
  template: `
    @if (error(); as error) {
      <p
        [hidden]="grows()"
        [style.--studio-label-unit]="labelUnit()"
        class="m-0 p-[1em] text-[length:calc(var(--text-base)*var(--studio-label-unit))] leading-normal text-red-400"
      >
        Wegen eines Fehlers wird hier nichts gezeichnet.
      </p>
      <!-- round-render reads the text of this hidden box for the agent's repair -->
      <pre [attr.data-design-error]="frameId()" hidden>{{ error }}</pre>
    }
    <div
      [class.contents]="!alone()"
      [class.overflow-clip]="alone()"
      [class.relative]="alone()"
      [style.width.px]="alone() ? (aloneBox()?.width ?? 0) : null"
      [style.height.px]="alone() ? (aloneBox()?.height ?? 0) : null"
      [style.clip-path]="aloneBox()?.clip"
    >
      @for (ground of grounds(); track $index) {
        <div [style]="ground" class="absolute box-content border-solid border-transparent"></div>
      }
      <div
        #host
        [attr.data-design-host]="layer() === 0 ? frameId() : keptMark()"
        [attr.data-kept-page]="layer() === 0 ? null : keptMark()"
        [attr.data-free-root]="freePage() ? '' : null"
        [style]="hostStyle()"
        [attr.data-studio-page-width]="alone() ? (ownWidth() ?? width()) : null"
        [style.width.px]="alone() ? (ownWidth() ?? width()) : null"
        [style.--studio-screen-vw.px]="vwOfOwnWidth()"
        [style.min-height.px]="screenBottom()"
        [style.transform]="pageShift()"
        [style.--studio-shift-left.px]="alone() ? -(aloneBox()?.left ?? 0) : null"
        [style.--studio-shift-top.px]="alone() ? -(aloneBox()?.top ?? 0) : null"
        (transitionend)="measureAfterMotion()"
        (animationend)="measureAfterMotion()"
      ></div>
      <div
        #spare
        [attr.data-design-host]="layer() === 1 ? frameId() : keptMark()"
        [attr.data-kept-page]="layer() === 1 ? null : keptMark()"
        [attr.data-free-root]="freePage() ? '' : null"
        [style]="hostStyle()"
        [attr.data-studio-page-width]="alone() ? (ownWidth() ?? width()) : null"
        [style.width.px]="alone() ? (ownWidth() ?? width()) : null"
        [style.--studio-screen-vw.px]="vwOfOwnWidth()"
        [style.min-height.px]="screenBottom()"
        [style.transform]="pageShift()"
        [style.--studio-shift-left.px]="alone() ? -(aloneBox()?.left ?? 0) : null"
        [style.--studio-shift-top.px]="alone() ? -(aloneBox()?.top ?? 0) : null"
        (transitionend)="measureAfterMotion()"
        (animationend)="measureAfterMotion()"
      ></div>
    </div>
    @if (aloneMissing()) {
      <p
        [style.--studio-label-unit]="labelUnit()"
        [attr.data-alone-missing]="frameId()"
        class="m-0 p-[1em] text-[length:calc(var(--text-base)*var(--studio-label-unit))] leading-normal text-et-surface-text-muted"
      >
        {{
          aloneUse()
            ? 'Keine Seite zeigt diese Komponente gerade.'
            : 'Die Seite zeigt diese Komponente auf diesem Gerät gerade nicht.'
        }}
      </p>
    }
    @if (sectionError(); as sectionError) {
      <pre
        [attr.data-section-error]="frameId()"
        class="absolute inset-x-0 top-0 m-0 bg-et-surface-background p-4 font-mono text-sm whitespace-pre-wrap text-red-400"
        >{{ sectionError }}</pre>
    }
    <div class="contents in-data-screen:invisible">
      @for (rect of markedRects(); track $index) {
        <div
          #markBox
          [style.left.px]="rect.left"
          [style.top.px]="rect.top"
          [style.width.px]="rect.width"
          [style.height.px]="rect.height"
          [style.clip-path]="rect.clip"
          class="pointer-events-none absolute outline-4 -outline-offset-4 outline-et-tone-brand-fill"
        ></div>
      }
      @for (block of dataBlocks(); track block.set) {
        <div
          [style.left.px]="block.rect.left"
          [style.top.px]="block.rect.top"
          [style.width.px]="block.rect.width"
          [style.height.px]="block.rect.height"
          class="pointer-events-none absolute outline-2 outline-offset-4 outline-et-tone-brand-fill outline-dashed"
          data-set-outline
        ></div>
        <span
          #setBadge
          [style.left.px]="block.rect.left"
          [style.top.px]="block.badgeTop"
          [style.height.px]="DATA_BADGE_HEIGHT"
          [attr.data-set-badge]="block.set"
          class="pointer-events-none absolute z-10 block w-fit rounded-sm bg-et-tone-brand-fill px-1.5 py-0.5 text-xs leading-4 whitespace-nowrap text-et-tone-brand-on-fill"
          >Serverdaten · {{ block.name }}</span
        >
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'relative block',
    '[attr.data-press-missing]': 'pressMissing()',
    '[attr.data-ready]': '(ready() && !isPlacing()) || null',
  },
})
export class DesignComponentSiteComponent {
  private appRef = inject(ApplicationRef);
  private environment = inject(EnvironmentInjector);
  private zone = inject(NgZone);
  private errorHandler = inject(ErrorHandler);

  private injector = inject(Injector);
  private frames = injectDesignFrames();
  private destroyRef = inject(DestroyRef);
  private renderer = injectRenderer();
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private groundChanges = injectGroundChanges();
  private zoom = injectCanvasZoom();
  public file = input.required<string>();
  public linkedPageId = input<string | null>(null);
  public templateError = input<string | null>(null);
  /** Whether the agent still writes the page: an error then stays unseen, and the last page that ran stands. */
  public grows = input(false);
  public frameId = input.required<string>();
  /** Whether the frame is drawn unseen for the next view. */
  public isNext = input(false, { transform: booleanAttribute });
  /** Stays the same when a frame drawn unseen becomes a shown one and takes another `frameId`. */
  public frameKey = input.required<string>();
  /** A page the person left: it stays mounted, and nothing of it runs. */
  public isKept = input(false);
  /** A drawing nobody sees, mounted to learn its `missingState`. */
  public isChecked = input(false, { transform: booleanAttribute });
  public direction = input.required<Direction>();
  public palette = input<PaletteColors | null>(null);
  public typography = input<Pairing | null>(null);
  public spacing = input<SpacingScale | null>(null);
  public page = input<StartPage | null>(null);
  /** Whether the product builds on the SDK: its palette is then registered as SDK themes. */
  public sdkBase = input(false);
  public measuresOpened = input(false);
  public comparesDrawings = input(false);
  public marked = input<string | null>(null);
  /** The component place in the marked section that carries the mark instead of it. */
  public markedComponent = input<MarkedComponent | null>(null);
  /** The uses of one component that carry the mark in the marked section where it draws them. */
  public markedUses = input<SoughtPlaces | null>(null);
  /** The element that carries the mark: its path in the Baustein shown alone, or its place in the page. */
  public markedElement = input<readonly number[] | string | null>(null);
  /** What is open over the page and carries the mark, or holds what does. */
  public markedOpen = input<{ key: string; isInside: boolean } | null>(null);
  public followed = input<FollowedPiece | null>(null);
  public isMoving = input(false);
  public isAnyMoving = input(false);
  /** What to show alone, out of the page it is placed on. */
  public alone = input<AloneTarget | null>(null);
  public aloneUse = input<StartPage['aloneUse'] | null>(null);
  public trial = input<NonNullable<StartPage['trial']> | null>(null);
  public dataSets = input<readonly ProductDataSet[]>([]);
  public imageUrls = input<Readonly<Record<string, string>>>({});
  public icons = input<SiteIcons | null>(null);
  public logo = input<string | null>(null);
  public logoInverse = input<string | null>(null);
  public device = input.required<FrameDevice>();
  public width = input.required<number>();
  private firstHost = viewChild.required<ElementRef<HTMLElement>>('host');
  private spareHost = viewChild.required<ElementRef<HTMLElement>>('spare');
  private setBadges = viewChildren<ElementRef<HTMLElement>>('setBadge');
  /** The boxes drawn around what is marked. */
  public markBoxes = viewChildren<ElementRef<HTMLElement>>('markBox');
  /** The words that name a browser state nothing in the drawing can have; null when there are none or it is not known, undefined until then. */
  public missingState = signal<string | null | undefined>(undefined);
  protected layer = signal<0 | 1>(0);
  /** Invariant: the styles of a page apply only under `data-design-host`, so the kept page has it as long as it is seen. */
  protected keptMark = signal<'' | null>(null);
  private host = computed(() => (this.layer() === 0 ? this.firstHost() : this.spareHost()));
  /** The picture that stays to be seen while the next one takes its state of the browser. */
  private kept: { ref: ComponentRef<unknown> | null; endClock: (() => void) | null } | null = null;
  private isUnseen = false;
  /** Whether the page in `ref` was painted without an error. */
  private hasRun = false;
  private namedState: NamedState | null = null;
  private haveDrawingsMoved = false;
  private isAwaitingStates = false;
  /** `error` says that the state was not shown, which a late answer of the window can still change. */
  private isStateNote = false;
  private woken$ = new Subject<void>();
  /** From the rest of a drawing in a state of the browser until it shows that state again. */
  private areStatesLost = signal(false);
  private rebuilt$ = new Subject<void>();
  private replaced$ = new Subject<void>();
  /** The values the page gives the component shown alone, without those tried out on it. */
  public shownInputs = signal<ShownInputs | null>(null, { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  public shownEntries = signal<ShownEntries | null>(null, {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  private componentTrial = componentTrial();
  private drawingTrials = new WeakMap<Element, ReturnType<typeof componentTrial>>();

  /** The product's data sets, under those the variant of the page brings along. */
  private shownSets = computed(() => {
    const own = this.page()?.component?.dataSets ?? [];

    return [...this.dataSets().filter(({ id }) => !own.some((set) => set.id === id)), ...own];
  });
  /** The rows as Studio sent them. A design writes to its rows, so they are no measure for whether Studio sent others. */
  private sentRows = computed(() => rowsTextOf(this.dataSets()));
  private sentFrameData = computed(() =>
    JSON.stringify(this.page()?.component?.frameData ?? { rows: {}, renamed: {} }),
  );
  private ownSetsReader = computed(() => this.page()?.component?.setsReader ?? null);
  private ownSetsSource = computed(() => ({
    file: this.file(),
    text: this.sentFrameData(),
    reader: this.ownSetsReader(),
  }));
  /** The trial as Studio sent it: each message of Studio brings an equal one along, also the one after an error. */
  private sentTrial = computed(() => JSON.stringify(this.trial()));
  private themes = computed(() => (this.sdkBase() ? productThemesOf(this.direction(), this.palette()) : null), {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  protected hostStyle = computed(() => {
    const palette = this.palette();
    const style = designHostStyleOf(this.direction(), {
      palette,
      typography: this.typography(),
      spacing: this.spacing(),
    });
    if (!this.sdkBase()) return style;

    return { ...withoutThemeVars(style), ...(palette && { '--accent': palette.accent }) };
  });
  private frameCss = computed(() => frameCssOf(this.frameKey(), this.themes()));
  private press = computed(() => this.page()?.component?.condition?.press ?? [], {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  private condition = computed(() => this.page()?.component?.condition ?? null, {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  private held: ReturnType<typeof frameConditionOf> | null = null;
  private pressed: Pressed | null = null;
  private pressedFile: string | null = null;
  public isRedrawing = signal(false);
  protected pressMissing = signal<string | null>(null);
  private ref: ComponentRef<unknown> | null = null;
  private type: Type<unknown> | null = null;
  /** The file of the component mounted now; it trails `file` while the next one loads. */
  public mountedFile: string | null = null;
  /** The file this frame shows, drawn or as its error; it trails `file` while the next one loads. */
  public shownFile = signal<string | null>(null);
  /** With `waits` the page that stands stays until the class has the files as they are now. */
  private mounts$ = new Subject<{ file: string; source: string; refusal: string | null; waits?: boolean }>();
  protected error = signal<string | null>(null);
  private hasRuntimeError = false;
  private mountedAt = 0;
  private placings$ = new Subject<{ error: unknown; text: string } | null>();
  /** Whether the error shown still waits for its place in the html. */
  protected isPlacing = signal(false);
  protected ready = signal(false);
  protected freePage = signal(false);
  protected aloneMissing = signal(false);
  public showsNote = computed(() => (this.error() !== null && !this.grows()) || this.aloneMissing());
  /** What a note is multiplied by to stand as large as the names of the frames. */
  protected labelUnit = computed(() => labelUnitOf(this.isNext() ? this.zoom.next() : this.zoom.shown()));
  /** The width of the screen the shown drawing is seen on, which its media queries and `vw` follow; null for that of the device. */
  protected ownWidth = signal<number | null>(null);
  private useWidth = signal<number | null>(null);
  /** The width of the page the component is shown out of: that of the phone where the page of this device does not show it. */
  public alonePageWidth = computed(() => this.useWidth() ?? this.width());
  protected vwOfOwnWidth = computed(() => {
    const width = this.alone() ? this.ownWidth() : null;

    return width === null ? null : width / 100;
  });
  /** The drawing this frame shows, by the agent or from a use, and the attribute of what it draws; null for a table. */
  private framedDrawing = signal<{ drawing: HTMLElement; attribute: string } | null>(null);
  private valueTable = signal<HTMLElement | null>(null);
  private tableNames$ = new Subject<ReturnType<typeof namesOnGroundOf>>();
  private measuredAlone = signal<AloneBox | null>(null, { equal: isSameBox });
  /** The size of one component in the table of inputs this frame shows; null when it shows none. */
  public tableUseSize = signal<{ width: number; height: number } | null>(null, {
    equal: (a, b) => a?.width === b?.width && a?.height === b?.height,
  });
  private stopAloneWatch: (() => void) | null = null;
  private watchAlone: (() => void) | null = null;
  private isMeasureDue = false;
  private areFontsDue = false;
  private measureAlone: (() => void) | null = null;
  private measureTable: (() => void) | null = null;
  private alone$ = toObservable(this.alone);
  private shownAlone: AloneTarget | null = null;
  private shownFor: readonly unknown[] = [];
  private triedIn: HTMLElement | null = null;
  // eslint-disable-next-line ethlete/no-native-observers -- `showAlone` takes the changes it has seen out of it
  private aloneChanges = new MutationObserver((changes) => this.showAloneAfter(changes));
  /** An update of the page's template rebuilds it without the alone marks, which hides it all; an effect would set them again only after a frame was painted. */
  // eslint-disable-next-line ethlete/no-native-observers -- the signal utility reports in an effect, a frame too late
  private rebuilds = new MutationObserver((changes) => this.showRebuilt(changes));
  /** What the frame found of the use it shows alone; null until it knows. */
  public aloneDrawn = signal<SdkDrawn | null>(null, { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  private notDrawn$ = new Subject<string | null>();
  private measuredFor$ = new Subject<{ key: string; attribute: string } | null>();
  /** Whether the page mounted last is painted, with all that had to be pressed in it. */
  private isDrawn = false;
  private isMountComing = false;
  private endless = new EndlessMotions();
  private endClock: (() => void) | null = null;
  private clock: PageClock | null = null;
  private stopRouting: (() => void) | null = null;
  private aloneWaits$ = new Subject<boolean>();
  private isAloneWaiting = false;
  private isAloneWaitOver = false;
  private layoutCount = signal(0);
  private motionCount = signal(0);
  protected readonly DATA_BADGE_HEIGHT = 20;
  private badgeWidths = signal(new Map<string, number>(), {
    equal: (a, b) => a.size === b.size && [...a].every(([set, width]) => b.get(set) === width),
  });
  private isSdkDrawing = computed(() => !!this.page()?.drawingOf?.startsWith('sdk-'));
  public readonly overlays = createFrameOverlays(this.elementRef.nativeElement, {
    growsWithOpened: (origin) => this.isSdkDrawing() || (!!this.page()?.drawingOf && !!origin),
  });
  private hasRoomForOpened = signal(false);
  private openedInRoom: readonly Opened[] = [];
  private stopRoomWatch: (() => void) | null = null;
  private isScreenUsed = computed(
    () =>
      (!!this.overlays.openOverlays().length && !this.hasRoomForOpened()) || hasFrameModal(this.host().nativeElement),
  );
  /** The Baustein shown alone, as the page draws it; null while the frame shows none. */
  public aloneBox = computed(() => {
    const box = this.alone() && !this.error() ? this.measuredAlone() : null;
    if (!box || !this.isScreenUsed()) return box;
    const height = DESIGN_DEVICES[this.device()].height;
    if (this.framedDrawing())
      return {
        left: 0,
        top: 0,
        width: Math.max(box.left + box.width, this.ownWidth() ?? this.width()),
        height: Math.max(box.top + box.height, height),
      };

    return {
      ...box,
      clip: undefined,
      width: Math.max(box.width, this.width()),
      height: Math.max(box.height, height),
    };
  });
  private pageStart = computed(() => {
    const box = this.aloneBox();

    return box && `${box.left} ${box.top}`;
  });
  protected grounds = signal<Record<string, string>[]>([], {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  public aloneWidth = computed(() => {
    if (!this.alone()) return null;

    return this.aloneBox()?.width ?? (this.aloneMissing() || this.error() ? this.width() : null);
  });
  /** Whether this frame came to an end: its page is drawn, the component it looks for is measured or absent, or it failed. */
  public isFinished = computed(() => {
    if (!this.ready() || this.isPlacing() || this.areStatesLost()) return false;
    if (this.error() !== null || !this.alone()) return true;
    const use = this.aloneUse();
    const drawn = this.aloneDrawn();
    if (use && drawn?.key !== use.key) return false;

    return this.aloneWidth() !== null || (use ? drawn?.settings === null : this.aloneMissing());
  });
  protected screenBottom = computed(() => {
    const box = this.aloneBox();

    return box && this.isScreenUsed() ? box.top + box.height : null;
  });
  protected pageShift = computed(() => {
    const alone = this.aloneBox();

    return alone ? `translate(${-alone.left}px, ${-alone.top}px)` : null;
  });
  public readonly sectionDom = freeSectionDomOf(this.elementRef.nativeElement, {
    isEnabled: () => this.freePage(),
    page: () => this.pageElement(),
  });
  protected sectionError = computed(() => {
    this.layoutCount();

    return this.ready() && !this.error() && !this.alone() ? (this.sectionDom.read()?.error ?? null) : null;
  });
  protected markedRects = computed((): (LocalRect & { clip?: string | null })[] => {
    if (this.isMoving()) return [];
    this.layoutCount();
    this.motionCount();

    const followed = this.followedElement();
    if (followed !== undefined) {
      const rect = followed && this.sectionDom.shownLocalRectOf(followed);

      return followed && rect ? this.uncovered([rect], [followed]) : [];
    }
    if (this.alone() && this.markedElement()) {
      const element = this.markedAloneElement();

      return [element && this.sectionDom.shownLocalRectOf(element)].filter((rect) => !!rect);
    }
    if (!this.freePage()) return [];
    const open = this.markedOpen();
    const area = open && openAreaOf(this.pageElement(), open.key);
    const areaRect = area && this.sectionDom.localRectOf(area.element, area.rect);
    const areaRects = area && areaRect ? this.uncovered([areaRect], [area.element]) : [];
    if (open && !open.isInside) return areaRects;
    const inPage = this.markedPageElement();
    const shown = inPage && this.sectionDom.shownLocalRectOf(inPage);
    if (shown) return this.uncovered([shown], [inPage]);
    const uses = this.markedUseElements();
    const useRects = uses.flatMap((element) => this.sectionDom.shownLocalRectOf(element) ?? []);
    if (useRects.length) return this.uncovered(useRects, uses);
    const component = this.markedComponent();
    if (open && !component) return areaRects;
    const rect = component
      ? this.sectionDom.shownComponentOf(this.marked(), component)?.rect
      : this.sectionDom.markedRectOf(this.marked());

    return rect ? this.uncovered([rect], this.sectionDom.markedElementsOf(this.marked(), component)) : areaRects;
  });
  /** The marked element with its values by the names of the foundations; null while no element is marked. */
  public markedValues = signal<{ element: HTMLElement; rows: ValueRow[] } | null>(null, {
    equal: (a, b) => a?.element === b?.element && JSON.stringify(a?.rows) === JSON.stringify(b?.rows),
  });
  /** The section or component a click with the inspecting key chose as a whole; a plain click shows no values. */
  public inspectedRoot = signal<Element | null>(null);
  private isRootMarked = false;
  private foundations = computed(() =>
    foundationsOf(this.direction(), {
      palette: this.palette(),
      typography: this.typography(),
      spacing: this.spacing(),
      themes: this.themes(),
    }),
  );
  protected dataBlocks = computed(() => {
    this.layoutCount();
    this.motionCount();
    const open = this.markedOpen();
    if (this.isAnyMoving() || !this.freePage() || (open && !open.isInside)) return [];

    const blocks = this.sectionDom.dataBlocksOf(this.marked()).sort((a, b) => a.rect.top - b.rect.top);
    if (!blocks.length) return [];

    const sets = this.shownSets();
    const widths = this.badgeWidths();
    const placed: { left: number; right: number; top: number }[] = [];

    return blocks.map((block) => {
      const { left } = block.rect;
      const right = left + (widths.get(block.set) ?? 0);
      let top = Math.max(0, block.rect.top - this.DATA_BADGE_HEIGHT);
      const covered = () =>
        placed.find(
          (other) => left < other.right && right > other.left && Math.abs(top - other.top) < this.DATA_BADGE_HEIGHT,
        );
      for (let other = covered(); other; other = covered()) top = other.top + this.DATA_BADGE_HEIGHT;
      placed.push({ left, right, top });

      return { ...block, badgeTop: top, name: sets.find((set) => set.id === block.set)?.name ?? block.set };
    });
  });

  public constructor() {
    afterRenderEffect({
      read: () => {
        this.layoutCount();
        this.motionCount();
        this.frameCss();
        this.hostStyle();
        this.groundChanges();
        const followed = this.markedElement() ? this.followedElement() : undefined;
        const element =
          followed === undefined
            ? (this.markedAloneElement() ??
              (this.freePage() ? (this.markedPageElement() ?? this.markedInspectedRoot()) : null))
            : followed;
        this.markedValues.set(
          element instanceof HTMLElement
            ? { element, rows: valueRowsOf(drawnValuesOf(element), this.foundations()) }
            : null,
        );
      },
    });
    afterRenderEffect({
      read: () => {
        // Order: after the page has its new start in the frame. What is open is fixed to the frame, so the move leaves it behind its origin.
        if (this.pageStart() !== null && untracked(this.overlays.openOverlays).length)
          this.host().nativeElement.ownerDocument.defaultView?.dispatchEvent(new Event('scroll'));
      },
    });
    afterRenderEffect({
      read: () => {
        this.dataBlocks();
        this.badgeWidths.set(
          new Map(
            this.setBadges().map(({ nativeElement: badge }) => [badge.dataset['setBadge'] ?? '', badge.offsetWidth]),
          ),
        );
      },
    });
    afterRenderEffect({
      read: () => {
        this.frameCss();
        this.hostStyle();
        this.groundChanges();
        if (this.isKept()) return;
        const box = this.aloneBox();
        const host = this.host().nativeElement;
        const framed = this.framedDrawing();
        const use = framed && shownUseIn(framed.drawing, framed.attribute);
        this.grounds.set(
          !box
            ? []
            : use
              ? [{ inset: '0', 'background-color': evenGroundOf(host, use) }]
              : groundsBeyondPageOf(host, box),
        );
        const table = this.valueTable();
        if (box && table) layGroundUnder(table, { host, box, renderer: this.renderer });
        this.tableNames$.next(box && table ? namesOnGroundOf(table, { host, box }) : null);
      },
    });
    afterRenderEffect({
      read: (onCleanup) => {
        this.layoutCount();
        this.motionCount();
        const followed = this.followedElement();
        const alone = followed ?? this.markedAloneElement();
        const inPage = this.markedPageElement();
        if (!alone && !this.freePage()) return;

        onCleanup(
          watchMoves(
            alone
              ? [alone]
              : [
                  ...(inPage ? [inPage] : []),
                  ...openAreasIn(this.pageElement()).map(({ element }) => element),
                  ...this.markedUseElements(),
                  ...this.sectionDom.markedElementsOf(this.marked(), this.markedComponent()),
                ],
            {
              root: this.elementRef.nativeElement,
              rectOf: this.sectionDom.localRectOf,
              moved: () => this.motionCount.update((count) => count + 1),
            },
          ),
        );
      },
    });
    effect(() => {
      const file = this.file();
      const refusal = this.templateError();
      this.sdkBase();
      untracked(() => this.mounts$.next({ file, source: this.frames.moduleUrlOf(file), refusal }));
    });
    effect(() => {
      this.sentRows();
      this.sentFrameData();
      untracked(() => {
        if (this.hasRuntimeError) this.remount();
      });
    });
    effect(() => {
      this.press();
      this.condition();
      untracked(() => {
        if (this.ref) this.remount();
      });
    });
    effect(() => {
      this.sentTrial();
      untracked(() => {
        if (this.hasRuntimeError) this.remount();
      });
    });
    const document = inject(DOCUMENT);
    const style: HTMLStyleElement = this.renderer.createElement('style');
    const nonce = inject(CSP_NONCE, { optional: true });
    if (nonce) style.nonce = nonce;
    // Workaround: an adopted sheet would come after the SDK's `<style>` with its `@layer`, and Chromium lays the whole
    // document out again for a sheet with an `@layer` that is not the last one.
    document.head.append(style);
    this.destroyRef.onDestroy(() => style.remove());
    effect(() => (style.textContent = this.frameCss()));
    const mutations = signalElementMutations(this.elementRef.nativeElement, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    this.rebuilds.observe(this.elementRef.nativeElement, { subtree: true, childList: true });
    this.destroyRef.onDestroy(() => this.rebuilds.disconnect());
    // Ordering: observes after `rebuilds`, which holds the condition before the drawing is shown.
    this.aloneChanges.observe(this.elementRef.nativeElement, { subtree: true, childList: true, characterData: true });
    this.destroyRef.onDestroy(() => this.aloneChanges.disconnect());
    effect(() => {
      mutations();
      untracked(() => {
        this.showCurrentPage();
        if (!this.shownAlone) this.showAlone();
      });
    });
    const leaving = computed(() => this.page()?.leaving);
    const placeSize = computed(() => this.page()?.placeSize);
    effect(() => {
      const wanted = [this.alone(), this.aloneUse(), this.trial(), leaving(), placeSize()];
      untracked(() => {
        if (wanted.some((one, at) => one !== this.shownFor[at])) this.showAlone();
      });
    });
    const linkStates = signalElementMutations(this.elementRef.nativeElement, {
      subtree: true,
      attributeFilter: ['class', 'aria-current', 'data-page'],
    });
    effect(() => {
      linkStates();
      untracked(() => this.showCurrentPage());
    });
    this.mounts$
      .pipe(
        tap(() => (this.isMountComing = true)),
        switchMap(({ file, source, refusal, waits = false }) =>
          this.free$().pipe(
            tap(() => {
              this.mountedAt = Date.now();
              this.isDrawn = false;
              this.isRedrawing.set(true);
              if (this.error() !== null) this.ready.set(false);
              this.frames.unsettle(this.frameKey(), { redraws: !!this.ref, follows: this.followsPage() });
            }),
            switchMap(() => this.turn$()),
            switchMap(() => (this.ref ? of(undefined) : this.frames.redrawn$())),
            tap(() => {
              if (this.page()?.drawingOf) this.frames.drawingComes(this.frameKey());
            }),
            switchMap(() => (refusal === null ? importDesign$(source) : throwError(() => new Error(refusal)))),
            map(componentOf),
            switchMap((type) => (waits || this.isNext() ? this.standing$(file).pipe(map(() => type)) : of(type))),
            switchMap((type) => this.free$().pipe(map(() => type))),
            switchMap((type) => this.renamedAlone$({ file, type }).pipe(map(() => this.create(type, file)))),
            catchError((error: unknown) =>
              this.free$().pipe(
                map(() => {
                  this.endComingMount();
                  if (!this.grows() || !this.hasRun) this.unmount();
                  this.fail(error, false);
                  this.shownFile.set(file);

                  return null;
                }),
              ),
            ),
            switchMap(() => painted$()),
            switchMap(() => this.press$()),
            switchMap(() => this.drawingsCame$()),
            switchMap(() => this.showStates$()),
          ),
        ),
        tap(() => {
          if (this.error() === null) {
            this.hasRun = !!this.ref;
            this.reveal();
          }
          // Before the frame counts as finished: Studio places the view by the size it has then.
          this.measureAlone?.();
          this.isDrawn = true;
          this.isRedrawing.set(false);
          this.ready.set(true);
          this.frames.settle(this.frameKey());
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
    this.placings$
      .pipe(
        tap((placing) => this.isPlacing.set(!!placing)),
        switchMap((placing) =>
          placing
            ? runtimeErrorText$(placing.error).pipe(
                map((place) => (place ? `${placing.text} (${place})` : placing.text)),
              )
            : EMPTY,
        ),
        tap((text) => {
          this.error.set(text);
          this.isPlacing.set(false);
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
    keepNamesReadable$(this.tableNames$, this.renderer).pipe(takeUntilDestroyed()).subscribe();
    this.rebuilt$
      .pipe(
        // The clock of a replaced page stands still: its wait would end in the note that the state is not shown.
        switchMap(() => this.showStates$().pipe(takeUntil(this.replaced$))),
        takeUntilDestroyed(),
      )
      .subscribe();
    this.woken$
      .pipe(
        switchMap(() => this.showStates$()),
        tap(() => this.areStatesLost.set(false)),
        takeUntilDestroyed(),
      )
      .subscribe();
    this.notDrawn$
      .pipe(
        distinctUntilChanged(),
        switchMap((key) => (key === null ? EMPTY : this.pageRest$().pipe(map(() => key)))),
        tap((key) => {
          this.aloneMissing.set(true);
          this.aloneDrawn.set({ key, settings: null });
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
    this.measuredFor$
      .pipe(
        distinctUntilChanged((a, b) => a?.key === b?.key),
        switchMap((sought) => (sought ? this.pageRest$().pipe(map(() => sought)) : EMPTY)),
        tap(({ key, attribute }) => {
          if (this.error() !== null) return;
          const place = drawingPlaceIn(this.host().nativeElement, { attribute, renderer: this.renderer });
          this.aloneDrawn.set({ key, settings: null, ...(place && { place }) });
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
    effect(() => {
      const use = this.aloneUse();
      if (use?.isMeasured && this.error() !== null)
        this.aloneDrawn.set({ key: use.key, settings: null, isFailed: true });
    });
    this.aloneWaits$
      .pipe(
        switchMap((isWaiting) => (isWaiting ? canvasTimer$(ALONE_WAIT) : EMPTY)),
        tap(() => {
          this.isAloneWaitOver = true;
          this.showAlone();
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
    this.takeErrors();
    effect(() => {
      if (this.grows()) return;
      untracked(() => {
        if (this.error() === null || (!this.hasRun && !this.kept)) return;
        this.error.set(null);
        this.remount({ waits: true });
      });
    });
    effect(() => {
      const isKept = this.isKept();
      untracked(() => (isKept ? this.rest() : this.wake()));
    });
    merge(
      inject(FONT_LOADS).pipe(
        tap((hasNew) => (this.areFontsDue ||= hasNew)),
        filter(() => this.areFontsDue),
      ),
      fromEvent(this.elementRef.nativeElement, 'load', { capture: true }),
      // The alone marks change `visibility` themselves: reacting to that transition would never end.
      merge(
        fromEvent<TransitionEvent>(this.elementRef.nativeElement, 'transitionend').pipe(
          filter(({ propertyName }) => propertyName !== 'visibility'),
        ),
        fromEvent(this.elementRef.nativeElement, 'animationend'),
      ).pipe(filter(() => !this.shownAlone)),
    )
      .pipe(
        auditTime(0, animationFrameScheduler),
        // Nothing can be seen at rest: the first place would be taken for the shown one.
        filter(() => !!this.alone() && !this.isKept()),
        tap(() => this.showAlone()),
        takeUntilDestroyed(),
      )
      .subscribe();
    const stopObserving = observeBorderBoxes([this.elementRef.nativeElement], () =>
      this.layoutCount.update((count) => count + 1),
    );
    this.destroyRef.onDestroy(() => {
      stopObserving();
      this.stopAloneWatch?.();
      this.stopRoomWatch?.();
      this.frames.settle(this.frameKey());
      this.frames.drawingCame(this.frameKey());
      this.stopRouting?.();
      this.dropKept();
      this.unmount();
      if (this.namedState) this.frames.tellStates();
    });
  }

  /** Whether the page stands finished and quiet, so that it can come back as it is. */
  public canRest() {
    return (
      this.isFinished() &&
      this.isDrawn &&
      !this.isRedrawing() &&
      this.error() === null &&
      this.pressMissing() === null &&
      !this.isUnseen &&
      !this.kept &&
      !!this.ref &&
      !!this.clock &&
      !this.clock.isBusy
    );
  }

  /** Whether the page may draw one of the component `sources`: its own, or one of a Baustein it places. */
  public mayDraw(sources: readonly string[]) {
    const folders = this.type ? this.folders() : null;

    return !folders || sources.some((source) => folders.includes(folderOf(source)));
  }

  /** The element that holds the page as it is now, also while its state before is still the one that is seen. */
  public pageElement() {
    return this.host().nativeElement;
  }

  protected measureAfterMotion() {
    if (this.marked()) this.motionCount.update((count) => count + 1);
  }

  /** The name of the free page section under a canvas point. */
  public sectionAt(point: { x: number; y: number }) {
    const page = this.page();
    const section = renderedSectionAt(this.sectionDom, point);

    return page && section ? sectionLabelOf(page, section) : null;
  }

  /** The SDK component the page writes directly under a canvas point. */
  public sdkPartAt(point: { x: number; y: number }) {
    return sdkNameAtIn(this.pageElement(), point);
  }

  /** The error this frame shows instead of its page, else the one over its sections. */
  public errorText() {
    return this.error() ?? this.sectionError();
  }

  public aloneElementPathAt(point: { x: number; y: number }) {
    return this.alone() ? aloneElementPathAt(this.host().nativeElement, point) : null;
  }

  /** The offset at which the page shows what was pressed to open what lies over it. */
  public openedScroll() {
    return this.pressed?.scroll() ?? 0;
  }

  public draggableAt(point: { x: number; y: number }): HTMLElement | null {
    const root = this.pageElement();
    const piece = this.markedPieces().find(
      (one): one is HTMLElement => one instanceof HTMLElement && isDrawn(one) && rectHolds(shownRectOf(one), point),
    );
    if (!piece || openAreasOver(root, [piece]).some(({ rect }) => rectHolds(rect, point))) return null;
    const file = sourceFileOf(piece);
    if (file && this.isOpenFile(file)) return piece;
    const sectionFiles = this.sectionFiles();
    const files = [file, pressedFileIn(piece, point)];

    return files.every((one) => !!one && sectionFiles.includes(one)) ? piece : null;
  }

  public markLook(): Keyframe {
    const [box] = this.markBoxes();
    if (!box) return {};
    const { outlineColor, outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(box.nativeElement);

    return { outlineColor, outlineStyle, outlineWidth, outlineOffset };
  }

  public followedElement() {
    const followed = this.followed();

    return followed ? followedElementIn(this.pageElement(), followed) : undefined;
  }

  public isMarkedByPlace(piece: HTMLElement) {
    return (!!this.markedElement() || !!this.markedComponent()) && !this.markedUseElements().includes(piece);
  }

  /** A rebuilt page has other elements: without this its first frame shows the mark where the marked one stood before. */
  private remeasureMark() {
    if (this.alone() || !this.markBoxes().length) return;
    this.motionCount.update((count) => count + 1);
    this.appRef.tick();
  }

  private markedPieces(): readonly Element[] {
    const one = (element: Element | null | undefined) => (element ? [element] : []);
    const followed = this.followedElement();
    if (followed !== undefined) return one(followed);
    if (this.alone()) return one(this.markedAloneElement());
    const open = this.markedOpen();
    if (!this.freePage() || (open && !open.isInside)) return [];
    const inPage = this.markedPageElement();
    if (inPage && this.sectionDom.shownLocalRectOf(inPage)) return [inPage];
    const uses = this.markedUseElements().filter((element) => this.sectionDom.shownLocalRectOf(element));
    if (uses.length) return uses;
    const component = this.markedComponent();
    if (component) return one(this.sectionDom.shownComponentOf(this.marked(), component)?.element);

    return open ? [] : one(this.sectionDom.sectionElementOf(this.marked()));
  }

  private isOpenFile(file: string) {
    const alone = this.alone();
    if (!alone) return file === `pages/${shownPageIdOf(this.page()?.component)}/page.html`;

    return [alone, this.page()?.drawingOf].some((attribute) => {
      const folder = typeof attribute === 'string' ? bausteinFolderOf(this.file(), attribute) : null;

      return !!folder && folder.endsWith(`/${file.slice(0, file.lastIndexOf('/') + 1)}`);
    });
  }

  private sectionFiles() {
    if (this.alone()) return [];

    return (this.page()?.sectionParts ?? []).flatMap(({ id }) => {
      const section = sectionOfPart(id);

      return section === null ? [] : [`${sectionPartIdOf(section)}/${section}.html`];
    });
  }

  private uncovered(rects: LocalRect[], elements: readonly Element[]) {
    const holes = openAreasOver(this.pageElement(), elements).flatMap(
      ({ element, rect }) => this.sectionDom.localRectOf(element, rect) ?? [],
    );

    return rects.map((rect) => ({ ...rect, clip: clipAround(rect, holes) }));
  }

  private markedUseElements() {
    const uses = this.markedUses();
    if (!uses || uses.set || uses.file !== this.file() || uses.section !== this.marked()) return [];
    const section = this.sectionDom.sectionEntriesOf().find(([id]) => id === uses.section)?.[1];

    return soughtElementsOf(uses, { root: this.host().nativeElement, section });
  }

  private markedAloneElement() {
    const path = this.alone() ? this.markedElement() : null;

    return path && typeof path !== 'string' ? aloneElementAt(this.host().nativeElement, path) : null;
  }

  private markedPageElement() {
    const at = this.alone() || this.marked() === null ? null : this.markedElement();

    return typeof at === 'string' ? pageElementAt(this.pageElement(), at) : null;
  }

  /** The canvas inspects before its mark arrives, so the root ends only with a mark it once had. */
  private markedInspectedRoot() {
    const root = this.inspectedRoot();
    const isMarked =
      !!root &&
      !this.markedElement() &&
      [...this.markedUseElements(), ...this.sectionDom.markedElementsOf(this.marked(), this.markedComponent())].some(
        (element) => element === root,
      );
    if (this.isRootMarked && !isMarked) this.inspectedRoot.set(null);
    this.isRootMarked = isMarked;

    return isMarked ? root : null;
  }

  private takeErrors() {
    this.stopRouting ??= this.frames.register({
      key: () => this.frameKey(),
      file: () => this.file(),
      folders: () => this.folders(),
      contains: (node) => this.host().nativeElement.contains(node),
      fail: (error, inChangeDetection) => this.fail(error, inChangeDetection),
      remount: () => this.remount(),
      hasRuntimeError: () => this.hasRuntimeError,
      mountsAnew: () => this.grows(),
      isMeasured: () => !!this.aloneUse()?.isMeasured,
      view: () => this.ref?.hostView ?? null,
      element: () => this.elementRef.nativeElement,
      isMountComing: () => this.isMountComing,
      canWait: () => this.isMountComing || this.frames.canWait({ element: () => this.elementRef.nativeElement }),
    });
  }

  private rest() {
    this.stopRouting?.();
    this.stopRouting = null;
    this.clock?.hold();
    // Not `appRef.detachView`: it takes the elements out of the DOM, and their scroll places are lost.
    this.ref?.injector.get(ChangeDetectorRef).detach();
    if (!this.namedState) return;
    // The browser forgets a forced state as the page moves in the DOM, but not the mark that says it was forced.
    this.otherHost().replaceChildren();
    dropStates(this.host().nativeElement, this.renderer);
    this.areStatesLost.set(true);
    this.frames.tellStates();
  }

  private wake() {
    // Order: a new watch answers after the layout of this frame, once for the size the canvas has by then.
    if (this.isMeasureDue) this.watchAlone?.();
    if (this.stopRouting) return;
    this.takeErrors();
    const view = this.ref?.injector.get(ChangeDetectorRef);
    view?.reattach();
    view?.markForCheck();
    this.clock?.release();
    if (this.areStatesLost()) this.woken$.next();
  }

  private standing$(file: string) {
    return merge(this.frames.standing$(file), canvasTimer$(STANDING_WAIT)).pipe(take(1));
  }

  private followsPage() {
    return !!this.condition() && !this.isChecked() && !this.alone() && !this.isOnOwnScreen();
  }

  private isOnOwnScreen() {
    // eslint-disable-next-line ethlete/no-dom-query -- the frame around a site is drawn by the canvas
    return !!this.elementRef.nativeElement.closest('[data-screen]');
  }

  private turn$() {
    const element = this.elementRef.nativeElement;
    if (this.ref || this.error() !== null || !this.followsPage()) return of(undefined);

    return this.frames.turn$(this.frameKey(), element.parentElement ?? element);
  }

  private free$() {
    return this.ref ? this.frames.free$() : of(undefined);
  }

  private remount({ waits = false } = {}) {
    const file = this.file();
    this.mounts$.next({ file, source: this.frames.moduleUrlOf(file), refusal: this.templateError(), waits });
  }

  private press$() {
    const ids = this.press();
    if (!ids.length || !this.ref || this.error() !== null) return of(null);
    const file = this.mountedFile;

    return pressInFrame$({
      host: this.host().nativeElement,
      ids,
      skipsMotion: this.pressedFile === file,
      measuresOpened: this.measuresOpened(),
      renderer: this.renderer,
      draw: () => this.drawGuarded(),
      run: (press) => this.frames.runPress(this.frameKey(), press),
      drawCounts: () => this.folders().map(drawCountOf).join(),
    }).pipe(
      tap((pressed) => {
        this.pressed = pressed;
        this.pressedFile = file;
        this.pressMissing.set(pressed.missing.join(' ') || null);
        this.held?.renew();
        this.holdCondition();
        // Ordering: the observer had no press to check for what changed during the motion.
        this.pressRebuiltAgain();
      }),
    );
  }

  private pressRebuiltAgain() {
    if (!this.pressed?.isRebuilt()) return;
    this.pressed.finishMotion();
    this.pressed = null;
    this.remount();
  }

  private drawGuarded() {
    try {
      inClockOf(this.host().nativeElement, () => this.appRef.tick());
    } catch (error) {
      this.errorHandler.handleError(error);
    }
  }

  /** Gives the page and its parts the members of the condition; a part drawn since the last call gets its own. */
  private holdCondition() {
    if (!this.held || !this.ref || this.error() !== null) return;
    const host = this.host().nativeElement;
    if (this.held.apply(host, this.ref.instance as object))
      this.frames.runPress(this.frameKey(), () => this.drawGuarded());
    if (this.error() !== null) return;
    const missing = this.held.missing();
    if (missing.length) this.fail(new Error(`Nicht zu setzen: ${missing.join(', ')}`), false);
  }

  /** What a drawing shown here takes its state of the browser from; null for a frame that is no drawing. */
  private stateSource() {
    const component = this.page()?.drawingOf ?? null;
    const when = this.condition()?.when;

    return component || when ? { component, when } : null;
  }

  private readState() {
    const source = this.stateSource();

    return source ? markStates(this.host().nativeElement, { ...source, renderer: this.renderer }) : null;
  }

  private markStates() {
    this.namedState = this.readState();
    if (areStatesForced(this.host().nativeElement)) return;
    this.showTwin();
    this.frames.tellStates();
  }

  private otherHost() {
    return (this.layer() === 0 ? this.spareHost() : this.firstHost()).nativeElement;
  }

  /**
   * Puts an unseen copy of the picture, forced into the same states, beside it. Workaround: Angular updates a changed
   * template in place, and the browser forgets a forced state with the element that had it.
   */
  private makeTwin() {
    const host = this.host().nativeElement;
    const twin = this.otherHost();
    if (this.isTwinAlike()) return carryWrittenSizes(host, twin);
    this.renderer.setAttribute(twin, 'inert', '');
    this.renderer.setStyle(twin, { opacity: '0', position: 'absolute', top: '0', left: '0' });
    twin.replaceChildren(...stillCopyOf(host, this.renderer));
    carryWrittenSizes(host, twin);
    this.frames.tellStates();
  }

  private isTried() {
    const { values = {}, entry } = this.trial() ?? {};

    return entry !== undefined || Object.keys(values).length > 0;
  }

  /** A rebuilt drawing has lost its states: until they are back, only the copy made before shows them. */
  private holdsStates() {
    const host = this.host().nativeElement;
    const named = this.namedState;

    return (
      !this.kept &&
      !!named &&
      areStatesForced(host) &&
      named.all.every(({ element }) => host.contains(element)) &&
      isShownAsNamed(named, this.page()?.drawingOf ?? null)
    );
  }

  private isTwinAlike() {
    const [shown, twin] = [this.host().nativeElement, this.otherHost()].map((host) => stillCopyOf(host, this.renderer));

    return !!shown && shown.length === twin?.length && [...shown].every((one, at) => one.isEqualNode(twin[at] ?? null));
  }

  private showTwin() {
    const twin = this.otherHost();
    if (this.kept || !twin.childElementCount || !areStatesForced(twin)) return;
    this.sizeByPlace(twin);
    this.kept = { ref: null, endClock: null };
    this.keptMark.set('');
    this.renderer.setStyle(twin, { opacity: null });
    this.setUnseen(true);
  }

  private sizeByPlace(host: HTMLElement) {
    const { drawingOf, placeSize: place } = this.page() ?? {};
    if (drawingOf) sizeByPlaceIn(host, { attribute: drawingOf, place, renderer: this.renderer });
  }

  private placeKept() {
    const seen = this.otherHost();
    this.sizeByPlace(seen);
    const attribute = this.page()?.drawingOf;
    // eslint-disable-next-line ethlete/no-dom-query -- a drawing comes from the agent's own markup
    const drawing = seen.querySelector<HTMLElement>('[data-studio-alone]');
    if (attribute && drawing && this.framedDrawing())
      this.measuredAlone.set(drawingBoxOf(seen, { drawing, attribute }));
  }

  /** Each forced state restyles the whole canvas, so the drawings of a view get theirs at the same time. */
  private drawingsCame$() {
    this.frames.drawingCame(this.frameKey());
    if (!this.page()?.drawingOf || !this.ref || this.error() !== null) return of(undefined);
    // Order: marking hides the rows without a state, and Studio may show the view at its measured size during the wait.
    const named = this.readState();
    if (!named) return of(undefined);
    this.namedState = named;

    return merge(this.frames.drawingsCame$(), canvasTimer$(STATES_WAIT)).pipe(take(1));
  }

  /** Emits once the drawing shows the state of the browser it names; one that names none is shown at once. */
  private showStates$(): Observable<unknown> {
    const source = this.stateSource();
    if (!source || !this.ref || this.error() !== null) return of(null);
    const { component } = source;
    this.missingState.set(undefined);
    const hadState = !!this.namedState;
    this.markStates();
    if (!this.namedState) {
      this.missingState.set(null);
      this.measureTable?.();
      this.reveal();
      this.otherHost().replaceChildren();
      if (hadState) this.frames.tellStates();

      return of(null);
    }
    const host = this.host().nativeElement;
    const limitMs = this.isChecked() ? STATES_WAIT : NOT_DRAWN_LIMIT;
    const startedAt = performance.now();
    let isAtRest = true;
    this.isAwaitingStates = true;
    const found$ = this.namedState.element
      ? of(undefined)
      : pageRest$(() => host, { limitMs, isDrawn: () => true, isStable$: this.appRef.isStable }).pipe(
          tap(() => (isAtRest = performance.now() - startedAt < limitMs)),
        );

    return found$.pipe(
      tap(() => {
        this.markStates();
        // While the twin stands in for a changed drawing, it is the picture on the canvas.
        if (component && !this.kept && !this.isTried() && this.namedState?.element) this.makeTwin();
      }),
      switchMap(() =>
        merge(
          animationFrames().pipe(
            filter(() => areStatesForced(host)),
            // Order: showing the drawing can move it in the DOM, and the browser forgets the states of what moved.
            tap(() => this.reveal()),
            filter(() => areStatesForced(host)),
            map(() => true),
          ),
          canvasTimer$(STATES_WAIT).pipe(map(() => false)),
        ).pipe(takeWhile((isForced) => !isForced, true)),
      ),
      tap((isForced) => {
        this.isAwaitingStates = false;
        this.measureTable?.();
        this.reveal();
        const named = this.namedState;
        if (!named) this.frames.tellStates();
        if (!named || this.isTried()) return this.missingState.set(null);
        if (isForced && isShownAsNamed(named, component)) {
          this.missingState.set(null);
          if (this.isStateNote) this.takeNoteAway();

          // A second picture of a page would double its sections for all that reads them in the frame.
          return component ? this.makeTwin() : undefined;
        }
        this.otherHost().replaceChildren();
        this.missingState.set(isForced && isAtRest ? named.words : null);
        this.fail(new Error(`Nicht zu zeigen: ${named.words}`), false);
        this.isStateNote = true;
      }),
      finalize(() => (this.isAwaitingStates = false)),
    );
  }

  private takeNoteAway() {
    this.isStateNote = false;
    this.error.set(null);
    this.placings$.next(null);
    this.hasRuntimeError = false;
    this.showAlone();
  }

  private keepShown() {
    if (!this.ref || this.kept) return;
    this.kept = { ref: this.ref, endClock: this.endClock };
    this.keptMark.set('');
    // Not `appRef.detachView`: it takes the elements out of the DOM.
    this.ref.injector.get(ChangeDetectorRef).detach();
    this.ref = null;
    this.endClock = null;
    this.layer.update((layer) => (layer === 0 ? 1 : 0));
  }

  private setUnseen(isUnseen: boolean) {
    this.isUnseen = isUnseen;
    this.renderer.removeAttribute(this.host().nativeElement, 'inert');
    this.renderer.setStyle(this.host().nativeElement, {
      opacity: isUnseen ? '0' : null,
      position: isUnseen && this.kept ? 'absolute' : null,
      top: isUnseen && this.kept ? '0' : null,
      left: isUnseen && this.kept ? '0' : null,
      right: isUnseen && this.kept ? '0' : null,
    });
  }

  private reveal() {
    if (!this.isUnseen && !this.kept) return;
    const hadKept = !!this.kept;
    this.dropKept();
    this.setUnseen(false);
    if (!hadKept) return;
    this.otherHost().replaceChildren();
    this.showAlone();
    inClockOf(this.host().nativeElement, () => this.appRef.tick());
  }

  private dropKept() {
    const kept = this.kept;
    this.kept = null;
    this.keptMark.set(null);
    kept?.endClock?.();
    if (kept?.ref) this.destroyPage(kept.ref);
  }

  private destroyPage(ref: ComponentRef<unknown>) {
    try {
      ref.destroy();
    } catch (error) {
      console.error(error);
    }
    ref.location.nativeElement.remove();
  }

  private fail(error: unknown, inChangeDetection: boolean) {
    this.isStateNote = false;
    this.missingState.update((words) => words ?? null);
    if (this.grows() && (this.kept || this.hasRun)) {
      if (inChangeDetection) this.ref?.injector.get(ChangeDetectorRef).detach();
    } else {
      this.reveal();
      this.otherHost().replaceChildren();
      if (inChangeDetection && this.ref) this.appRef.detachView(this.ref.hostView);
    }
    const compiled = error instanceof DesignCompileError ? error.file : null;
    this.hasRuntimeError = !compiled && this.templateError() === null;
    if (this.hasRuntimeError) {
      this.frames.reportRuntimeError({
        file: this.file(),
        folders: this.folders(),
        mountedAt: this.mountedAt,
      });
    }
    const baustein = bausteinFileOf(compiled ?? errorTextOf(error), {
      page: folderOf(this.file()),
      bausteine: compiled ? [folderOf(compiled)] : this.bausteinFolders(),
    });
    const text = `${baustein ? `${baustein}: ` : ''}${firstLineOf(error)}`;
    this.error.set(text);
    this.placings$.next(this.hasRuntimeError ? { error, text } : null);
  }

  private showCurrentPage() {
    const pageId = this.linkedPageId() ?? pageIdOfPath(this.file());
    if (!pageId || !this.ref) return;
    markCurrentPage(this.host().nativeElement, { pageId, renderer: this.renderer });
  }

  /** Emits once `next` may replace the page: at once, or when it lacks the Baustein shown now, with its new attribute; a page that places it no more takes this frame away instead. */
  private renamedAlone$(next: { file: string; type: Type<unknown> }) {
    const shown = this.shownAlone;
    if (typeof shown !== 'string' || this.page()?.drawingOf || shown !== this.alone() || isPlacedIn(shown, next)) {
      return of(null);
    }
    this.endComingMount();

    return this.alone$.pipe(
      filter((alone) => alone !== shown),
      take(1),
    );
  }

  private showRebuilt(changes: readonly MutationRecord[]) {
    this.holdCondition();
    this.showAloneAfter(this.aloneChanges.takeRecords());
    if (changes.some(({ target }) => this.host().nativeElement.contains(target))) {
      this.remeasureMark();
      if (this.isDrawn) this.rebuilt$.next();
      else if (this.isAwaitingStates) this.markStates();
    }
    this.pressRebuiltAgain();
  }

  private showAloneAfter(changes: readonly MutationRecord[]) {
    const host = this.host().nativeElement;
    if (changes.some(({ target }) => host.contains(target))) this.showAlone();
  }

  private showAlone() {
    const alone = this.alone();
    if (!alone || !this.ref || !this.type) return;
    const sought = this.aloneUse();
    if (sought?.isMeasured && typeof alone === 'string') {
      this.measuredFor$.next({ key: sought.key, attribute: alone });

      return;
    }
    // The page with the new name is still on its way: until it mounts, the old page keeps the Baustein on the canvas.
    if (
      typeof alone === 'string' &&
      this.shownAlone &&
      this.shownAlone !== alone &&
      !isPlacedIn(alone, { file: this.file(), type: this.type })
    )
      return;
    const isWaiting = this.waitsForAlone(alone, this.type);
    if (isWaiting && this.shownAlone) {
      this.stopAloneWatch?.();
      this.measureAlone = null;
      this.watchAlone = null;
      this.notDrawn$.next(null);

      return;
    }
    const host = this.host().nativeElement;
    this.givePairRows(this.ref);
    // Order: what the lines below change in the page themselves needs another pass.
    this.aloneChanges.takeRecords();
    const isPlacedAnew = this.page()?.placeSize !== this.shownFor[4];
    this.shownFor = [alone, this.aloneUse(), this.trial(), this.page()?.leaving, this.page()?.placeSize];
    const place = placeElementOf(host, this.trial()?.use);
    this.takeOwnWidth(host);
    const drawingOf = this.page()?.drawingOf;
    // Order: before the drawing is sought, which passes over a component that has no size without its place.
    this.sizeByPlace(host);
    if (this.kept && isPlacedAnew) this.placeKept();
    const target = showBausteinAlone(host, { alone, renderer: this.renderer, place });
    const isFramed = !!target && !!drawingOf && (!!target.dataset['drawing'] || target.hasAttribute(drawingOf));
    const framed = isFramed ? { drawing: target, attribute: drawingOf } : null;
    this.framedDrawing.set(framed);
    if (framed) this.renderer.setAttribute(host, EVEN_GROUND_ATTRIBUTE, '');
    const table = target && drawingOf && isValueTable(target) ? target : null;
    this.valueTable.set(table);
    if (target && this.page()?.drawingOf) leaveOut(target, { leaving: this.page()?.leaving, renderer: this.renderer });
    if (target && this.isSdkDrawing()) placeUses(target, { width: this.width(), renderer: this.renderer });
    const responsiveTable =
      target && drawingOf && !this.comparesDrawings() && stackableValueTablesIn(target).length ? target : null;
    // Order: after the uses have their place. Before it a drawing is as wide as its page, and its titles would be sized for that.
    // A table of values is stacked first, which changes its width.
    const showsTrial = !!target && this.triedIn === target;
    if (responsiveTable && !showsTrial)
      layOutValueTables(responsiveTable, { renderer: this.renderer, isSizeDue: true });
    else if (target && drawingOf && !showsTrial) sizeTitles(target, this.renderer);
    this.triedIn = this.isTried() ? target : null;
    const isTrialOver = showsTrial && !this.triedIn;
    this.watchOpened(target);
    const values = this.trial()?.values ?? {};
    const use = this.aloneUse();
    const entry = this.trial()?.entry;
    if (typeof alone === 'string') {
      // eslint-disable-next-line ethlete/no-dom-query -- a drawing comes from the agent's own markup
      const inParent = drawingOf ? target?.parentElement?.querySelector<HTMLElement>(`[${drawingOf}]`) : null;
      const atRest =
        // eslint-disable-next-line ethlete/no-dom-query -- Studio wrote this table, no template of its own holds it
        drawingOf?.startsWith('studio-') && target?.querySelector<HTMLElement>(`[data-use-line="rest"] [${drawingOf}]`);
      const inDrawing = drawingOf && target?.hasAttribute(drawingOf) ? target : atRest || inParent;
      const tried = drawingOf ? (inDrawing ?? null) : target;
      if (drawingOf?.startsWith('sdk-') && target) this.tryInDrawing(target, values);
      this.shownInputs.set(this.componentTrial.show(tried, { values, row: this.trial()?.use?.row, entry }));
      this.shownEntries.set(this.componentTrial.entries());
    }
    this.shownAlone = target ? alone : null;
    const isTriedAway =
      !target &&
      typeof alone !== 'string' &&
      (entry !== undefined || !!Object.keys(values).length) &&
      !!this.shownInputs();
    if (target || !use) this.aloneMissing.set(!target);
    if (target && use) this.showUse(target, { alone, use, values });
    const measure = () => {
      if (this.kept || (target && this.measuredAlone() && this.isScreenUsed())) return;
      if (responsiveTable) {
        const stacked = layOutValueTables(responsiveTable, { renderer: this.renderer });
        this.valueTable.set(table ?? (stacked ? responsiveTable : null));
      }
      this.tableUseSize.set(
        target && drawingOf?.startsWith('studio-')
          ? tableUseSizeOf(host, { drawing: target, attribute: drawingOf })
          : null,
      );
      this.measuredAlone.set(
        framed
          ? drawingBoxOf(host, { ...framed, opened: openedBoxesOf(framed.drawing, this.openedInRoom) })
          : target && aloneBoxOf(host, { target, isDrawnOnly: typeof alone !== 'string', isDrawing: !!drawingOf }),
      );
      this.notDrawn$.next(!use || isWaiting || isTriedAway || this.measuredAlone() ? null : use.key);
    };
    this.stopAloneWatch?.();
    this.measureAlone = measure;
    this.measureTable = responsiveTable ? measure : null;
    measure();
    const parts = aloneBoxPartsOf(host, target);
    const watched = responsiveTable ? [...parts, host.ownerDocument.documentElement] : parts;
    this.watchAlone = () => {
      this.stopAloneWatch?.();
      this.isMeasureDue = false;
      this.stopAloneWatch = observeBorderBoxes(watched, () => {
        // Invariant: a page at rest is hidden, so each read in it lays it out by itself, and its cells count as not shown.
        if (this.isKept()) {
          this.isMeasureDue = true;

          return;
        }
        // Order: only here, Angular draws the own values after `showAlone`, which would size the titles for the tried ones.
        if (isTrialOver && target && drawingOf) sizeTitles(target, this.renderer);
        measure();
      });
    };
    this.watchAlone();
    // Order: after the reads above, which lay the drawing out and so start the load of a font it still lacks.
    this.areFontsDue = host.ownerDocument.fonts.status === 'loading';
    this.forceMoved();
    // Order: last, or the copy keeps the size and the rows before and is seen with them while the next change is drawn.
    if (this.page()?.placeSize && !this.isTried() && this.otherHost().childElementCount && this.holdsStates())
      this.makeTwin();
  }

  /** Order: after the drawing shows its new values, the copy that stands in for it hides them until the states are back. */
  private forceMoved() {
    if (!this.haveDrawingsMoved) return;
    this.haveDrawingsMoved = false;
    if (!forgetForced(this.host().nativeElement, this.renderer)) return;
    if (this.isDrawn) this.rebuilt$.next();
    else if (this.isAwaitingStates) this.frames.tellStates();
  }

  private givePairRows({ instance, changeDetectorRef }: ComponentRef<unknown>) {
    const rows = this.page()?.leaving?.pairs;
    const own = instance as { [PAIR_ROWS]?: readonly PairRow[] };
    if (own[PAIR_ROWS] === rows) return;
    own[PAIR_ROWS] = rows;
    changeDetectorRef.markForCheck();
    changeDetectorRef.detectChanges();
  }

  private watchOpened(target: HTMLElement | null) {
    this.stopRoomWatch?.();
    this.stopRoomWatch = null;
    this.openedInRoom = [];
    if (!target || !(this.isSdkDrawing() || this.framedDrawing() || this.valueTable())) {
      this.hasRoomForOpened.set(false);

      return;
    }
    const host = this.host().nativeElement;
    const isBeside = (origin: unknown) =>
      origin instanceof Element && host.contains(origin) && !target.contains(origin);
    const all = this.overlays
      .openOverlays()
      .map(({ elements, config }) => ({ pane: elements?.paneElement ?? null, origin: originOf(config) }));
    const panes = all.flatMap((one) => (one.pane && !isBeside(firstOriginOf(one, all)) ? [one.pane] : []));
    const makeRoom = () => {
      const seen = laidOutOf(all, target).filter(({ origin }) => !isBeside(origin));
      for (const { pane } of all) {
        const display = seen.some((one) => one.pane === pane) ? '' : 'none';
        if (pane && pane.style.display !== display) this.renderer.setCssProperty(pane, 'display', display || null);
      }
      const opened = seen.flatMap(({ pane, origin }): Opened[] =>
        pane?.dataset['overlayPlacement'] && origin instanceof Element && target.contains(origin)
          ? [{ pane, origin }]
          : [],
      );
      makeRoomFor(target, { opened, renderer: this.renderer });
      widenTitles(target, this.renderer);
      this.hasRoomForOpened.set(opened.length === seen.length);
      this.openedInRoom = this.framedDrawing() && !this.valueTable() && this.hasRoomForOpened() ? opened : [];
    };
    makeRoom();
    if (!panes.length) return;
    const moved$ = new Subject<void>();
    // Order: the SDK places each pane in a microtask of its own; room measured in between grows without end and freezes Studio.
    const rooms = moved$
      .pipe(
        auditTime(0, animationFrameScheduler),
        tap(() => {
          makeRoom();
          if (this.openedInRoom.length) this.measureAlone?.();
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
    // eslint-disable-next-line ethlete/no-native-observers -- the signal utility watches one element, an overlay moves without a new size
    const moves = new MutationObserver(() => moved$.next());
    for (const pane of panes) moves.observe(pane, { attributeFilter: ['style', 'data-overlay-placement'] });
    // Invariant: the origins too. A pane whose origin has no box is not painted, so only the origin tells when its row is laid out.
    const origins = all.flatMap(({ origin }) => (origin instanceof Element && target.contains(origin) ? [origin] : []));
    const stopSizes = observeBorderBoxes([...panes, ...origins], () => moved$.next());
    this.stopRoomWatch = () => {
      moves.disconnect();
      stopSizes();
      rooms.unsubscribe();
    };
  }

  private tryInDrawing(drawing: HTMLElement, values: Readonly<Record<string, InputValue>>) {
    const pairs = pairsIn(drawing, this.trial()?.pairs ?? []);
    const rows = pairRowsIn(drawing, this.page()?.leaving?.pairs ?? []);
    // eslint-disable-next-line ethlete/no-dom-query -- Studio wrote this markup, no template of its own holds it
    for (const element of drawing.querySelectorAll('td > :not([data-use-cell-title]), [data-use]')) {
      const trial = this.drawingTrials.get(element) ?? componentTrial();
      this.drawingTrials.set(element, trial);
      const pair = pairs.get(element);
      const row = rows.get(element);
      const { values: own, lists } = row ?? { values: { ...values, ...pair?.values }, lists: pair?.lists };
      const shown = trial.show(element, { values: own, lists, sdk: true });
      const isTried = !!pair && !!shown && Object.keys(pair.values).every((key) => Object.hasOwn(shown, key));
      this.renderer.setAttribute(element, USE_TRIED_ATTRIBUTE, isTried ? pair.id : null);
    }
  }

  private layOutAt(host: HTMLElement, own: number | null) {
    this.renderer.setStyle(host, { width: `${own ?? this.width()}px` });
    this.renderer.setCssProperty(host, '--studio-screen-vw', own === null ? null : `${own / 100}px`);
  }

  private openUse(host: HTMLElement) {
    if (!this.page()?.drawingOf) return null;
    const layOutAt = (width: number | null) => this.layOutAt(host, width);

    const useWidth = openDrawingIn(host, { phone: PAGE_PHONE_W, renderer: this.renderer, layOutAt });
    keepRoomIn(host, this.renderer);
    this.withoutRebuild(() => {
      if (keepWidthIn(host, { renderer: this.renderer, css: this.frameCss() })) this.haveDrawingsMoved = true;
    });

    return useWidth;
  }

  /** Order: `change` leaves the page as it was; seen as a rebuild it would show the drawing again, which calls it again. */
  private withoutRebuild(change: () => void) {
    const pending = this.rebuilds.takeRecords();
    change();
    this.rebuilds.takeRecords();
    this.aloneChanges.takeRecords();
    if (pending.length) queueMicrotask(() => this.showRebuilt(pending));
  }

  /** Order: what the drawing shows is looked for after this, a width of the screen can hide it. */
  private takeOwnWidth(host: HTMLElement) {
    const screen = this.page()?.drawingOf ? drawingScreenIn(host) : null;
    const useWidth = this.openUse(host);
    if (screen !== null || (this.ownWidth() !== null && useWidth === null)) this.layOutAt(host, screen);
    this.useWidth.set(useWidth);
    if (!this.kept) this.ownWidth.set(screen ?? useWidth);
  }

  private showUse(
    target: HTMLElement,
    {
      alone,
      use,
      values,
    }: { alone: AloneTarget; use: NonNullable<StartPage['aloneUse']>; values: Readonly<Record<string, InputValue>> },
  ) {
    const isSdk = typeof alone !== 'string';
    // Uses that render alike share a frame: read with a tried value, frames would leave or change place.
    if (!isSdk || !this.componentTrial.isTriedOn(target) || this.aloneDrawn()?.key !== use.key) {
      if (isSdk) this.componentTrial.show(target, { sdk: true });
      this.aloneDrawn.set({ key: use.key, settings: sdkSettingsOf(target, use.inputs) });
    }
    if (!isSdk) return;
    const host = this.host().nativeElement;
    const isOwn = alone.slice(0, use.own).some((path) => elementsAtPath(host, path).includes(target));
    this.shownInputs.set(
      isOwn ? this.componentTrial.show(target, { values, sdk: true, row: use.row, entry: this.trial()?.entry }) : null,
    );
    this.shownEntries.set(isOwn ? this.componentTrial.entries() : null);
  }

  /** Whether the page and the places of `alone` come from different states of the design: until they agree, for a limited time, what the frame shows stays, and it does not answer that the page draws nothing. */
  private waitsForAlone(alone: AloneTarget, type: Type<unknown>) {
    const isWaiting = typeof alone !== 'string' && !isInStep(alone, type);
    if (isWaiting !== this.isAloneWaiting) {
      this.isAloneWaiting = isWaiting;
      this.isAloneWaitOver = false;
      this.aloneWaits$.next(isWaiting);
    }

    return isWaiting && !this.isAloneWaitOver;
  }

  private pageRest$() {
    return pageRest$(() => this.host().nativeElement, {
      limitMs: NOT_DRAWN_LIMIT,
      isDrawn: () => this.isDrawn,
      isStable$: this.appRef.isStable,
    });
  }

  private folders() {
    return [folderOf(this.file()), ...this.bausteinFolders()];
  }

  private bausteinFolders() {
    return this.type ? bausteinFoldersIn(this.file(), this.type) : [];
  }

  private unmount() {
    this.hasRun = false;
    this.pressed = null;
    this.pressMissing.set(null);
    this.notDrawn$.next(null);
    this.measuredFor$.next(null);
    this.aloneDrawn.set(null);
    this.aloneMissing.set(false);
    this.componentTrial = componentTrial();
    this.shownInputs.set(null);
    this.shownEntries.set(null);
    this.shownAlone = null;
    this.stopAloneWatch?.();
    this.stopAloneWatch = null;
    this.watchAlone = null;
    this.measureAlone = null;
    this.measureTable = null;
    if (!this.kept) {
      this.measuredAlone.set(null);
      this.otherHost().replaceChildren();
    }
    this.endClock?.();
    this.endClock = null;
    if (!this.ref) return;
    const ref = this.ref;
    this.ref = null;
    this.mountedFile = null;
    this.appRef.detachView(ref.hostView);
    this.destroyPage(ref);
  }

  private withGuardedDestroyCallbacks<T>(create: () => T) {
    const prototype = Object.getPrototypeOf(this.destroyRef) as { onDestroy: OnDestroy };
    const original = prototype.onDestroy;
    const { guarded } = {
      guarded(this: DestroyRef, callback: () => void) {
        return original.call(this, () => {
          try {
            callback();
          } catch (error) {
            console.error(error);
          }
        });
      },
    };
    prototype.onDestroy = guarded;
    try {
      return create();
    } finally {
      prototype.onDestroy = original;
    }
  }

  private guardDestroy(type: Type<unknown>) {
    const prototype = type.prototype as { ngOnDestroy?: () => void };
    const original = prototype.ngOnDestroy;
    if (!original || GUARDED.has(original)) return;
    const { guarded } = {
      guarded(this: unknown) {
        try {
          original.call(this);
        } catch (error) {
          console.error(error);
        }
      },
    };
    GUARDED.add(guarded);
    prototype.ngOnDestroy = guarded;
  }

  /** Workaround: Angular keeps the css of a component by its id, which a new class keeps, and drops it only in an update in place. */
  private forgetCss(type: Type<unknown>, file: string) {
    const factory = this.environment.get(RendererFactory2) as { componentReplaced?: (id: string) => void };
    for (const { id } of [defOf(type), ...bausteinDefsIn(file, type).values()]) factory.componentReplaced?.(id);
  }

  private endComingMount() {
    this.isMountComing = false;
    this.frames.catchUpLater();
  }

  private create(type: Type<unknown>, file: string) {
    this.isMountComing = false;
    this.replaced$.next();
    const staysSeen = this.grows() && (this.hasRun || !!this.kept);
    const isStaged = staysSeen || (!!this.page()?.drawingOf && (!!this.namedState || namesState(file, type)));
    if (staysSeen) this.forgetCss(type, file);
    if (isStaged) this.keepShown();
    else this.reveal();
    this.unmount();
    const host = this.host().nativeElement;
    if (!this.alone()) showPageWhole(host, this.renderer);
    if (isStaged) this.setUnseen(true);
    // eslint-disable-next-line ethlete/no-dom-query -- the screen of the prototype is drawn above the frames
    if (host.closest('[data-screen]')) {
      this.clock = null;
      this.drawPage(type, file);
      if (this.ref) this.endClock = keepRealTime(this.ref.changeDetectorRef);

      return;
    }
    const clock = new PageClock({
      host,
      app: this.appRef,
      endless: this.endless.of(this.frames.moduleUrlOf(file) ?? file),
      redraw: () => this.remount(),
    });
    this.clock = clock;
    this.endClock = () => clock.end();
    inClockOf(host, () => this.drawPage(type, file));
  }

  private drawPage(type: Type<unknown>, file: string) {
    this.type = type;
    this.guardDestroy(type);
    this.error.set(null);
    this.placings$.next(null);
    this.hasRuntimeError = false;
    const hasThemes = this.sdkBase();
    const rows = computed(() => rowsOfText(this.sentRows()));
    // The page stays drawn while the next one loads: without its own rows its template would throw in that time.
    const ownSource = linkedSignal<OwnSetsSource, OwnSetsSource>({
      source: this.ownSetsSource,
      computation: (sent, previous) => (previous && sent.file !== file ? previous.value : sent),
    });
    const ownSets = computed(() => ({
      ...(JSON.parse(ownSource().text) as NonNullable<NonNullable<StartPage['component']>['frameData']>),
      reader: ownSource().reader,
    }));
    const elementInjector = Injector.create({
      providers: [
        ...(hasThemes ? provideFrameThemes(this.themes) : []),
        this.overlays.provide(() => this.ref),
        ...provideFrameErrors(this.zone, (error) => this.fail(error, false)),
        { provide: STUDIO_DATA, useValue: rows },
        { provide: STUDIO_OWN_SETS, useValue: ownSets },
        { provide: STUDIO_ASSETS, useValue: studioAssetsOf(this.file, this.imageUrls) },
        {
          provide: STUDIO_BRAND,
          useValue: studioBrandOf({
            direction: this.direction,
            typography: this.typography,
            icons: this.icons,
            logo: this.logo,
            logoInverse: this.logoInverse,
            groundChanges: () => [this.frameCss(), this.hostStyle(), this.groundChanges()],
          }),
        },
        { provide: STUDIO_FRAME, useValue: { device: this.device, width: this.width } },
      ],
      parent: this.injector,
    });
    const ref = this.withGuardedDestroyCallbacks(() =>
      createComponent(type, {
        environmentInjector: this.environment,
        elementInjector,
        directives: hasThemes ? frameThemeDirectivesOf(this.themes) : [],
      }),
    );
    this.ref = ref;
    this.mountedFile = file;
    const element = ref.location.nativeElement as HTMLElement;
    this.freePage.set(element.hasAttribute('data-free-body'));
    this.host().nativeElement.replaceChildren(element);
    const condition = this.condition();
    this.held = condition && frameConditionOf(condition);
    ref.changeDetectorRef.detectChanges();
    // Ordering: the parts exist after the first pass only, and nothing is painted before the second.
    if (this.held?.apply(this.host().nativeElement, ref.instance as object)) ref.changeDetectorRef.detectChanges();
    this.appRef.attachView(ref.hostView);
    this.holdCondition();
    this.showCurrentPage();
    this.showAlone();
    this.shownFile.set(file);
  }
}
