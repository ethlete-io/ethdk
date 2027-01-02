import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  ApplicationRef,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';
import {
  CanvasBridge,
  CanvasContent,
  CanvasInput,
  CanvasInputMode,
  CanvasMeasure,
  CanvasPointerInput,
  CanvasView,
  controlHeld$,
  isInspecting,
  serveCanvasBridge$,
} from '../app/canvas-bridge';
import { injectCanvasZoom } from './canvas-zoom';
import { workRectsIn } from './work-rects-dom';
import {
  AloneInputs,
  CheckedStates,
  finishedKeyOf,
  NEXT_FRAME,
  PieceMark,
  shellOriginOf,
} from '../app/canvas-messages';
import { SOURCE_TEXT_ATTRIBUTE } from '../app/source-text';
import { FollowedPiece, wayInPage } from './followed-piece';
import { createPiecePull, FixedPiece } from './piece-pull';
import { isMenuKey } from '../app/component-jump';
import { shownPageIdOf } from '../app/current-page';
import { stepOfKeys } from '../app/step-keys';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { injectOverlayManager, KBD_PLATFORM } from '@ethlete/components';
import { injectRenderer } from '@ethlete/core';
import {
  animationFrameScheduler,
  audit,
  auditTime,
  delay,
  filter,
  fromEvent,
  map,
  merge,
  mergeMap,
  of,
  Subject,
  switchMap,
  tap,
  take,
} from 'rxjs';
import {
  CanvasFrame,
  alonePageWidthKeyOf,
  aloneWidthKeyOf,
  tableUseHeightKeyOf,
  tableUseWidthKeyOf,
  FRAME_MIN_H,
  observeBorderBoxes,
  openedScrollKeyOf,
  rectHolds,
  shownHeightKeyOf,
  shownRectOf,
  sectionTopInFrameOf,
  drawingFrameOf,
} from '../app/canvas-layout';
import { DESIGN_FRAME_VH, DESIGN_FRAME_VW } from '../app/design-devices';
import { FrameOutline } from '../app/page-outline';
import { aloneIdOf, aloneOutlineOf, alonePathOf } from './alone-outline-dom';
import { RichtungViewComponent } from '../app/richtung-view.component';
import { FarbenViewComponent } from '../app/farben-view.component';
import { SchriftViewComponent } from '../app/schrift-view.component';
import { AbstaendeViewComponent } from '../app/abstaende-view.component';
import { LogoViewComponent } from '../app/logo-view.component';
import { IconsViewComponent } from '../app/icons-view.component';
import { DesignComponentSiteComponent } from './design-component-site.component';
import { injectDesignFrames } from './design-frames';
import { frameEdgeCutOf, frameTopCutOf } from './frame-edge';
import { frameBoxOf } from '../app/sheet-trigger.directive';
import { hasBackdrop, watchBeyondScreen } from './frame-beyond-screen';
import { keepFocusOutOfFrames } from './frame-focus';
import { keepModalsInFrames, keepPopoversInFrames } from './frame-modals';
import { keepAtRest } from './frame-rest';
import { createInspector, InspectMark } from './inspect-dom';
import { InspectMarkComponent } from './inspect-mark.component';
import { ElementValuesComponent, MarkedValues } from './element-values.component';
import { FrameScopeDirective } from './frame-scope';
import { FrameViewportDirective } from './frame-viewport';
import { freeSectionIdOf, FrameSectionsRead } from './free-page-frame';
import { keepEffects, keepHooks } from './page-clock-sources';
import { componentPlacesIn, decorativeImagesIn, isDrawn, outlineOf } from './page-outline-dom';
import {
  openedComponentsAround,
  openedOutlineOf,
  openedPlacesAt,
  pageElementAt,
  pageElementKeysOf,
  PageMemory,
} from './opened-outline';
import { drawingHeadingsAtIn } from './free-section-dom';
import { openAreaKeyAt } from './open-areas-dom';
import { publishRoundRender } from './round-render';
import { foundPlaceOf } from './sought-places-dom';
import { canvasTimer$ } from './page-rest';
import { isOverlayClosing, pageAnswersEscape$ } from './screen-escape';
import { createScreenVisits, missingLinkOf, screenLinkOf, visitStepOfButton, visitStepOfKeys } from './screen-links';
import {
  heldBytesOf,
  isKeepable,
  isSamePage,
  KEPT_FRAME,
  KeptFrame,
  putKeptLast,
  viewsOf,
  withinLimit,
} from './kept-pages';
import { createQuietRun } from './quiet-run';
import { elementAtIn, isInViewOf, sectionReachIn } from './section-reach-dom';

const OUTLINE_PAUSE_MS = 300;
const FIXED_SHOWN_MS = 5000;
const OUTLINE_MUTATIONS: MutationObserverInit = {
  subtree: true,
  childList: true,
  characterData: true,
  attributes: true,
  attributeFilter: [
    'alt',
    'aria-hidden',
    'aria-label',
    'class',
    'data-image',
    'data-name',
    'data-outline-loop',
    'hidden',
    'placeholder',
    'title',
  ],
};

const EMPTY: CanvasContent = {
  frames: [],
  selectedId: null,
  markedComponent: null,
  designImageUrls: {},
  dataSets: [],
  sdkBase: false,
};
const FORWARDED_TYPES: readonly CanvasPointerInput['type'][] = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'wheel',
];
const HELD_TYPES = ['mousedown', 'mouseup', 'click', 'auxclick', 'contextmenu'];

const MAX_FRAME_ERROR = 2000;

type FrameSite =
  | DesignComponentSiteComponent
  | RichtungViewComponent
  | FarbenViewComponent
  | SchriftViewComponent
  | AbstaendeViewComponent
  | IconsViewComponent
  | LogoViewComponent;

const frameKeyOf = (element: HTMLElement) =>
  // eslint-disable-next-line ethlete/no-dom-query -- the box of a site or a scroller; the key never changes while it is mounted
  element.closest<HTMLElement>('[data-frame-key]')?.dataset['frameKey'] ?? '';

const isPageSite = (site: FrameSite | null | undefined): site is DesignComponentSiteComponent =>
  site instanceof DesignComponentSiteComponent;

const showsItsFile = (site: FrameSite) => !isPageSite(site) || site.shownFile() === site.file();

const freeSectionsEntryOf = (frameId: string, site: DesignComponentSiteComponent): [string, FrameSectionsRead][] => {
  const read = site.sectionDom.read();

  return read ? [[frameId, { ...read, file: site.mountedFile }]] : [];
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** `next` with every part that equals its counterpart in `previous` taken from there, so nothing reads it as changed. */
const sharedWith = <T>(previous: unknown, next: T): T => {
  if (!isObject(previous) || !isObject(next) || Array.isArray(previous) !== Array.isArray(next)) return next;
  const keys = Object.keys(next);
  const parts = keys.map((key) => [key, sharedWith(previous[key], next[key])] as const);
  const isSame = keys.length === Object.keys(previous).length && parts.every(([key, part]) => part === previous[key]);
  if (isSame) return previous as T;

  return (Array.isArray(next) ? parts.map(([, part]) => part) : Object.fromEntries(parts)) as T;
};

/** A message of Studio is a copy of all its values: unshared, each one would draw every frame again. */
const sharedContentOf = (
  { previous, kept }: { previous: CanvasContent; kept: readonly KeptFrame[] },
  { frames, next, ...rest }: CanvasContent,
): CanvasContent => {
  const known = [
    { key: previous.key, frames: previous.frames },
    { key: previous.next?.key, frames: previous.next?.frames ?? [] },
    ...kept.map(({ viewKey, frame }) => ({ key: viewKey, frames: [frame] })),
  ];
  const sharedFramesOf = (key: string | undefined, all: readonly CanvasFrame[]) => {
    const before = new Map(
      known
        .filter((view) => view.key === key)
        .flatMap((view) => view.frames.map((frame) => [frame.id, frame] as const)),
    );

    return all.map((frame) => sharedWith(before.get(frame.id), frame));
  };

  const before = rest.key === previous.next?.key ? { ...previous, ...previous.next?.product } : previous;
  const product = next?.product && sharedWith(previous.next?.product ?? previous, next.product);

  return {
    ...sharedWith(before, rest),
    frames: sharedFramesOf(rest.key, frames),
    ...(next && {
      next: {
        key: next.key,
        frames: sharedFramesOf(next.key, next.frames),
        ...(product && { product }),
        ...(next.soughtPlaces && { soughtPlaces: next.soughtPlaces }),
        ...(next.sections && { sections: next.sections }),
        ...(next.scale !== undefined && { scale: next.scale }),
      },
    }),
  };
};

const splitRecordOf = <T>(record: Record<string, T>, isNext: boolean) =>
  Object.fromEntries(
    Object.entries(record).flatMap(([id, value]) =>
      id.includes(NEXT_FRAME) === isNext ? [[isNext ? id.replace(NEXT_FRAME, '') : id, value]] : [],
    ),
  );

/** The measure of the shown frames and of those drawn unseen, both by their own frame ids. */
const splitMeasureOf = (measure: CanvasMeasure, hasNext: boolean) => {
  const partOf = (isNext: boolean): CanvasMeasure => ({
    heights: measure.heights && splitRecordOf(measure.heights, isNext),
    sectionTops: splitRecordOf(measure.sectionTops, isNext),
    ...(isNext && measure.sectionBoxes && { sectionBoxes: splitRecordOf(measure.sectionBoxes, true) }),
    reach: measure.reach && (isNext || !hasNext) ? splitRecordOf(measure.reach, isNext) : null,
    pinned: splitRecordOf(measure.pinned, isNext),
    sections: splitRecordOf(measure.sections, isNext),
    ...(measure.errors && { errors: splitRecordOf(measure.errors, isNext) }),
    ...(measure.drawn && { drawn: splitRecordOf(measure.drawn, isNext) }),
  });

  return { shown: partOf(false), next: partOf(true) };
};

const FRAME_BORDER_TOP = 1;

const frameStyleOf = (element: HTMLElement) => getComputedStyle(element.parentElement?.parentElement ?? element);

type ScreenView = { tx: number; ty: number; scale: number; w: number; h: number };

/** The grips beside the right and the lower edge of the screen, drawn here so that they move in one paint with its page. */
const screenGripsOf = ({ tx, ty, scale, w, h }: ScreenView) => {
  const [right, bottom] = [tx + w * scale, ty + h * scale];

  return [
    { edge: 'right', left: right + 8, top: (ty + bottom) / 2 - 20, width: 4, height: 40 },
    { edge: 'bottom', left: (tx + right) / 2 - 20, top: bottom + 8, width: 40, height: 4 },
    { edge: 'corner', left: right + 6, top: bottom + 6, width: 8, height: 8 },
  ];
};

@Component({
  selector: 'et-canvas-frames',
  template: `
    <div #layer class="absolute top-0 left-0 origin-top-left">
      @for (frame of content().checked?.frames ?? []; track content().checked?.key + '|' + frame.id) {
        @let checked = content().checked;
        @if (checked && frame.page?.component; as component) {
          <div
            [style.width.px]="frame.w"
            [style.height.px]="frame.h"
            [style.--studio-device]="frame.device ?? 'desktop'"
            [style.--studio-vh.px]="designVhOf(frame.device)"
            [style.--studio-vw.px]="designVwOf(frame.device)"
            class="@container pointer-events-none absolute top-0 left-0 overflow-clip opacity-0 contain-layout"
            inert
            etFrameViewport
          >
            <form (submit)="holdSubmit($event)" class="h-full" etFrameScope>
              <button type="submit" disabled hidden></button>
              <et-design-component-site
                #checkedSite
                [frameKey]="checked.key + '|' + frame.id"
                [file]="component.file"
                [templateError]="component.draws ? null : (component.error ?? null)"
                [frameId]="frame.id"
                [direction]="frame.direction"
                [palette]="frame.palette"
                [typography]="frame.typography"
                [spacing]="frame.spacing"
                [page]="frame.page"
                [alone]="frame.page?.alone ?? null"
                [trial]="frame.page?.trial ?? null"
                [dataSets]="checked.product.dataSets"
                [sdkBase]="checked.product.sdkBase"
                [imageUrls]="checked.product.designImageUrls"
                [icons]="frame.icons"
                [logo]="frame.logo"
                [logoInverse]="frame.logoInverse"
                [device]="frame.device ?? 'desktop'"
                [width]="frame.pageW ?? frame.w"
                isNext
                isChecked
              />
            </form>
          </div>
        }
      }
      @for (one of shownFrames(); track one.key) {
        @let frame = one.frame;
        @let isNext = one.isNext;
        <div
          #frameBox
          [class.opacity-0]="isNext || one.isKept || frame.late"
          [class.pointer-events-none]="isNext || one.isKept || frame.late"
          [inert]="isNext || one.isKept || !!frame.late"
          [attr.data-kept]="one.isKept ? '' : null"
          [style.left.px]="frameLefts()[frame.id] ?? frame.x"
          [style.top.px]="frameTops()[frame.id] ?? frame.y"
          [style.width.px]="frame.w"
          [style.height.px]="frame.h"
          [class.border]="!frame.edgeless"
          [class.rounded-lg]="!frame.edgeless"
          [class.outline-2]="!frame.screen && frame.selectId === content().selectedId"
          [attr.data-frame-box]="isNext || one.isKept || frame.late ? null : frame.id"
          [attr.data-frame-key]="one.key"
          [style.--studio-device]="frame.device ?? 'desktop'"
          [style.--studio-vh.px]="frame.screen ? frame.h / 100 : designVhOf(frame.device)"
          [style.--studio-vw.px]="frame.screen ? frame.w / 100 : designVwOf(frame.device)"
          [style.--studio-screen-vw.px]="frame.screen ? frame.w / 100 : null"
          [attr.data-studio-cut]="(frame.page?.component?.condition && frame.h < frame.contentH) || null"
          [attr.data-screen]="frame.screen || null"
          [attr.data-behind-screen]="(screenId() && !frame.screen) || null"
          class="@container absolute box-content overflow-clip contain-layout border-et-surface-border bg-et-surface-background"
          etFrameViewport
        >
          <form
            #frameScroll
            [attr.data-frame-scroll]="frame.id"
            [inert]="!!screenId() && !frame.screen"
            [class.overflow-hidden]="!frame.screen"
            [class.overflow-x-hidden]="frame.screen"
            [class.overflow-y-auto]="frame.screen"
            (scroll)="frameScrolled(frame.id, $event)"
            (submit)="holdSubmit($event)"
            class="h-full"
            etFrameScope
          >
            <!-- Stays the first button: disabled, it stops Enter in a field from clicking the page's own first button. -->
            <button type="submit" disabled hidden></button>
            @if (frame.drawing) {
              <div
                [attr.data-drawing]="frame.id"
                class="absolute inset-0 flex items-center justify-center text-center text-6xl leading-normal whitespace-pre-line text-et-surface-text-muted"
              >
                {{ frame.drawingStep }}
              </div>
            }
            @if (!frame.drawing && frame.page?.component; as component) {
              <et-design-component-site
                #site
                [frameKey]="one.key"
                [file]="component.file"
                [linkedPageId]="component.pageId ?? null"
                [templateError]="component.draws ? null : (component.error ?? null)"
                [grows]="frame.inWork"
                [frameId]="frame.id"
                [isNext]="isNext"
                [isKept]="one.isKept"
                [direction]="frame.direction"
                [palette]="frame.palette"
                [typography]="frame.typography"
                [spacing]="frame.spacing"
                [page]="frame.page"
                [marked]="!one.isKept && isInMarkedState(frame) ? frame.marked : null"
                [markedComponent]="one.isKept ? null : content().markedComponent"
                [markedUses]="one.isKept ? null : (content().soughtPlaces ?? null)"
                [markedElement]="one.isKept ? null : markedElementIn(frame)"
                [followed]="one.isKept ? null : followedIn(frame)"
                [isMoving]="pull.movingIn() === frame.id"
                [isAnyMoving]="pull.movingIn() !== null"
                [markedOpen]="one.isKept ? null : markedOpenIn(frame)"
                [alone]="frame.page.alone ?? null"
                [trial]="frame.page.trial ?? null"
                [aloneUse]="frame.page.aloneUse ?? null"
                [dataSets]="one.product.dataSets"
                [sdkBase]="one.product.sdkBase"
                [measuresOpened]="content().measuresOpened ?? false"
                [comparesDrawings]="content().comparesDrawings ?? false"
                [imageUrls]="one.product.designImageUrls"
                [icons]="frame.icons"
                [logo]="frame.logo"
                [logoInverse]="frame.logoInverse"
                [device]="frame.device ?? 'desktop'"
                [width]="frame.pageW ?? frame.w"
                [style.min-height.px]="frame.minH"
                [attr.data-frame-id]="frame.id"
              />
            } @else if (frame.view?.name === 'farben') {
              <et-farben-view
                #site
                [view]="frame.view"
                [direction]="frame.direction"
                [palette]="frame.palette"
                [typography]="frame.typography"
                [class.invisible]="frame.drawing"
                [style.min-height.px]="FRAME_MIN_H"
                [attr.data-frame-id]="frame.id"
              />
            } @else if (frame.view?.name === 'schrift') {
              <et-schrift-view
                #site
                [direction]="frame.direction"
                [palette]="frame.palette"
                [typography]="frame.typography"
                [class.invisible]="frame.drawing"
                [style.min-height.px]="FRAME_MIN_H"
                [attr.data-frame-id]="frame.id"
              />
            } @else if (frame.view?.name === 'abstaende') {
              <et-abstaende-view
                #site
                [direction]="frame.direction"
                [palette]="frame.palette"
                [typography]="frame.typography"
                [spacing]="frame.spacing"
                [class.invisible]="frame.drawing"
                [style.min-height.px]="FRAME_MIN_H"
                [attr.data-frame-id]="frame.id"
              />
            } @else if (frame.view?.name === 'icons') {
              <et-icons-view
                #site
                [view]="frame.view"
                [direction]="frame.direction"
                [typography]="frame.typography"
                [icons]="frame.icons"
                [class.invisible]="frame.drawing"
                [style.min-height.px]="FRAME_MIN_H"
                [attr.data-frame-id]="frame.id"
              />
            } @else if (frame.view?.name === 'logo') {
              <et-logo-view
                #site
                [view]="frame.view"
                [direction]="frame.direction"
                [typography]="frame.typography"
                [logo]="frame.logo"
                [class.invisible]="frame.drawing"
                [style.min-height.px]="FRAME_MIN_H"
                [attr.data-frame-id]="frame.id"
              />
            } @else if (!frame.page && !frame.drawing) {
              <et-richtung-view
                #site
                [direction]="frame.direction"
                [style.min-height.px]="FRAME_MIN_H"
                [attr.data-frame-id]="frame.id"
              />
            }
          </form>
        </div>
      }
    </div>
    @for (grip of screenGrips(); track grip.edge) {
      <div
        [style.left.px]="grip.left"
        [style.top.px]="grip.top"
        [style.width.px]="grip.width"
        [style.height.px]="grip.height"
        [attr.data-screen-grip]="grip.edge"
        class="pointer-events-none fixed rounded-full bg-et-surface-text-muted"
        aria-hidden="true"
      ></div>
    }
    <et-element-values [values]="pull.movingIn() ? null : marked()" [fixed]="fixedPiece()?.fixed ?? null" />
    <et-inspect-mark [mark]="inspected()" />
    <div
      [style.cursor]="hitSurfaceCursor()"
      [class.pointer-events-none]="!hitSurfaceCursor()"
      class="fixed inset-0"
      data-canvas-hit-surface
      aria-hidden="true"
    ></div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    DesignComponentSiteComponent,
    ElementValuesComponent,
    RichtungViewComponent,
    FarbenViewComponent,
    SchriftViewComponent,
    AbstaendeViewComponent,
    LogoViewComponent,
    IconsViewComponent,
    FrameScopeDirective,
    FrameViewportDirective,
    InspectMarkComponent,
  ],
  host: { class: 'block' },
})
export class CanvasFramesComponent {
  private appRef = inject(ApplicationRef);
  private zoom = injectCanvasZoom();
  private destroyRef = inject(DestroyRef);
  private renderer = injectRenderer();
  private overlayManager = injectOverlayManager();
  private designFrames = injectDesignFrames();
  private layer = viewChild.required<ElementRef<HTMLElement>>('layer');
  private mountedBoxes = viewChildren('frameBox', { read: ElementRef<HTMLElement> });
  private mountedScrolls = viewChildren('frameScroll', { read: ElementRef<HTMLElement> });
  private mountedElements = viewChildren('site', { read: ElementRef<HTMLElement> });
  private mountedSites = viewChildren<FrameSite>('site');
  private checkedSites = viewChildren<DesignComponentSiteComponent>('checkedSite');
  private keptFrames = signal<readonly KeptFrame[]>([]);
  /** The place of each frame in the DOM: a mounted one never moves there, or it would lose its scroll places. */
  private mountOrder = new Map<string, number>();
  private takeOver = createQuietRun();
  private statesChecked: ((checked: CheckedStates) => void) | null = null;
  private lastChecked: string | null = null;
  protected readonly FRAME_MIN_H = FRAME_MIN_H;
  protected content = signal<CanvasContent>(EMPTY);
  protected shownFrames = computed(() => {
    const content = this.content();
    const { key = '', frames, next } = content;
    const partOf = (part: { key: string; frames: readonly CanvasFrame[] }, isNext: boolean) =>
      part.frames.map((frame) => ({
        key: `${part.key}|${frame.id}`,
        frame: isNext
          ? { ...frame, id: `${NEXT_FRAME}${frame.id}`, selectId: `${NEXT_FRAME}${frame.selectId}` }
          : this.atScreenSize(frame),
        isNext,
        isKept: false,
        product: (isNext && next?.product) || content,
      }));
    const kept = this.keptFrames().map(({ viewKey, frame, product }) => ({
      key: `${viewKey}|${frame.id}`,
      frame: { ...frame, id: `${KEPT_FRAME}${viewKey}|${frame.id}`, selectId: KEPT_FRAME },
      isNext: false,
      isKept: true,
      product,
    }));
    const all = [...partOf({ key, frames }, false), ...(next ? partOf(next, true) : []), ...kept];
    const placeOf = (one: { key: string }) => this.mountOrder.get(one.key) ?? Infinity;
    const ordered = content.keepsFor ? all.sort((a, b) => placeOf(a) - placeOf(b) || 0) : all;

    // Ordering: an id means the first element of the document that has it, and the person sees only the screen.
    return [...ordered.filter(({ frame }) => frame.screen), ...ordered.filter(({ frame }) => !frame.screen)];
  });
  /** The place in the content of each frame in use. */
  private usedPlaces = computed(
    () =>
      new Map(
        viewsOf(this.content())
          .flatMap(({ key, frames }) => frames.map(({ id }) => `${key}|${id}`))
          .map((key, place) => [key, place]),
      ),
    // Unequal for the same frames, each content message would run the effects on the sites, whose measures send the next content.
    { equal: (a, b) => JSON.stringify([...a]) === JSON.stringify([...b]) },
  );
  /** In the order of the content, without the kept pages: every reader of the mounted frames goes through these. */
  private frameBoxes = computed(() => this.usedOf(this.mountedBoxes(), ({ nativeElement }) => nativeElement));
  private frameScrolls = computed(() => this.usedOf(this.mountedScrolls(), ({ nativeElement }) => nativeElement));
  private usedSites = computed(() => this.usedOf(this.keyedSites(), ({ element }) => element));
  protected screenId = computed(() => this.content().frames.find(({ screen }) => screen)?.id ?? null);
  /** Where the screen stands and how large it is, as the last view said. */
  private screenView = signal<ScreenView | null>(null, {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  /** The newest view of the screen: a heavy page lays out once per paint, however many came in meanwhile. */
  private waitingView: CanvasView | null = null;
  protected screenGrips = computed(() => {
    const view = this.screenView();

    return view && this.screenId() ? screenGripsOf(view) : [];
  });
  private visits = createScreenVisits(this.renderer);
  protected frameTops = signal<Readonly<Record<string, number>>>(
    {},
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  protected frameLefts = signal<Readonly<Record<string, number>>>(
    {},
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private scrollOffsets: Readonly<Record<string, number>> = {};
  private inputMode = signal<CanvasInputMode>({ cursor: 'default' });
  private scale = 1;
  /** Above zero while a new view waits for its paint. */
  private paintRun = 0;
  private unsentMeasure: CanvasMeasure | null = null;
  private offsetY = 0;
  private edgeCuts = new WeakMap<HTMLElement, string | null>();
  private scrolledDown = new WeakSet<HTMLElement>();
  private measured: ((measure: CanvasMeasure) => void) | null = null;
  private inputsShown: ((inputs: AloneInputs) => void) | null = null;
  private sentInputs = new Map<string, string>();
  private outlined: ((outline: FrameOutline, mark?: PieceMark) => void) | null = null;
  private inspector = createInspector();
  private inspects$ = new Subject<void>();
  private isControlHeld = false;
  private pointer: { x: number; y: number } | null = null;
  protected inspected = signal<InspectMark | null>(null, {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  protected marked = signal<MarkedValues | null>(null, {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  /** The frame whose mark carries the values: the one inspected last, while it shows the mark. */
  private valuesFrameId: string | null = null;
  private outlineChanges$ = new Subject<void>();
  private sentOutlines = new Map<string, string>();
  private openedMemories = new Map<string, PageMemory>();
  private input: ((input: CanvasInput) => void) | null = null;
  private markKey = computed(() => {
    const { frames, markedComponent, markedElement, soughtPlaces, selectedId } = this.content();
    const marked = new Set(frames.flatMap((frame) => frame.marked ?? []));

    return JSON.stringify([[...marked], markedComponent, markedElement, soughtPlaces, selectedId]);
  });
  /** The piece moved last; any other mark ends the following for good. */
  public followed = linkedSignal<string, FollowedPiece | null>({ source: this.markKey, computation: () => null });
  private fixedPulls$ = new Subject<FixedPiece>();
  /** The pulled piece whose order cannot change by hand, until another piece is marked. */
  protected fixedPiece = linkedSignal<string, FixedPiece | null>({ source: this.markKey, computation: () => null });
  protected pull = createPiecePull({
    pieceAt: (point) => this.draggableAt(point),
    markOf: (frameId) => this.pageSiteOf(frameId)?.markLook() ?? {},
    send: (input) => this.input?.(input),
    moved: ({ frameId, piece, id, text, row }) => {
      if (this.pageSiteOf(frameId)?.isMarkedByPlace(piece))
        this.followed.set({
          id,
          frameId,
          piece,
          text,
          row,
          way: wayInPage(piece),
          place: null,
          movedText: null,
        });
      this.appRef.tick();
    },
    refused: (id) => {
      this.followed.update((followed) => (followed?.id === id ? null : followed));
      this.appRef.tick();
    },
    rested: () => {
      this.appRef.tick();
      this.outlineChanges$.next();
    },
    stays: (piece) => this.fixedPulls$.next(piece),
    held: () => this.designFrames.hold(),
    freed: () => this.designFrames.free(),
  });
  protected hitSurfaceCursor = computed(() => {
    const cursor = this.pull.heldIn() ? 'grabbing' : this.inputMode().cursor;

    return cursor === 'default' || this.screenId() ? null : cursor;
  });
  /** Who got the last press; it keeps the release and its click too, wherever the pointer is by then. */
  private press: 'frame' | 'studio' | null = null;
  private pressedBox: HTMLElement | null = null;
  /** The sites a measure counts: a frame that still shows the file before has none. */
  private shownSites = computed(() => this.usedSites().filter(({ site }) => showsItsFile(site)));
  private pageSites = computed(() =>
    this.shownSites().flatMap(({ site, element }) => (isPageSite(site) ? [{ site, element }] : [])),
  );

  /** The page in use tells Studio nothing by its size: measured, each step of a drag would lay out Studio too. */
  private measuredSites = computed(() =>
    this.shownSites().filter(({ element }) => element.dataset['frameId'] !== this.screenId()),
  );

  private finishedFrames = computed(
    () => {
      const sites = new Map(this.shownSites().map(({ site, key }) => [key, site] as const));

      const finishedOf = (frames: readonly CanvasFrame[], key = '') =>
        frames.flatMap((frame) => {
          const site = sites.get(`${key}|${frame.id}`);

          return site && (!isPageSite(site) || site.isFinished()) ? [finishedKeyOf(frame)] : [];
        });
      const { key, frames, next } = this.content();

      return {
        late: finishedOf(
          frames.filter(({ late }) => late),
          key,
        ),
        next: finishedOf(next?.frames ?? [], next?.key),
      };
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );

  private renderedFinished = { late: [] as string[], next: [] as string[] };

  public readonly bridge: CanvasBridge = {
    setView: (view) => this.setView(view),
    setContent: (content) => this.setContent(content),
    setInputMode: (mode) => this.setInputMode(mode),
    setControlHeld: (isHeld) => this.setControlHeld(isHeld),
    pointerLeft: () => {
      this.pointer = null;
      this.inspects$.next();
    },
    cancelPieceDrag: () => this.pull.cancel(),
    pieceAnswered: (answer) => {
      const { id, place } = answer;
      this.pull.answered(answer);
      if (!answer.isWritten || !place) return;
      this.followed.update((followed) => (followed?.id === id ? { ...followed, place } : followed));
      this.appRef.tick();
      this.outlineChanges$.next();
    },
    onInput: (callback) => {
      this.input = callback;
      this.pull.reconnected();

      return () => {
        if (this.input === callback) this.input = null;
      };
    },
    onMeasure: (callback) => {
      this.measured = callback;

      return () => {
        if (this.measured === callback) this.measured = null;
      };
    },
    onOutline: (callback) => {
      this.sentOutlines.clear();
      this.outlined = callback;
      this.outlineChanges$.next();

      return () => {
        if (this.outlined === callback) this.outlined = null;
      };
    },
    onInputs: (callback) => {
      this.sentInputs.clear();
      this.inputsShown = callback;
      this.sendInputs();

      return () => {
        if (this.inputsShown === callback) this.inputsShown = null;
      };
    },
    pointInfoAt: (frameId, { inspects, clicks, ...point }) => {
      const pageSite = this.pageSiteOf(frameId);
      const inspected = inspects ? this.inspectedIn(frameId, point) : null;
      if (inspected) this.valuesFrameId = frameId;
      for (const { site } of this.pageSites())
        site.inspectedRoot.set((site.frameId() === frameId && inspected?.element) || null);
      const element = inspected?.path ?? pageSite?.aloneElementPathAt(point);
      const sections = pageSite?.sectionDom ?? null;
      const inSection = sections?.componentPlacesAt(point) ?? [];
      const opened = this.openedAt(frameId, { point, inSection });
      const shown = this.pageSites().find(({ site }) => site.frameId() === frameId);
      const open = shown && !shown.site.alone() ? openAreaKeyAt(shown.site.pageElement(), point) : null;
      const sectionName = this.siteOf(frameId)?.sectionAt(point) ?? null;
      const sdkPart = sectionName && pageSite?.sdkPartAt(point);
      const headings = shown ? drawingHeadingsAtIn(shown.site.pageElement(), point) : [];
      const sectionId = opened?.section === '' ? null : (opened?.section ?? sections?.sectionIdAt(point) ?? null);

      const showing = clicks ? this.framesShowing(frameId, { point, element: inspected?.element }) : [];

      return {
        sectionId,
        sectionName,
        ...(sdkPart && { sdkPart }),
        ...(headings.length && { headings }),
        components: opened?.components ?? inSection,
        sectionTop: sectionId === null ? null : (sections?.sectionTopsOf()[sectionId] ?? null),
        ...(element && { element }),
        ...(inspected?.keys && { inspected: inspected.keys }),
        ...(open && { open }),
        ...(showing.length && { showing }),
      };
    },
    markedRects: () => {
      const { clientWidth, clientHeight } = this.layer().nativeElement.ownerDocument.documentElement;

      return this.pageSites().flatMap(({ site }) =>
        site.markBoxes().flatMap(({ nativeElement }) => {
          const rect = nativeElement.getBoundingClientRect();
          const [left, top] = [Math.max(0, rect.left), Math.max(0, rect.top)];
          const [right, bottom] = [Math.min(clientWidth, rect.right), Math.min(clientHeight, rect.bottom)];

          return right > left && bottom > top ? [{ frameId: site.frameId(), left, top, right, bottom }] : [];
        }),
      );
    },
    sectionRectsOf: (sectionId) =>
      this.pageSites().flatMap(({ site, element }) =>
        site.sectionDom.sectionRectOf(sectionId).map(({ left, right, top, bottom }) => ({
          frameId: element.dataset['frameId'] ?? '',
          left,
          right,
          top,
          bottom,
        })),
      ),
    workRectsOf: (sectionIds) =>
      this.pageSites().flatMap(({ site, element }) =>
        site.isNext()
          ? []
          : workRectsIn(site.pageElement(), {
              sectionIds,
              frameId: element.dataset['frameId'] ?? '',
              scale: this.scale,
            }),
      ),
    unsettled: () => {
      const keys = new Set(this.designFrames.unsettled());

      return this.shownFrames().flatMap(({ key, frame }) => (keys.has(key) ? [frame.id] : []));
    },
    onUnsettled: (callback) => this.designFrames.watchUnsettled(callback),
    holdDesign: () => this.designFrames.hold(),
    freeDesign: () => this.designFrames.free(),
    onStatesMarked: (callback) => this.designFrames.watchStates(callback),
    onStatesChecked: (callback) => {
      this.statesChecked = callback;

      return () => {
        if (this.statesChecked === callback) this.statesChecked = null;
      };
    },
    onDesignChange: (callback) => this.designFrames.watchChanges(callback),
  };

  public constructor() {
    keepEffects(effect(() => this.sendInputs()));
    keepHooks(afterNextRender(() => undefined));
    effect(() => this.sendCheckedStates());
    this.destroyRef.onDestroy(this.designFrames.watchRedraws((sources) => this.dropKept(sources)));
    const document = inject(DOCUMENT);
    const platform = inject(KBD_PLATFORM);
    const win = document.defaultView;
    afterNextRender(() => {
      if (!win) return;
      publishRoundRender(win, this.bridge);
      this.destroyRef.onDestroy(watchBeyondScreen(this.renderer, this.layer().nativeElement));
      serveCanvasBridge$({ win, bridge: this.bridge, shellOrigin: shellOriginOf(document) })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe();
    });
    if (win) {
      keepFocusOutOfFrames();
      const modals = keepModalsInFrames();
      keepPopoversInFrames();

      controlHeld$(win)
        .pipe(
          tap((isHeld) => this.setControlHeld(isHeld)),
          takeUntilDestroyed(),
        )
        .subscribe();
      this.inspects$
        .pipe(
          auditTime(0, animationFrameScheduler),
          tap(() => {
            this.inspected.set(this.inspectedAt());
            const before = this.marked();
            this.marked.set(this.markedShown());
            // In this frame already: the field would trail the page by one frame while the canvas moves.
            if (this.marked() !== before) this.appRef.tick();
          }),
          takeUntilDestroyed(),
        )
        .subscribe();

      // Every link, form and script of a page would load over the canvas. A reload must go on: Vite asks for it.
      fromEvent<NavigateEvent>(win.navigation, 'navigate')
        .pipe(
          filter((event) => event.navigationType !== 'reload'),
          tap((event) => event.preventDefault()),
          takeUntilDestroyed(),
        )
        .subscribe();

      // eslint-disable-next-line ethlete/prefer-scroll-state -- the canvas document must never scroll: Studio's chips and pins assume its origin
      fromEvent(win, 'scroll')
        .pipe(
          tap(() => win.scrollTo(0, 0)),
          takeUntilDestroyed(),
        )
        .subscribe();

      merge(...FORWARDED_TYPES.map((type) => fromEvent<MouseEvent>(win, type, { capture: true, passive: false })))
        .pipe(
          tap((event) => this.forwardPointer(event)),
          takeUntilDestroyed(),
        )
        .subscribe();

      merge(
        // Captured before the canvas holds the button back, and prevented: Chromium would step through Studio's own history.
        fromEvent<MouseEvent>(win, 'mouseup', { capture: true }).pipe(
          map((event) => ({ event: event as Event, by: visitStepOfButton(event) })),
        ),
        fromEvent<KeyboardEvent>(win, 'keydown').pipe(
          map((event) => ({ event: event as Event, by: visitStepOfKeys(event, platform) })),
        ),
      )
        .pipe(
          tap(({ event, by }) => {
            if (!by || !this.screenId()) return;
            event.preventDefault();
            this.input?.({ type: 'visit-step', by });
          }),
          takeUntilDestroyed(),
        )
        .subscribe();

      fromEvent<MouseEvent>(win, 'click')
        .pipe(
          tap((event) => this.followLink(event)),
          takeUntilDestroyed(),
        )
        .subscribe();

      merge(...HELD_TYPES.map((type) => fromEvent<MouseEvent>(win, type, { capture: true, passive: false })))
        .pipe(
          filter((event) => event.isTrusted && !this.belongsToFrame(event)),
          tap((event) => {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.type === 'contextmenu') {
              this.input?.({ type: 'menu', x: event.clientX, y: event.clientY, byKey: isMenuKey(event) });
            }
          }),
          takeUntilDestroyed(),
        )
        .subscribe();

      fromEvent<KeyboardEvent>(win, 'keydown', { capture: true })
        .pipe(
          filter((event) => event.key === 'Escape' && this.screenOverlays().every(isOverlayClosing)),
          // Not one after the other: how the page answers a key can only be seen while that key runs.
          mergeMap((event) => {
            const box = this.screenBox();
            if (box && !modals.escape()) {
              return pageAnswersEscape$(event, { box, app: this.appRef, view: win });
            }
            event.preventDefault();
            if (!box && !modals.escape()) this.input?.({ type: 'escape' });

            return of(true);
          }),
          tap((isAnswered) => !isAnswered && this.input?.({ type: 'escape' })),
          takeUntilDestroyed(),
        )
        .subscribe();

      // Not captured: a page that handles the keys itself has prevented the default by then.
      fromEvent<KeyboardEvent>(win, 'keydown')
        .pipe(
          tap((event) => {
            const direction = stepOfKeys(event, platform);
            if (!direction) return;
            event.preventDefault();
            if (!event.repeat) this.input?.({ type: 'step', direction });
          }),
          takeUntilDestroyed(),
        )
        .subscribe();
    }

    afterRenderEffect({
      mixedReadWrite: () => {
        const frame = this.content().frames.find(({ screen }) => screen);
        const site = this.shownSites().find(({ element }) => element.dataset['frameId'] === frame?.id);
        const scroller = site && this.frameScrolls().find((ref) => ref.nativeElement.contains(site.element));
        if (frame?.visit && scroller) this.visits.show(frame.visit, scroller.nativeElement);
      },
    });
    this.fixedPulls$
      .pipe(
        switchMap((piece) => merge(of(piece), of(null).pipe(delay(FIXED_SHOWN_MS)))),
        tap((piece) => {
          this.fixedPiece.set(piece);
          this.inspects$.next();
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
    effect(() => {
      for (const { site } of this.pageSites()) site.markedValues();
      this.inspects$.next();
    });
    effect(() => {
      if (!this.followed()) untracked(() => this.outlineChanges$.next());
    });
    effect(() => {
      if (this.content().soughtPlaces) untracked(() => this.outlineChanges$.next());
    });
    effect(() => {
      for (const { site } of this.pageSites()) site.isFinished();
      untracked(() => this.outlineChanges$.next());
    });
    effect((onCleanup) => onCleanup(keepAtRest(this.layer().nativeElement)));
    this.destroyRef.onDestroy(this.designFrames.updateInSightFirst((site) => this.isInSight(site)));

    this.outlineChanges$
      .pipe(
        audit(() => canvasTimer$(OUTLINE_PAUSE_MS)),
        tap(() => {
          this.sendOutlines();
          this.inspector.drop();
          this.inspects$.next();
        }),
        takeUntilDestroyed(),
      )
      .subscribe();

    effect((onCleanup) => {
      // eslint-disable-next-line ethlete/no-native-observers -- one observer watches every page frame; signalElementMutations watches a single element
      const observer = new MutationObserver(() => this.outlineChanges$.next());
      const elements = this.pageSites().map(({ element }) => element);
      for (const element of elements) observer.observe(element, OUTLINE_MUTATIONS);
      const stopSizes = observeBorderBoxes(
        this.measuredSites().map(({ element }) => element),
        () => this.outlineChanges$.next(),
      );
      this.outlineChanges$.next();
      onCleanup(() => {
        observer.disconnect();
        stopSizes();
      });
    });

    // An error text can change without any box changing its size, which is all the observer below reports.
    effect(() => {
      this.frameErrors();
      untracked(() => this.sendMeasure());
    });

    effect(() => {
      if (!this.drawnUses().length) return;
      untracked(() => this.sendMeasure());
    });

    // After the render: before it a frame counts as finished while its box still has the size of the render before.
    afterRenderEffect(() => {
      this.renderedFinished = this.finishedFrames();
      for (const { site } of this.pageSites()) site.isRedrawing();
      // The width of a component shown alone changes no box the observer below watches.
      this.aloneWidths();
      untracked(() => this.sendMeasure({ includeHeights: true }));
    });

    effect((onCleanup) => {
      const sites = this.measuredSites();
      const elements = sites.map(({ element }) => element);
      const sections = sites.flatMap(({ site }) => (isPageSite(site) ? site.sectionDom.sectionElementsOf() : []));
      onCleanup(
        observeBorderBoxes([...elements, ...sections], () => {
          this.applyScrolls();
          this.sendMeasure({ includeHeights: true });
        }),
      );
    });
  }

  protected designVhOf(device: 'desktop' | 'phone' | null | undefined) {
    return DESIGN_FRAME_VH[device ?? 'desktop'];
  }

  protected designVwOf(device: 'desktop' | 'phone' | null | undefined) {
    return DESIGN_FRAME_VW[device ?? 'desktop'];
  }

  protected holdSubmit(event: SubmitEvent) {
    const method =
      (event.submitter as HTMLButtonElement | null)?.formMethod || (event.target as HTMLFormElement).method;
    if (method !== 'dialog') event.preventDefault();
  }

  protected frameScrolled(frameId: string, event: Event) {
    if (!(event.target instanceof HTMLElement)) return;
    const { scrollTop } = event.target;
    if (this.scrolledDown.has(event.target) !== scrollTop > 0) {
      if (scrollTop > 0) this.scrolledDown.add(event.target);
      else this.scrolledDown.delete(event.target);
      this.cutFramesToWholePixels();
    }
    if (frameId !== this.screenId()) return;
    const left = this.visits.scrolled(scrollTop);
    if (left) this.input?.({ type: 'visit-top', ...left });
  }

  /** A mark stands in the state it was made in, on both devices. */
  protected isInMarkedState({ selectId }: CanvasFrame) {
    const stateOf = (id: string | null) => (id?.startsWith(drawingFrameOf('')) ? id : null);

    return stateOf(selectId.replace(NEXT_FRAME, '')) === stateOf(this.content().selectedId);
  }

  protected markedOpenIn(frame: CanvasFrame) {
    const marked = this.content().markedElement;

    return marked && 'open' in marked && marked.open && this.isInMarkedState(frame)
      ? { key: marked.open, isInside: 'at' in marked || !!marked.isInside }
      : null;
  }

  protected markedElementIn({ device, page }: CanvasFrame) {
    const marked = this.content().markedElement;
    if (marked && 'at' in marked) return typeof page?.alone === 'string' ? null : marked.at;
    if (!marked || !('file' in marked) || typeof page?.alone !== 'string' || page.component?.file !== marked.file)
      return null;

    return (device ?? 'desktop') === marked.device && aloneIdOf(page.drawingOf ?? page.alone) === marked.component
      ? marked.path
      : null;
  }

  /** A component standing alone carries its mark on one device only. */
  protected followedIn({ id, page }: CanvasFrame) {
    const followed = this.followed();

    return page?.alone && followed?.frameId !== id ? null : followed;
  }

  private sendCheckedStates() {
    const checked = this.content().checked;
    if (!checked || checked.key === this.lastChecked) return;
    const sites = this.checkedSites().filter((site) => site.frameKey().startsWith(`${checked.key}|`));
    const answers = sites.map((site) => [site.frameId(), site.missingState()] as const);
    if (sites.length < checked.frames.length || answers.some(([, words]) => words === undefined)) return;
    this.lastChecked = checked.key;
    this.statesChecked?.({
      key: checked.key,
      missing: Object.fromEntries(answers.flatMap(([id, words]) => (words ? [[id, words]] : []))),
    });
  }

  private followLink(event: MouseEvent) {
    const frame = this.content().frames.find(({ screen }) => screen);
    const box = this.screenBox();
    if (!frame || !box || event.defaultPrevented || !(event.target instanceof Element)) return;
    const product = {
      box,
      pageIds: this.content().pageIds ?? [],
      openPageId: shownPageIdOf(frame.page?.component),
    };
    const link = screenLinkOf(event.target, product);
    if (link) return this.input?.({ type: 'link', ...link });
    const missing = missingLinkOf(event.target, product);
    const win = box.ownerDocument.defaultView;
    if (!missing || !win) return;
    const active = box.ownerDocument.activeElement;
    // Studio's offer takes the focus and gives it to the frame alone: without this the person starts again at the top.
    fromEvent(win, 'focus')
      .pipe(
        take(1),
        tap(() => active instanceof HTMLElement && box.contains(active) && active.focus({ preventScroll: true })),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
    this.input?.({ type: 'missing-page', ...missing });
  }

  private setControlHeld(isHeld: boolean) {
    if (this.isControlHeld === isHeld) return;
    this.isControlHeld = isHeld;
    this.inspects$.next();
  }

  private inspectedAt() {
    const { pointer } = this;
    if (!this.isControlHeld || !pointer || this.screenId() || this.inputMode().cursor !== 'default') return null;
    const box = this.frameBoxes().find((ref) => rectHolds(ref.nativeElement.getBoundingClientRect(), pointer));
    const frameId = box?.nativeElement.dataset['frameBox'];
    const pageSite = this.pageSites().find(({ site }) => site.frameId() === frameId);

    return pageSite ? this.inspector.markAt(pageSite, pointer) : null;
  }

  private markedShown(): MarkedValues | null {
    if (this.screenId()) return null;
    const { clientWidth, clientHeight } = this.layer().nativeElement.ownerDocument.documentElement;
    const shown = this.pageSites().flatMap(({ site, element }) => {
      const fixed = this.fixedPiece();
      const stays = fixed?.frameId === site.frameId() ? { element: fixed.piece, rows: [] } : null;
      const values = site.isNext() ? null : (site.markedValues() ?? stays);
      if (!values || !(values.rows.length || stays) || !isDrawn(values.element)) return [];
      const rect = shownRectOf(values.element);
      const left = Math.max(0, rect.left);
      const top = Math.max(0, rect.top);
      const width = Math.min(clientWidth, rect.right) - left;
      const height = Math.min(clientHeight, rect.bottom) - top;

      const frameTop = element.getBoundingClientRect().top;

      return width > 0 && height > 0
        ? [{ frameId: site.frameId(), rows: values.rows, left, top, width, height, frameTop }]
        : [];
    });
    const one = shown.find(({ frameId }) => frameId === this.valuesFrameId) ?? shown[0];
    if (!one) return null;
    const { frameId, ...values } = one;
    this.valuesFrameId = frameId;

    return values;
  }

  /** The other frames that show what was clicked at `point` of `frameId`. */
  private framesShowing(frameId: string, { point, element }: { point: { x: number; y: number }; element?: Element }) {
    const from = this.pageSites().find(({ site }) => site.frameId() === frameId);
    const root = from?.site.pageElement();
    const clicked = element ?? (root && elementAtIn(root, point));
    const [key] = root && clicked ? pageElementKeysOf(root, clicked) : [];
    if (!key) return [];

    return this.pageSites().flatMap(({ site, element: page }) => {
      const id = site.frameId();
      if (id === frameId || site.isNext()) return [];
      const scroller = this.frameScrolls().find((ref) => ref.nativeElement.contains(page))?.nativeElement;
      const same = scroller && pageElementAt(site.pageElement(), key);

      return same && isInViewOf(scroller, same as HTMLElement) ? [id] : [];
    });
  }

  private inspectedIn(frameId: string, point: { x: number; y: number }) {
    const shown = this.pageSites().find(({ site }) => site.frameId() === frameId);
    const hit = shown && this.inspector.hitAt(shown, point);
    if (!hit) return null;

    return shown.site.alone()
      ? { path: hit.path }
      : { keys: pageElementKeysOf(shown.site.pageElement(), hit.element), element: hit.element };
  }

  private atScreenSize(frame: CanvasFrame): CanvasFrame {
    const size = frame.screen && this.screenView();
    if (!size) return frame;
    const { w, h } = size;

    return { ...frame, w, h, pageW: w, minH: h, contentH: h };
  }

  private setView(view: CanvasView) {
    const isWaiting = !!this.waitingView;
    this.waitingView = view.screen && this.screenId() ? view : null;
    if (!this.waitingView) this.applyView(view);
    else if (!isWaiting) requestAnimationFrame(() => this.waitingView && this.applyView(this.waitingView));
  }

  private applyView(view: CanvasView) {
    this.waitingView = null;
    const { scale } = view;
    const rescaled = this.scale !== (scale || 1);
    const previousTops = this.frameTops();
    const previousLefts = this.frameLefts();
    const previousScreen = this.screenView();
    this.placeLayer(view);
    if (
      this.frameTops() !== previousTops ||
      this.frameLefts() !== previousLefts ||
      this.screenView() !== previousScreen
    )
      this.appRef.tick();
    this.designFrames.catchUpInSight();
    this.cutFramesToWholePixels();
    const scrolled = this.applyScrolls();
    if ((rescaled || scrolled) && !this.screenId()) this.sendMeasure({ includeReach: scrolled });
  }

  private placeLayer({ tx, ty, scale, frameTops = {}, frameLefts = {}, scrolls = {}, screen }: CanvasView) {
    this.screenView.set(screen ? { tx, ty, scale, ...screen } : null);
    this.frameTops.set(frameTops);
    this.frameLefts.set(frameLefts);
    this.scale = scale || 1;
    this.zoom.shown.set(this.scale);
    this.offsetY = ty;
    this.scrollOffsets = scrolls;
    this.inspects$.next();
    this.renderer.setStyle(this.layer().nativeElement, { transform: `translate(${tx}px, ${ty}px) scale(${scale})` });
  }

  /** A frame drawn unseen counts too: Studio waits for it and shows it without a further look. */
  private isInSight(site: HTMLElement) {
    // eslint-disable-next-line ethlete/no-dom-query -- the frame around a site is drawn by the template above
    if (site.closest('[data-screen], [inert]')) return true;
    const { left, top, right, bottom } = site.getBoundingClientRect();
    const { clientWidth, clientHeight } = site.ownerDocument.documentElement;

    return right > 0 && bottom > 0 && left < clientWidth && top < clientHeight;
  }

  private setContent(content: CanvasContent) {
    const { key } = this.content();
    const isOther = key !== content.key;
    if (isOther && key !== undefined) this.answerAfterPaint();
    this.takeContent(content);
    if (content.view) {
      this.waitingView = null;
      this.placeLayer(content.view);
    }
    this.zoom.next.set(content.next?.scale ?? this.scale);
    this.takeOver.during(() => this.appRef.tick());
    this.designFrames.catchUpInSight();
    if (isOther) this.outlineChanges$.next();
    this.cutFramesToWholePixels();
    this.applyScrolls();
    this.sendMeasure({ includeHeights: true });
  }

  private takeContent(sent: CanvasContent) {
    const before = this.content();
    const kept = this.keptFrames();
    const content = sharedContentOf({ previous: before, kept }, sent);
    const views = viewsOf(content);
    const used = new Set(views.map(({ key }) => key));
    const returning = views.flatMap(({ key, frames, product }) =>
      frames.map((frame) => [`${key}|${frame.id}`, { frame, product }] as const),
    );
    const asked = new Map(returning);
    const isStale = (one: KeptFrame) => {
      const now = asked.get(`${one.viewKey}|${one.frame.id}`);

      return !content.keepsFor || (used.has(one.viewKey) && (!now || !isSamePage(one, now)));
    };
    const isOtherProduct = before.keepsFor !== content.keepsFor;
    const standing = isOtherProduct ? [] : kept.filter((one) => !isStale(one));
    if (standing.length < kept.length) {
      // Gone before the content comes, or the new page would be taken for the kept one.
      this.keptFrames.set(standing);
      this.appRef.tick();
    }
    const left = isOtherProduct || !content.keepsFor ? [] : viewsOf(before).filter(({ key }) => !used.has(key));
    const next = left.reduce((all, view) => this.keptWith(all, view), standing);
    const still = withinLimit(next.filter(({ viewKey }) => !used.has(viewKey)));
    const shown = new Set<string>(
      [...views].reverse().flatMap(({ key, frames }) => frames.map(({ id }) => `${key}|${id}`)),
    );
    const resting = new Set(still.map(({ viewKey, frame }) => `${viewKey}|${frame.id}`));
    this.mountOrder = this.mountOrderOf([...shown, ...resting], resting);
    const rested = new Set(standing.map(({ viewKey, frame }) => `${viewKey}|${frame.id}`));
    const boxesOf = (isOne: (key: string) => boolean) =>
      this.mountedBoxes().flatMap(({ nativeElement }) => (isOne(frameKeyOf(nativeElement)) ? [nativeElement] : []));
    // Before the content comes: with it the scripts of the page on screen run.
    putKeptLast({
      used: boxesOf((key) => shown.has(key)),
      kept: boxesOf((key) => resting.has(key) && rested.has(key)),
      left: boxesOf((key) => resting.has(key) && !rested.has(key)),
    });
    this.content.set(content);
    this.keptFrames.set(still);
  }

  /**
   * The next view mounts in front of the page on screen: an id its first render looks up means the first element that has it.
   * A new frame never comes in front of a kept one: Angular would mount it at the place that one was moved to.
   */
  private mountOrderOf(keys: readonly string[], resting: ReadonlySet<string>) {
    const wanted = new Set(keys);
    const order = [...this.mountOrder.keys()].filter((key) => wanted.has(key));
    const front = order.findIndex((key) => !resting.has(key));
    let last = (front < 0 ? order.length : front) - 1;
    for (const key of keys) {
      const place = order.indexOf(key);
      last = place < 0 ? last + 1 : place;
      if (place >= 0) continue;
      while (resting.has(order[last] ?? '')) last++;
      order.splice(last, 0, key);
    }

    return new Map(order.map((key, place) => [key, place]));
  }

  /** A page is kept with all its frames or not at all. */
  private keptWith(kept: readonly KeptFrame[], { key, frames, product }: ReturnType<typeof viewsOf>[number]) {
    const others = kept.filter(({ viewKey }) => viewKey !== key);
    const sites = new Map(this.usedSites().map((one) => [one.key, one]));
    const canRest = frames.every((frame) => {
      const site = sites.get(`${key}|${frame.id}`)?.site;

      return isKeepable(frame) && isPageSite(site) && site.canRest();
    });
    if (!key || !frames.length || !canRest) return others;
    const bytes = heldBytesOf(frames.flatMap(({ id }) => sites.get(`${key}|${id}`)?.element ?? []));
    const { designImageUrls, dataSets, sdkBase } = product;

    return [
      ...others,
      ...frames.map((frame, index) => ({
        viewKey: key,
        frame,
        product: { designImageUrls, dataSets, sdkBase },
        bytes: index ? 0 : bytes,
      })),
    ];
  }

  /** Drops the kept pages that may draw one of the changed `sources`; all of them for `null`. */
  private dropKept(sources: readonly string[] | null) {
    const kept = this.keptFrames();
    const sites = new Map(this.keyedSites().map(({ key, site }) => [key, site]));
    const isOutdated = ({ viewKey, frame }: KeptFrame) => {
      const site = sites.get(`${viewKey}|${frame.id}`);

      return !sources || !isPageSite(site) || site.mayDraw(sources);
    };
    const outdated = new Set(kept.filter(isOutdated).map(({ viewKey }) => viewKey));
    if (!outdated.size) return;
    this.keptFrames.set(kept.filter(({ viewKey }) => !outdated.has(viewKey)));
    this.appRef.tick();
  }

  private keyedSites() {
    const elements = this.mountedElements();

    return this.mountedSites().flatMap((site, index) => {
      const element = elements[index]?.nativeElement;

      return element ? [{ site, element, key: frameKeyOf(element) }] : [];
    });
  }

  private usedOf<T>(mounted: readonly T[], elementOf: (one: T) => HTMLElement) {
    const places = this.usedPlaces();

    return mounted
      .flatMap((one) => {
        const place = places.get(frameKeyOf(elementOf(one)));

        return place === undefined ? [] : [{ one, place }];
      })
      .sort((a, b) => a.place - b.place)
      .map(({ one }) => one);
  }

  private cutFramesToWholePixels() {
    const tops = this.frameTops();
    const frames = new Map(this.content().frames.map((frame) => [frame.id, this.atScreenSize(frame)]));
    for (const { nativeElement } of this.frameScrolls()) {
      const frame = frames.get(nativeElement.dataset['frameScroll'] ?? '');
      if (!frame) continue;
      const top = (tops[frame.id] ?? frame.y) + (frame.edgeless ? 0 : FRAME_BORDER_TOP);
      const placed = { offset: this.offsetY, scale: this.scale, pixelRatio: devicePixelRatio };
      const topCut = this.scrolledDown.has(nativeElement) ? frameTopCutOf({ top, ...placed }) : 0;
      const bottomCut = frameEdgeCutOf({ bottom: top + frame.h, ...placed });
      const clipPath = topCut || bottomCut ? `inset(${topCut || -1}px -1px ${bottomCut || -1}px)` : null;
      if ((this.edgeCuts.get(nativeElement) ?? null) === clipPath) continue;
      this.edgeCuts.set(nativeElement, clipPath);
      this.renderer.setStyle(nativeElement, { clipPath });
    }
  }

  private applyScrolls() {
    // Reading a scroll place lays out the page in use at once; the frames behind it get theirs when it closes.
    if (this.screenId()) return false;
    let scrolled = false;
    for (const ref of this.frameScrolls()) {
      const element = ref.nativeElement;
      const frameId = element.dataset['frameScroll'] ?? '';
      const top = this.scrollOffsets[frameId] ?? 0;
      if (element.scrollTop === top) continue;
      const previous = element.scrollTop;
      element.scrollTop = top;
      scrolled ||= element.scrollTop !== previous;
    }

    return scrolled;
  }

  private setInputMode(mode: CanvasInputMode) {
    this.inputMode.set(mode);
    this.inspects$.next();
    this.appRef.tick();
  }

  private screenBox() {
    const screenId = this.screenId();

    return screenId
      ? (this.frameBoxes().find((ref) => ref.nativeElement.dataset['frameBox'] === screenId)?.nativeElement ?? null)
      : null;
  }

  private isOnScreen(event: Event) {
    return event.target instanceof Node && !!this.screenBox()?.contains(event.target);
  }

  private screenOverlays() {
    const used = this.pageSites().find(({ element }) => element.dataset['frameId'] === this.screenId());

    return [...this.overlayManager.openOverlays(), ...(used?.site.overlays.openOverlays() ?? [])];
  }

  private belongsToFrame(event: MouseEvent) {
    const isKeyboardClick = event.type === 'click' && event.detail === 0;

    return this.press && !isKeyboardClick ? this.press === 'frame' : this.isOnScreen(event);
  }

  private trackPress(event: MouseEvent) {
    if (event.type === 'pointerdown') {
      this.pressedBox = this.isOnScreen(event) ? this.screenBox() : null;
      this.press = this.pressedBox ? 'frame' : 'studio';
    }
    if (event.type === 'pointerup' || event.type === 'pointercancel') this.pressedBox = null;
    if ((event.type !== 'pointermove' && event.type !== 'wheel') || event.buttons !== 0) return;
    if (this.pressedBox) this.endLostPress(event);
    // `mouseup` and `click` follow `pointerup`: clearing the press there would hand them to the wrong side.
    this.press = null;
    this.pull.forget();
  }

  /** The release never reached the canvas document, so the page still waits for the end of its drag. */
  private endLostPress({ clientX, clientY }: MouseEvent) {
    const box = this.pressedBox;
    this.pressedBox = null;
    const end = { bubbles: true, clientX, clientY };
    box?.dispatchEvent(new PointerEvent('pointercancel', { ...end, pointerType: 'mouse', isPrimary: true }));
    box?.dispatchEvent(new MouseEvent('mouseup', end));
  }

  private forwardPointer(event: MouseEvent) {
    const wheel = event instanceof WheelEvent ? event : null;
    this.trackPress(event);
    if (event.type === 'pointermove') {
      this.pointer = event.buttons === 0 ? { x: event.clientX, y: event.clientY } : null;
      this.isControlHeld = isInspecting(event);
      this.inspects$.next();
    }
    if (!wheel?.ctrlKey && this.belongsToFrame(event)) return;

    if (event.type !== 'pointerdown') event.preventDefault();
    event.stopImmediatePropagation();
    if (this.isPulled(event)) return;
    this.input?.({
      type: event.type as CanvasPointerInput['type'],
      x: event.clientX,
      y: event.clientY,
      button: event.button,
      buttons: event.buttons,
      pointerId: event instanceof PointerEvent ? event.pointerId : 1,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      deltaX: wheel?.deltaX ?? 0,
      deltaY: wheel?.deltaY ?? 0,
      ...(isInspecting(event) && { inspects: true }),
    });
  }

  private isPulled(event: MouseEvent) {
    if (!(event instanceof PointerEvent)) return false;
    if (event.type === 'pointerdown') this.pull.press(event);
    if (event.type === 'pointerup' || event.type === 'pointercancel') this.pull.forget();
    if (event.type !== 'pointermove' || !this.pull.move(event)) return false;
    this.input?.({
      type: 'pointercancel',
      x: event.clientX,
      y: event.clientY,
      button: event.button,
      buttons: 0,
      pointerId: event.pointerId,
      ctrlKey: false,
      shiftKey: false,
      deltaX: 0,
      deltaY: 0,
    });
    this.appRef.tick();

    return true;
  }

  private draggableAt(point: { x: number; y: number }) {
    const { cursor, busy } = this.inputMode();
    if (cursor !== 'default' || busy || this.isControlHeld || this.screenId()) return null;
    for (const { site } of this.pageSites()) {
      const frame = this.content().frames.find(({ id }) => id === site.frameId());
      if (!frame || frame.variant || frame.inWork || site.isNext()) continue;
      const piece = site.draggableAt(point);
      if (piece) return { frameId: frame.id, piece };
    }

    return null;
  }

  private siteOf(frameId: string) {
    return this.usedSites().find(({ element }) => element.dataset['frameId'] === frameId)?.site ?? null;
  }

  private pageSiteOf(frameId: string) {
    const site = this.siteOf(frameId);

    return isPageSite(site) ? site : null;
  }

  private frameErrors() {
    return this.pageSites().flatMap(({ site, element }) => {
      const text = site.errorText();

      return text
        ? [[element.dataset['frameId'] ?? '', { file: site.file(), text: text.slice(0, MAX_FRAME_ERROR) }] as const]
        : [];
    });
  }

  private sendInputs() {
    const variants = new Set(this.content().frames.flatMap(({ id, variant }) => (variant ? [id] : [])));
    for (const { site } of this.pageSites()) {
      const values = site.shownInputs();
      const shown = site.alone();
      const isSdkUse = typeof shown !== 'string';
      if (site.page()?.drawingOf && !site.page()?.trial) continue;
      const alone = isSdkUse ? site.aloneUse()?.key : (site.page()?.drawingOf ?? shown);
      // The answer of an SDK use goes out before the swap too: without its values the shell would show those of the first frame alone.
      if (site.frameId().startsWith(NEXT_FRAME) && !isSdkUse) continue;
      if (variants.has(site.frameId()) || !values || !alone) continue;
      const inputs: AloneInputs = { alone, device: site.device(), values, entries: site.shownEntries() };
      const place = `${inputs.device}:${alone}`;
      const key = JSON.stringify([values, inputs.entries]);
      if (!this.inputsShown || this.sentInputs.get(place) === key) continue;
      this.sentInputs.set(place, key);
      this.inputsShown(inputs);
    }
  }

  private sendOutlines({ isAloneOnly = false } = {}) {
    const { next, frames: shown } = this.content();
    const prepared = next?.soughtPlaces ? next.frames.map((frame) => [`${NEXT_FRAME}${frame.id}`, frame] as const) : [];
    const frames = new Map([...shown.map((frame) => [frame.id, frame] as const), ...prepared]);
    for (const { site, element } of this.pageSites()) {
      const frameId = element.dataset['frameId'] ?? '';
      const frame = frames.get(frameId);
      const file = site.mountedFile;
      if (this.designFrames.isBehind(element)) continue;
      if (!this.outlined || !file || !frame || frame.variant) continue;
      // The order of a held piece is not final: Studio would move the mark by it, and a cancelled drag takes it back.
      if (frameId === this.pull.heldIn() || this.isMoveUnnamed(frameId, site)) continue;
      const attribute = frame.page?.drawingOf ?? frame.page?.alone;
      if (attribute) {
        if (typeof attribute !== 'string') continue;
        const alone = aloneOutlineOf(site.pageElement(), { file, device: frame.device ?? 'desktop', attribute });
        if (alone) this.sendOutline(frameId, { outline: alone, mark: this.takeMovedMark(frameId, site) });
        continue;
      }
      if (isAloneOnly) continue;
      if (site.sectionDom.read()?.error !== null) continue;
      const decorativeImages: Record<string, string[]> = { '': decorativeImagesIn(site.pageElement()) };
      const sought = frameId.startsWith(NEXT_FRAME) ? next?.soughtPlaces : this.content().soughtPlaces;
      const elements = site.sectionDom.sectionElementsOf();
      const sections = new Map(elements.map((section) => [freeSectionIdOf(section) ?? '', section]));
      for (const [id, section] of sections) {
        const images = decorativeImagesIn(section);
        if (images.length) decorativeImages[id] = images;
      }
      const isCondition = !!frame.page?.component?.condition;
      const outline: FrameOutline = {
        file,
        device: frame.device ?? 'desktop',
        ...(isCondition && { drawing: frame.selectId }),
        ...(isCondition
          ? {
              sections: Object.fromEntries(
                [...sections].map(([id, section]) => [
                  id,
                  outlineOf(section, section.getAttribute('data-name')?.trim()),
                ]),
              ),
            }
          : openedOutlineOf(site.pageElement(), {
              sections,
              ...this.conditionsOf({ file, frame, isNext: frameId.startsWith(NEXT_FRAME) }),
            })),
        decorativeImages,
        ...(sought?.file === file && { found: foundPlaceOf(sought, { root: site.pageElement(), sections }) }),
      };
      this.sendOutline(frameId, { outline, mark: this.takeMovedMark(frameId, site) });
    }
  }

  /** Whether the marked piece lies at a place the shell cannot name yet: with this outline alone it would mark the sibling at the old place. */
  private isMoveUnnamed(frameId: string, site: DesignComponentSiteComponent) {
    const followed = this.followed();
    if (followed?.frameId !== frameId || followed.movedText !== null) return false;
    const piece = site.followedElement();

    return !!piece && (!followed.place || piece === followed.piece);
  }

  /** Where the moved piece stands in the page drawn anew, once: the shell looks it up in the outline that goes out with it. */
  private takeMovedMark(frameId: string, site: DesignComponentSiteComponent): PieceMark | null {
    const followed = this.followed();
    if (followed?.frameId !== frameId || !followed.place || followed.movedText !== null) return null;
    const piece = site.followedElement();
    if (!piece || piece === followed.piece) return null;
    this.followed.set({ ...followed, piece, movedText: piece.getAttribute(SOURCE_TEXT_ATTRIBUTE) ?? '' });
    if (site.alone()) {
      const path = alonePathOf(site.pageElement(), piece);

      return path && { frameId, section: '', components: [], path };
    }
    // eslint-disable-next-line ethlete/no-dom-query -- the pieces are the agent's own markup; no Angular query sees them
    const section = piece.closest('[data-section]');

    return {
      frameId,
      section: (section && freeSectionIdOf(section)) ?? '',
      components: section
        ? componentPlacesIn(section).flatMap(({ element: one, ...place }) => (one.contains(piece) ? [place] : []))
        : openedComponentsAround(site.pageElement(), piece),
      ...(site.markedElement() && { inspected: pageElementKeysOf(site.pageElement(), piece) }),
    };
  }

  private openedAt(frameId: string, at: Omit<Parameters<typeof openedPlacesAt>[1], 'memory'>) {
    const shown = this.pageSites().find(({ element }) => element.dataset['frameId'] === frameId);
    const component = shown?.site.page()?.component;
    const memory = shown && this.openedMemories.get(JSON.stringify([shown.site.file(), shown.site.device()]));

    return component && !shown.site.alone() && memory
      ? openedPlacesAt(shown.site.pageElement(), { ...at, memory })
      : null;
  }

  /** The conditions of the page in `file` on the device of `frame`, in page order. */
  private conditionsOf({ file, frame, isNext }: { file: string; frame: CanvasFrame; isNext: boolean }) {
    const { frames, next } = this.content();
    const key = JSON.stringify([file, frame.device]);
    const memory: PageMemory = this.openedMemories.get(key) ?? {
      conditions: new Map(),
      known: new Set(),
      sectionOf: new Map(),
    };
    this.openedMemories.set(key, memory);
    const conditions = ((isNext && next?.frames) || frames).flatMap(({ id, device, page, selectId }) => {
      const condition = page?.component?.condition;
      if (!condition || device !== frame.device || page.component?.file !== file) return [];
      const shown = this.pageSites().find(
        ({ site, element }) => element.dataset['frameId'] === `${isNext ? NEXT_FRAME : ''}${id}` && site.isFinished(),
      );

      return [{ drawing: selectId, press: condition.press ?? [], element: shown?.site.pageElement() ?? null }];
    });
    const shown = new Set(conditions.map(({ drawing }) => drawing));
    const kept = [...memory.conditions.keys()]
      .filter((drawing) => !shown.has(drawing))
      .map((drawing) => ({ drawing, press: [], element: null }));

    return { memory, conditions: [...conditions, ...kept] };
  }

  private sendOutline(frameId: string, { outline, mark }: { outline: FrameOutline; mark: PieceMark | null }) {
    const key = JSON.stringify(outline);
    if (!mark && this.sentOutlines.get(frameId) === key) return;
    this.sentOutlines.set(frameId, key);
    this.outlined?.(outline, mark ?? undefined);
  }

  /**
   * Studio changes to the view a measure names, so a measure sent before the paint would put Studio ahead of the frames.
   * It is taken before the paint: after it, states forced meanwhile restyle the whole canvas and would hold the names.
   */
  private answerAfterPaint() {
    const run = ++this.paintRun;
    requestAnimationFrame(() => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        port1.close();
        if (run !== this.paintRun) return;
        this.paintRun = 0;
        const measure = this.unsentMeasure;
        this.unsentMeasure = null;
        // Before the measure: with it Studio changes to the view, and a right click on it asks the outline.
        this.sendOutlines({ isAloneOnly: true });
        if (measure) this.measured?.(measure);
      };
      port2.postMessage(null);
    });
  }

  private sendMeasure(options?: { includeHeights?: boolean; includeReach?: boolean }) {
    // A kept page that comes back is finished before it is drawn under its new id: Studio would take it over without its places.
    if (this.takeOver.isOn()) return;
    // The found place goes out first: Studio takes the next view over as soon as a measure names it finished.
    if (this.content().next?.soughtPlaces) this.sendOutlines();
    if (this.paintRun) this.unsentMeasure = this.measureOf({ includeHeights: true });
    else this.measured?.(this.measureOf(options));
  }

  private measureOf(options: { includeHeights?: boolean; includeReach?: boolean } = {}): CanvasMeasure {
    const content = this.content();
    const includeHeights = options.includeHeights || !!content.next;
    const { shown, next } = splitMeasureOf(this.wholeMeasureOf({ ...options, includeHeights }), !!content.next);

    return {
      ...shown,
      key: content.key ?? '',
      finished: this.finishedIn('late'),
      ...(content.next && {
        next: {
          key: content.next.key,
          measure: {
            ...next,
            finished: this.finishedIn('next'),
            ...(this.isNextNoted() && { noteScale: this.zoom.next() }),
          },
        },
      }),
    };
  }

  private finishedIn(part: 'late' | 'next') {
    return this.finishedFrames()[part].filter((key) => this.renderedFinished[part].includes(key));
  }

  private isNextNoted() {
    return this.pageSites().some(({ site }) => site.isNext() && site.showsNote());
  }

  private wholeMeasureOf({ includeHeights = false, includeReach = false } = {}): CanvasMeasure {
    const errors = this.frameErrors();
    const drawn = this.drawnUses();

    return {
      ...(drawn.length && { drawn: Object.fromEntries(drawn) }),
      ...(errors.length && { errors: Object.fromEntries(errors) }),
      heights: includeHeights
        ? Object.fromEntries([
            ...this.measuredSites().map(({ element }) => [
              element.dataset['frameId'] ?? '',
              Math.max(element.offsetHeight, element.scrollHeight),
            ]),
            ...this.aloneWidths(),
            ...this.shownHeights(),
          ])
        : null,
      sectionTops: this.sectionTops(),
      ...(this.content().next?.sections && { sectionBoxes: this.sectionBoxes(this.content().next?.sections ?? []) }),
      reach: includeHeights || includeReach ? this.sectionReach() : null,
      pinned: Object.fromEntries(
        this.pageSites().map(({ site, element }) => [
          element.dataset['frameId'] ?? '',
          site.sectionDom.pinnedSectionsOf(),
        ]),
      ),
      sections: Object.fromEntries(
        this.pageSites().flatMap(({ site, element }) => freeSectionsEntryOf(element.dataset['frameId'] ?? '', site)),
      ),
    };
  }

  private drawnUses() {
    return this.pageSites().flatMap(({ site }) => {
      const drawn = site.aloneDrawn();

      return drawn ? [[site.frameId(), drawn] as const] : [];
    });
  }

  private aloneWidths() {
    return this.pageSites().flatMap(({ site }) => {
      const width = site.aloneWidth();
      const use = site.tableUseSize();

      return width === null
        ? []
        : [
            [aloneWidthKeyOf(site.frameId()), width] as const,
            [alonePageWidthKeyOf(site.frameId()), site.alonePageWidth()] as const,
            ...(use
              ? [
                  [tableUseWidthKeyOf(site.frameId()), use.width] as const,
                  [tableUseHeightKeyOf(site.frameId()), use.height] as const,
                ]
              : []),
          ];
    });
  }

  /** Also of a page without a condition, else it turns one screen high for a moment once it gets one. Not while a page is drawn again: what lies over it is gone for that moment. */
  private shownHeights() {
    return this.pageSites().flatMap(({ site, element }) => {
      const box = frameBoxOf(element);
      if (!box || !site.page() || !site.isFinished() || site.isRedrawing()) return [];
      const id = site.frameId();
      if (!hasBackdrop(box)) return [[shownHeightKeyOf(id), Math.max(element.offsetHeight, element.scrollHeight)]];

      return [
        [shownHeightKeyOf(id), this.designVhOf(site.device()) * 100],
        [openedScrollKeyOf(id), site.openedScroll()],
      ];
    });
  }

  private sectionReach() {
    const hasNext = !!this.content().next;

    return Object.fromEntries(
      this.pageSites().flatMap(({ site, element }) => {
        if (!site.isFinished() || (hasNext && !site.isNext())) return [];
        const scroller = this.frameScrolls().find((ref) => ref.nativeElement.contains(element))?.nativeElement;
        const reach = scroller ? sectionReachIn(scroller, site.sectionDom.sectionEntriesOf()) : null;

        return reach ? [[element.dataset['frameId'] ?? '', reach]] : [];
      }),
    );
  }

  private sectionTops() {
    return Object.fromEntries(
      this.pageSites().map(({ site, element }) => {
        const { top } = element.getBoundingClientRect();
        const border = parseFloat(frameStyleOf(element).borderTopWidth) || 0;

        return [
          element.dataset['frameId'] ?? '',
          Object.fromEntries(
            Object.entries(site.sectionDom.sectionTopsOf()).map(([id, value]) => [
              id,
              sectionTopInFrameOf({ section: value, site: top, scale: this.scale, border }),
            ]),
          ),
        ];
      }),
    );
  }

  private sectionBoxes(asked: readonly string[]) {
    const nextSites = this.pageSites().filter(({ site }) => site.isNext());

    return Object.fromEntries(
      nextSites.map(({ site, element }) => {
        const { left, top } = element.getBoundingClientRect();
        const { borderLeftWidth, borderTopWidth } = frameStyleOf(element);
        const acrossOf = (x: number) => (x - left) / this.scale + (parseFloat(borderLeftWidth) || 0);
        const downOf = (y: number) => (y - top) / this.scale + (parseFloat(borderTopWidth) || 0);

        return [
          element.dataset['frameId'] ?? '',
          Object.fromEntries(
            site.sectionDom.sectionEntriesOf().flatMap(([id, section]) => {
              if (!asked.includes(id)) return [];
              const box = site.sectionDom.seenSectionBoxOf(section);

              return [
                [
                  id,
                  {
                    left: acrossOf(box.left),
                    right: acrossOf(box.right),
                    top: downOf(box.top),
                    bottom: downOf(box.bottom),
                  },
                ],
              ];
            }),
          ),
        ];
      }),
    );
  }
}
