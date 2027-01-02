import { SoughtPlaces } from './used-places';
import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';
import {
  BADGE_IMPORTS,
  BUTTON_IMPORTS,
  FORM_FIELD_IMPORTS,
  ICON_IMPORTS,
  INPUT_IMPORTS,
  IconDefinition,
  KBD_PLATFORM,
  MINUS_ICON,
  PLUS_ICON,
  provideIcons,
  TEXTAREA_IMPORTS,
  TextareaComponent,
} from '@ethlete/components';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DomSanitizer } from '@angular/platform-browser';
import {
  debounceTime,
  delay,
  filter,
  fromEvent,
  map,
  merge,
  of,
  Subject,
  switchMap,
  take,
  takeUntil,
  takeWhile,
  tap,
  EMPTY,
  startWith,
} from 'rxjs';
import { AutoSurfaceDirective, signalElementDimensions } from '@ethlete/core';
import { FreeSectionMeta } from '../canvas/free-page-frame';
import { visitStepOfKeys } from '../canvas/screen-links';
import {
  CanvasHold,
  drawsRoundOn,
  handMoveOnLanding,
  handMoveOnMove,
  handMoveOnWork,
  isClosedByLanding,
  middleHoldOf,
  NO_HAND_MOVE,
  PlacedRow,
  placedRowOn,
  showsOneOf,
  StepView,
  stepViewsOn,
} from './canvas-hold';
import { isMenuKey, LeftView } from './component-jump';
import {
  CanvasContent,
  ComponentPlace,
  MarkedComponent,
  MarkedElement,
  PieceMark,
  SectionRect,
} from './canvas-messages';
import { checkedComponentOf, checkedFramesOf } from './checked-drawings';
import { FrameOutline } from './page-outline';
import { AloneInputs, finishedKeyOf, NEXT_FRAME, PieceDrop, PRESS_SLOP } from './canvas-messages';
import { PieceMove, orderPlacesText } from './piece-move';
import { framePickOf, renderedSectionsByFileOf } from './explorer-tree';
import {
  isInspecting,
  CanvasInput,
  CanvasView,
  CanvasPoint,
  CanvasPointInfo,
  canvasPointOf,
  CanvasRect,
  CanvasRemote,
  canvasRemotes$,
  NO_POINT_INFO,
  steppedSectionRects$,
  studioRectOf,
  CanvasMeasure,
} from './canvas-bridge';
import { canEndHang, designFilesIn, hungFramesOf, hungKeyOf } from './canvas-silence';
import { injectStudioBridge } from './studio-bridge';
import { shownPageIdOf } from './current-page';
import { MissingPage, PageAsk, PageOffer, pageOfferOf } from './missing-page';
import {
  AskedPage,
  RoundElsewhere,
  StudioPointer,
  openPageRoundOf,
  pageRoundOfferOf,
  isMessageOver,
  studioPointerOf,
} from './open-variants';
import { Chat, GuideStep, PageEntry, ProductDataSet, StatesAsked, ViewZoom } from './studio-state';
import { canvasScopeOf, zoomKeyOf } from './view-key';
import {
  CHIP_H,
  commentBoxPlacementOf,
  PIN_H,
  CanvasFrame,
  CanvasLayout,
  CanvasPin,
  CanvasSelection,
  frameAt,
  FrameDevice,
  FramePin,
  pinLabelOf,
  pinPlaceOf,
  labelScaleOf,
  pinsOnCanvasOf,
  scrollMaxOf,
  SdkUsePlace,
  scrollsOfScope,
  ScrollStore,
  scrollStoreWith,
  editDraftAtOf,
  viewShowsFrame,
  zoomAnchorOf,
  anchorXOf,
  anchorYOf,
  zoomByHandOf,
  FIT_PADDING,
  zoomToFitHeight,
  zoomToFitWidth,
  draftAtOf,
  draftHeldBy,
  labelledYOf,
  lateStatesOf,
  layoutGeometryKey,
  revealShiftOf,
  rowPanOf,
  LABEL_MIN_ZOOM,
  newRoundPanOf,
  layoutAwaitsWidth,
  layoutChangeNeedsFit,
  viewNeedsFit,
  resizeNeedsFit,
  workMarksOf,
  workSectionsOf,
  WorkPlace,
  DroppedRound,
} from './canvas-layout';
import { WORK_MARKS } from './work-marks';
import { SdkDrawn } from './sdk-screen';
import {
  deviceBoxesOf,
  PageHeights,
  pageMeasureWith,
  RevealPlan,
  RevealRequest,
  RoundReveal,
  SectionReveal,
  placeBoxesOf,
  placeScrollsOf,
  standScrollsOf,
  framesMostInView,
  revealPlanOf,
  shownInFramesOf,
  sectionBoxesOf,
  sectionsAskedBy,
  sectionScrollsOf,
  jumpBoxOf,
  roundBoxOf,
  unmeasuredPage,
} from './canvas-reveal';
import {
  prototypeFrameOf,
  prototypeSourceAt,
  prototypeSourceOf,
  screenDeviceOf,
  SCREEN_SHORTCUTS,
  screenPlaceOf,
  screenSideOf,
  ScreenSize,
} from './prototype-screen';
import { CanvasScrollbarComponent } from './canvas-scrollbar.component';

export type ViewTarget = { productId: string; step: GuideStep; pageId?: string | null };

export type CommentEvent = {
  frame: CanvasFrame;
  x: number;
  y: number;
  section: string | null;
  sdkPart?: string;
  componentId?: string;
  sdk?: SdkUsePlace;
  pageId?: string;
  sectionId?: string;
  sectionY?: number;
  newSection?: true;
  width: number;
  text: string;
};

type CommentBoxState = {
  key: number;
  editId: string | null;
  editFrameId?: string | null;
  place: {
    frame: CanvasFrame;
    x: number;
    y: number;
    section: string | null;
    sdkPart?: string;
    componentId?: string;
    sdk?: SdkUsePlace;
    pageId?: string;
    sectionId?: string;
    sectionY?: number;
    newSection?: true;
    width: number;
  } | null;
  at: { x: number; y: number };
  number: number;
  label: string;
};

const CURSOR_ICON: IconDefinition = {
  name: 'studio-cursor',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M5 3.5a.5.5 0 0 1 .83-.38l13 10.5a.5.5 0 0 1-.28.88l-5.6.5 3.1 5.7a.5.5 0 0 1-.2.68l-1.7.93a.5.5 0 0 1-.68-.2l-3.1-5.7-3.9 4.1A.5.5 0 0 1 6 20.5z" /></svg>`,
};

const COMMENT_ICON: IconDefinition = {
  name: 'studio-comment',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M12 3a9 9 0 1 1-4.4 16.9L3 21l1.2-4.4A9 9 0 0 1 12 3z" /></svg>`,
};

const FIT_ICON: IconDefinition = {
  name: 'studio-fit',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>`,
};

const FIT_TOOLS_GAP = 10;
const VIEW_SAVE_DELAY = 400;
const COMMENT_BOX_W = 320;
const SCROLLBAR_GAP = 4;
const SCREEN_PADDING = 24;
type Visit = { id: number; pageId: string | null; fragment: string | null; top?: number };
type Visits = { at: number; list: readonly Visit[] };
export type OpenedPrototype = { source: CanvasFrame; screen: ScreenSize; visits: Visits };

const NO_LATE: ReadonlySet<string> = new Set();
const DEFAULT_SCREEN: ScreenSize = { w: 1280, h: 800 };
const FRAME_BORDERS = 2;
/** The height under a frame for the mark of weak colours that has no room beside the name. */
const WEAK_MARK_ROOM = 24;

const hungFrameOf = (frame: CanvasFrame): CanvasFrame => ({
  ...frame,
  page: null,
  drawing: 'blockiert',
  drawingStep: [
    [frame.label, 'lädt endlos und wird deshalb nicht gezeigt.'].join(' '),
    'Beim nächsten Öffnen versucht Studio es noch einmal.',
  ].join('\n'),
});

type ClientPoint = Pick<MouseEvent, 'clientX' | 'clientY'>;

type PressedOn = { frameId: string | null; at: { x: number; y: number } | null; inspects?: boolean };

type SectionPlan = Extract<RevealPlan, { kind: 'section' }>;
type PlacePlan = Extract<RevealPlan, { kind: 'place' }>;
type ShownPlan = Exclude<RevealPlan, { kind: 'none' }>;
type CanvasPlace = Pick<CanvasView, 'scale' | 'tx' | 'ty'>;

type RevealMove = Pick<SectionReveal, 'onlyIfHidden' | 'nearest' | 'readable'>;

/** How long after a step its sections may still change their height, in ms. */
const STEPPED_DRAWN_WITHIN = 5_000;

const PLACE_MOVE: RevealMove = { onlyIfHidden: true, nearest: true };

const sectionMoveOf = (request: RevealRequest, { round }: SectionPlan): RevealMove => {
  const asked = 'section' in request ? request : null;

  return round.length ? { onlyIfHidden: true, nearest: !asked?.roundOnly } : (asked ?? {});
};

const headedFramesOf = (request: RevealRequest, plan: ShownPlan) => {
  if (plan.kind === 'round') return plan.frames;

  return 'section' in request && request.roundOnly ? [] : plan.round;
};

/** Where a view that is still unseen shows what `request` asks for; its section follows once it is drawn where `plan` is not settled. */
type NextReveal = {
  request: RevealRequest;
  plan: ShownPlan;
  at: CanvasPlace;
  scrolls: Readonly<Record<string, number>>;
};

/** The inputs that name and place what stands on the canvas. */
type LiveView = {
  layoutAt: ReturnType<CanvasComponent['layoutAt']>;
  step: ReturnType<CanvasComponent['step']>;
  fitKey: ReturnType<CanvasComponent['fitKey']>;
  isWhole: boolean;
  focusRow: ReturnType<CanvasComponent['focusRow']>;
  newRound: ReturnType<CanvasComponent['newRound']>;
  reveal: ReturnType<CanvasComponent['reveal']>;
  viewTarget: ReturnType<CanvasComponent['viewTarget']>;
  savedView: ReturnType<CanvasComponent['savedView']>;
  selection: ReturnType<CanvasComponent['selection']>;
  pins: ReturnType<CanvasComponent['pins']>;
  markedComponent: ReturnType<CanvasComponent['markedComponent']>;
  markedElement: ReturnType<CanvasComponent['markedElement']>;
  soughtPlaces: ReturnType<CanvasComponent['soughtPlaces']>;
  changeMode: ReturnType<CanvasComponent['changeMode']>;
  adoptRefusal: ReturnType<CanvasComponent['adoptRefusal']>;
  designImageUrls: ReturnType<CanvasComponent['designImageUrls']>;
  dataSets: ReturnType<CanvasComponent['dataSets']>;
  sdkBase: ReturnType<CanvasComponent['sdkBase']>;
};
type WaitingClick = {
  frameId: string;
  at: PressedOn['at'];
  inspects?: boolean;
  scope: string;
  tool: 'move' | 'comment';
  asksMenu?: boolean;
};
/** What stands under a point the person asked for a menu at: its component places, or its element in a component alone. */
export type MenuAsk = { x: number; y: number } & (
  | { marked: true }
  | {
      marked?: false;
      components: readonly ComponentPlace[];
      drawing: { file: string; device: 'desktop' | 'phone' } | null;
      path: readonly number[] | null;
    }
);

type ClickMade = { frame: CanvasFrame; bridge: CanvasRemote | null; fitKey: string; tool: 'move' | 'comment' };

@Component({
  selector: 'et-canvas',
  template: `
    <div
      #viewport
      [class.cursor-grabbing]="dragging()"
      [class.cursor-crosshair]="tool() === 'comment'"
      (pointerdown)="startPan($event)"
      (pointermove)="pointerOnShell = $event.isTrusted"
      (wheel)="zoomWheel($event)"
      (scroll)="resetScroll()"
      (contextmenu)="askMenuByPointer($event)"
      class="absolute inset-0 touch-none overflow-hidden bg-et-surface-next-background select-none"
    >
      @for (load of [canvasLoad()]; track load) {
        <iframe
          #canvasFrame
          [class.pointer-events-none]="resizing()"
          [src]="canvasUrl"
          class="absolute inset-0 size-full border-0"
          title="Canvas"
          tabindex="-1"
        ></iframe>
      }
      @if (!alone() && screenPlace(); as place) {
        @for (edge of SCREEN_EDGES; track edge.name) {
          <div
            [style.left.px]="place.left + (edge.x ? screen().w * place.scale + 4 : 0)"
            [style.top.px]="place.top + (edge.y ? screen().h * place.scale + 4 : 0)"
            [style.width.px]="edge.x ? 12 : screen().w * place.scale"
            [style.height.px]="edge.y ? 12 : screen().h * place.scale"
            [style.cursor]="edge.cursor"
            [attr.data-screen-edge]="edge.name"
            (pointerdown)="startResize($event)"
            (pointermove)="resizeScreen($event, edge)"
            (pointerup)="endResize()"
            (pointercancel)="resizing.set(null)"
            class="absolute"
          ></div>
        }
      }
      <div
        [class.invisible]="prototype()"
        [style.transform]="chromeTransform()"
        (pointerdown)="$event.stopPropagation()"
        class="pointer-events-none absolute top-0 left-0 w-full origin-top-left"
        data-canvas-chrome
      >
        <ng-content />
      </div>
      <div [class.hidden]="prototype()" class="pointer-events-none absolute inset-0">
        @for (row of rowsOnScreen(); track row.id) {
          <div
            #canvasLabel
            [style.top.px]="row.top"
            [style.left.px]="row.left"
            [style.transform]="labelTransform()"
            [attr.data-row]="row.id"
            class="pointer-events-auto absolute flex h-8 origin-top-left items-center"
          >
            @if (row.toggle; as toggle) {
              <button
                [attr.aria-expanded]="toggle.open"
                (click)="toggleRound(toggle.round)"
                et-button
                type="button"
                size="sm"
                variant="transparent"
                color="surface"
              >
                <span class="w-3 text-et-surface-text-muted">{{ toggle.open ? '▾' : '▸' }}</span>
                <span class="text-lg">{{ row.label }}</span>
              </button>
            } @else if (row.label) {
              <span class="rounded-sm bg-et-surface-next-background px-2 text-xl font-semibold whitespace-nowrap">{{
                row.label
              }}</span>
            }
            @if (row.droppable; as round) {
              <button
                [disabled]="isPreparing() || (busy() && shown().step !== 'startseite')"
                (click)="dropRound.emit({ round, kind: row.kind, targetId: row.targetId })"
                et-button
                type="button"
                size="xs"
                variant="transparent"
                color="surface"
              >
                Verwerfen
              </button>
            }
          </div>
        }
        @for (chip of chipsOnScreen(); track chip.frame.id) {
          <div
            [style.left.px]="chip.left"
            [style.top.px]="chip.top"
            [style.width.px]="chip.width"
            [style.height.px]="chip.height"
            [style.transform]="labelTransform()"
            [class.flex]="chip.frame.weak"
            class="absolute origin-top-left flex-wrap content-between gap-x-1.5"
          >
            <div
              #canvasLabel
              [attr.data-chip]="chip.frame.id"
              class="flex h-7 max-w-full flex-wrap items-center gap-x-1.5 overflow-hidden"
            >
              @if (chip.frame.label) {
                <span
                  [title]="chip.frame.label"
                  [class.bg-et-tone-brand-fill]="isFrameSelected(chip.frame)"
                  [class.text-et-tone-brand-on-fill]="isFrameSelected(chip.frame)"
                  [class.text-et-surface-text-muted]="!isFrameSelected(chip.frame)"
                  [class.bg-et-surface-next-background]="!isFrameSelected(chip.frame)"
                  [class.cursor-pointer]="!chip.frame.inWork"
                  [attr.aria-disabled]="chip.frame.inWork || null"
                  [attr.tabindex]="chip.frame.inWork ? -1 : 0"
                  (click)="clickLabel(chip.frame, $event)"
                  (keydown.enter)="chooseByKey(chip.frame)"
                  class="pointer-events-auto max-w-full min-w-0 shrink-0 truncate rounded-sm px-1.5 text-base leading-7"
                  role="button"
                >
                  {{ chip.frame.label }}
                </span>
              }
              @if (chip.frame.inWork) {
                <span class="shrink-0 text-base leading-7 whitespace-nowrap text-et-surface-text-muted" data-in-work>{{
                  inWorkLabelOf(chip.frame)
                }}</span>
              }
              @if (chip.isChanging) {
                <span class="shrink-0 text-base leading-7 whitespace-nowrap text-et-surface-text-muted" data-changing>{{
                  WORK_MARKS.changed
                }}</span>
              }
              @if (chip.frame.recommended) {
                <span
                  class="shrink-0 rounded-sm bg-et-tone-brand-fill px-1.5 text-base leading-7 font-semibold whitespace-nowrap text-et-tone-brand-on-fill"
                  >Empfehlung</span
                >
              }
            </div>
            @if (chip.frame.weak; as weak) {
              <et-badge
                [title]="weak"
                [attr.data-weak]="chip.frame.id"
                class="pointer-events-auto shrink-0 self-center"
                color="warning"
                >Schwer lesbar</et-badge
              >
            }
          </div>
        }
      </div>
      @for (bar of prototype() ? [] : scrollbarsOnScreen(); track bar.frame.id) {
        <et-canvas-scrollbar
          [style.left.px]="bar.left"
          [style.top.px]="bar.top"
          [style.height.px]="bar.height"
          [frameHeight]="bar.frame.h"
          [contentHeight]="bar.contentHeight"
          [offset]="bar.offset"
          [attr.data-scrollbar]="bar.frame.id"
          (offsetChange)="scrollFrame(bar.frame.id, $event)"
        />
      }
      @for (group of markGroups(); track group.key) {
        <div [class.invisible]="prototype()" class="contents">
          @for (change of group.changing; track change.frameId) {
            @for (box of change.boxes; track $index) {
              <div
                [style.left.px]="box.left"
                [style.top.px]="box.top"
                [style.width.px]="box.width"
                [style.height.px]="box.height"
                class="pointer-events-none absolute outline-1 outline-et-surface-text-muted outline-dashed"
                data-changing-box
              ></div>
            }
          }
          @for (pin of group.pins; track pin.id) {
            <button
              [style.left.px]="pin.left"
              [style.top.px]="pin.top"
              [attr.data-pin]="pin.id"
              [attr.data-draft]="pin.draft || null"
              [title]="pin.text"
              [class.border-2]="pin.draft"
              [class.border-et-tone-brand-fill]="pin.draft"
              [class.bg-et-surface-background]="pin.draft"
              [class.text-et-tone-brand-text]="pin.draft"
              [class.bg-et-tone-brand-fill]="!pin.draft"
              [class.text-et-tone-brand-on-fill]="!pin.draft"
              [class.cursor-pointer]="pin.draft"
              (pointerdown)="$event.stopPropagation()"
              (click)="editDraft(pin)"
              class="absolute flex size-7 -translate-y-full items-center justify-center rounded-full rounded-bl-none text-xs font-semibold"
              type="button"
            >
              {{ pin.number }}
            </button>
          }
          @for (pending of group.drafts; track pending.key) {
            @if (!pending.editing) {
              <span
                [style.left.px]="pending.left"
                [style.top.px]="pending.top"
                class="pointer-events-none absolute flex size-7 -translate-y-full items-center justify-center rounded-full rounded-bl-none border-2 border-et-tone-brand-fill bg-et-surface-background text-xs font-semibold text-et-tone-brand-text"
                data-draft-marker
              >
                {{ pending.number }}
              </span>
            }
            <div
              #commentBox
              [style.left.px]="pending.box.left"
              [style.top.px]="pending.box.top"
              (pointerdown)="$event.stopPropagation()"
              (wheel)="$event.stopPropagation()"
              class="absolute flex w-80 flex-col gap-2 rounded-lg border border-et-surface-border bg-et-surface-background p-3"
              etAutoSurface
            >
              <span class="truncate text-xs text-et-surface-text-muted">{{ pending.label }}</span>
              <et-form-field size="sm">
                <et-textarea
                  [(value)]="commentText"
                  [rows]="3"
                  [maxRows]="8"
                  (keydown.enter)="submitCommentOnEnter($event)"
                  (keydown.escape)="cancelComment()"
                  resize="none"
                  aria-label="Kommentar"
                />
              </et-form-field>
              <div class="flex gap-2">
                <button [disabled]="!commentText().trim()" (click)="submitComment()" et-button type="button" size="sm">
                  {{ pending.editing ? 'Speichern' : 'Hinzufügen' }}
                </button>
                <button
                  (click)="cancelComment()"
                  et-button
                  type="button"
                  size="sm"
                  variant="transparent"
                  color="surface"
                >
                  Abbrechen
                </button>
                @if (pending.editing) {
                  <button
                    (click)="deleteDraft()"
                    class="ml-auto"
                    et-button
                    type="button"
                    size="sm"
                    variant="transparent"
                    color="danger"
                  >
                    Löschen
                  </button>
                }
              </div>
            </div>
          }
        </div>
      }
    </div>
    @if (!alone() && screenPlace(); as place) {
      <div
        #screenTools
        class="absolute inset-x-4 bottom-4 mx-auto flex w-fit flex-wrap items-center justify-center gap-2 rounded-lg border border-et-surface-border bg-et-surface-background p-1"
        etAutoSurface
        data-screen-tools
      >
        @for (shortcut of SCREEN_SHORTCUTS; track shortcut.name) {
          <button
            [pressed]="screen().w === shortcut.w && screen().h === shortcut.h"
            (click)="takeShortcut(shortcut)"
            et-button
            type="button"
            size="sm"
            variant="transparent"
            color="surface"
          >
            {{ shortcut.name }}
          </button>
        }
        @for (side of SCREEN_SIDES; track side.key) {
          <et-form-field class="w-24" size="sm">
            <et-input
              [value]="'' + screen()[side.key]"
              [attr.data-screen-side]="side.key"
              [aria-label]="side.name"
              (change)="typeSide(side.key, $event)"
              (keydown.enter)="focusPage()"
              (keydown.escape)="focusPage()"
              inputmode="numeric"
            />
          </et-form-field>
        }
        <span class="w-14 text-center text-sm" data-screen-percent>{{ screenPercent() }}%</span>
      </div>
    }
    @if (shownOffer(); as offer) {
      <div
        #pageOfferBox
        [style.bottom.px]="screenToolsHeight() + 28"
        [attr.aria-label]="offer.name"
        (keydown.escape)="$event.stopPropagation(); closeOffer()"
        class="absolute inset-x-4 mx-auto flex w-fit max-w-80 flex-col gap-2 rounded-lg border border-et-surface-border bg-et-surface-background p-3"
        etAutoSurface
        role="dialog"
        tabindex="-1"
        data-page-offer
      >
        <span class="text-sm wrap-anywhere">{{ offer.text }}</span>
        <div class="flex gap-2">
          @if (offer.round) {
            <button (click)="showVariants(offer)" et-button type="button" size="sm">Varianten ansehen</button>
          } @else {
            <button (click)="acceptOffer(offer)" et-button type="button" size="sm">Ja, bauen</button>
          }
          <button (click)="closeOffer()" et-button type="button" size="sm" variant="transparent" color="surface">
            {{ offer.round ? 'Schließen' : 'Nein' }}
          </button>
        </div>
      </div>
    }
    @if (shownPointer(); as pointer) {
      <div
        [style.bottom.px]="screenToolsHeight() + 28"
        (keydown.escape)="$event.stopPropagation(); closePointer()"
        class="absolute inset-x-4 mx-auto flex w-fit max-w-80 flex-col gap-2 rounded-lg border border-et-surface-border bg-et-surface-background p-3"
        etAutoSurface
        role="status"
        data-studio-pointer
      >
        <span [title]="pointer.name" class="truncate text-xs text-et-surface-text-muted">{{ pointer.name }}</span>
        <span class="text-sm">{{
          pointer.round ? 'Die Varianten dafür stehen in Studio.' : 'Der Auftrag steht im Chat in Studio.'
        }}</span>
        <div class="flex gap-2">
          <button (click)="followPointer(pointer)" et-button type="button" size="sm">
            {{ pointer.round ? 'Zu den Varianten' : 'Zum Chat' }}
          </button>
          <button (click)="closePointer()" et-button type="button" size="sm" variant="transparent" color="surface">
            Schließen
          </button>
        </div>
      </div>
    }
    <div
      #bottomTools
      [class.invisible]="prototype()"
      class="pointer-events-none absolute inset-x-0 bottom-0 @container flex flex-col-reverse items-center gap-3.5 px-4 pb-4"
    >
      <div class="flex w-full flex-col-reverse items-center gap-x-4 gap-y-3.5 @3xl:grid @3xl:grid-cols-[1fr_auto_1fr]">
        <div
          (pointerdown)="$event.stopPropagation()"
          class="pointer-events-auto col-start-2 flex max-w-full flex-wrap @5xl:flex-nowrap items-center justify-center gap-1 rounded-lg border border-et-surface-border bg-et-surface-background p-1"
          etAutoSurface
        >
          <button
            [pressed]="tool() === 'move'"
            (click)="tool.set('move')"
            et-button
            type="button"
            size="sm"
            variant="transparent"
            color="surface"
            aria-label="Bewegen (V)"
          >
            <i etIcon="studio-cursor"></i>
          </button>
          <button
            [pressed]="tool() === 'comment'"
            (click)="tool.set('comment')"
            et-button
            type="button"
            size="sm"
            variant="transparent"
            color="surface"
            aria-label="Kommentar (C)"
          >
            <i etIcon="studio-comment"></i>
          </button>
          @if (shown().selection?.variant; as variant) {
            <span class="mx-1 h-5 w-px bg-et-surface-border"></span>
            <button
              [disabled]="isPreparing() || (busy() && shown().step !== 'startseite') || selectionInWork()"
              (click)="adopt.emit()"
              et-button
              type="button"
              size="xs"
            >
              {{ variant.kind === 'new' ? 'Einfügen' : 'Übernehmen' }}
            </button>
          }
          @if (shown().adoptRefusal; as refusal) {
            <span class="max-w-80 px-2 text-xs text-et-surface-text-muted" role="alert">{{ refusal }}</span>
          }
        </div>
        <div
          (pointerdown)="$event.stopPropagation()"
          class="pointer-events-auto col-start-3 flex justify-self-end items-center gap-1 rounded-lg border border-et-surface-border bg-et-surface-background p-1"
          etAutoSurface
        >
          <button
            (click)="zoomBy(1 / 1.25)"
            et-button
            type="button"
            size="sm"
            variant="transparent"
            color="surface"
            aria-label="Verkleinern"
          >
            <i etIcon="et-minus"></i>
          </button>
          <span class="w-11 text-center text-sm">{{ percent() }}%</span>
          <button
            (click)="zoomBy(1.25)"
            et-button
            type="button"
            size="sm"
            variant="transparent"
            color="surface"
            aria-label="Vergrößern"
          >
            <i etIcon="et-plus"></i>
          </button>
          <button
            (click)="fit()"
            et-button
            type="button"
            size="sm"
            variant="transparent"
            color="surface"
            aria-label="Einpassen"
          >
            <i etIcon="studio-fit"></i>
          </button>
        </div>
      </div>
      @if (orderPlaces(); as places) {
        <p
          class="m-0 max-w-xl rounded-lg border border-et-surface-border bg-et-surface-background px-3 py-2 text-sm wrap-anywhere"
          etAutoSurface
          role="status"
          data-order-places
        >
          {{ places }}
        </p>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    CanvasScrollbarComponent,
    BADGE_IMPORTS,
    BUTTON_IMPORTS,
    FORM_FIELD_IMPORTS,
    ICON_IMPORTS,
    INPUT_IMPORTS,
    TEXTAREA_IMPORTS,
    AutoSurfaceDirective,
  ],
  providers: [provideIcons(MINUS_ICON, PLUS_ICON, CURSOR_ICON, COMMENT_ICON, FIT_ICON)],
  host: { class: 'relative block min-h-0 min-w-0 flex-1' },
})
export class CanvasComponent {
  private document = inject(DOCUMENT);
  private platform = inject(KBD_PLATFORM);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);
  private studio = injectStudioBridge();
  public layoutAt = input.required<(zoom: number) => CanvasLayout>();
  public step = input.required<string>();
  public fitKey = input.required<string>();
  public hasTriedInputs = input(false);
  public focusRow = input<string | null>(null);
  public newRound = input<{
    count: number;
    key: string;
    isStep: boolean;
    row: string | null;
    device: FrameDevice;
  } | null>(null);
  public reveal = input<RevealRequest | null>(null);
  public viewTarget = input<ViewTarget | null>(null);
  public savedView = input<ViewZoom | null>(null);
  public tool = model<'move' | 'comment'>('move');
  public selection = input<CanvasSelection | null>(null);
  public pins = input<readonly FramePin[]>([]);
  public expanded = model<ReadonlySet<number>>(new Set());
  public designImageUrls = input<Readonly<Record<string, string>>>({});
  public dataSets = input<readonly ProductDataSet[]>([]);
  public sdkBase = input(false);
  public pages = input<readonly PageEntry[]>([]);
  public markedComponent = input<MarkedComponent | null>(null);
  public markedElement = input<MarkedElement | null>(null);
  public soughtPlaces = input<SoughtPlaces | null>(null);
  public busy = input(false);
  /** The chat the window of the prototype follows for what the person asked for there. */
  public chat = input<Chat | null>(null);
  public adoptRefusal = input<string | null>(null);
  public begun = input(0);
  public changing = input<readonly WorkPlace[]>([]);
  public changeMode = input(false);
  /** Names what stands on the canvas. A new one is drawn unseen first and takes the place of the shown one once all its frames are finished. */
  public viewKey = input('');
  /** The steps to begin with when the prototype fills a window of its own; it is then all this canvas shows. */
  public alone = input<Visits | null>(null);
  /** The view to show is not there yet: the shown one stays, and nothing is prepared until it arrives. */
  public isAwaited = input(false);
  /** The frames of the view are only measured: they are prepared like the next view and never shown. */
  public isMeasuring = input(false);
  /** Null when the person asked where there is nothing to open. */
  public menuAsk = output<MenuAsk | null>();
  public viewChange = output<{ target: ViewTarget; zoom: ViewZoom }>();
  public choose = output<CanvasSelection | null>();
  /** The select id of the frame whose name was clicked, of a page or one of its states. */
  public pickName = output<string>();
  public frameDevice = output<FrameDevice>();
  public pieceMove = output<PieceMove>();
  public pieceMark = output<PieceMark>();
  public stateStep = output<'undo' | 'redo'>();
  public commentAdd = output<CommentEvent>();
  public commentEdit = output<{ id: string; text: string }>();
  public commentDelete = output<string>();
  public adopt = output();
  public dropRound = output<DroppedRound>();
  /** What the frames of an SDK component found of its uses, by frame id. */
  public drawnUses = output<Record<string, SdkDrawn>>();
  /** The changed files of the design. */
  public designChange = output<string[]>();
  /** A click in a component standing alone, with the path of the listed element there. */
  public pickElement = output<{
    device: 'desktop' | 'phone';
    file: string | null;
    path: readonly number[] | null;
  }>();
  public pickSection = output<{
    section: string;
    stays: readonly string[];
    components: readonly ComponentPlace[];
    frame: CanvasSelection;
    /** Where the page draws the inspected element and what it stands in, the innermost first. */
    inspected?: readonly string[];
    /** Names what is open over the page there. */
    open?: string;
  }>();
  /** A link of the prototype means a page whose variants wait for a pick. */
  public variantsAsk = output<Pick<RoundElsewhere, 'pageId' | 'round'>>();
  /** The person wants the page a link of the prototype means. */
  public pageAsk = output<PageAsk>();
  /** The person wants to see Studio, asked in the window of the prototype. */
  public studioAsk = output<void>();
  public heights = output<PageHeights>();
  public renderedSections = output<Record<string, FreeSectionMeta[]>>();
  public outlineChange = output<FrameOutline>();
  public inputsShown = output<AloneInputs>();
  private canvasFrame = viewChild<ElementRef<HTMLIFrameElement>>('canvasFrame');
  private commentField = viewChild(TextareaComponent);
  private viewport = viewChild.required<ElementRef<HTMLElement>>('viewport');
  private commentBox = viewChild<ElementRef<HTMLElement>>('commentBox');
  private canvasLabels = viewChildren<ElementRef<HTMLElement>>('canvasLabel');
  private bottomTools = viewChild<ElementRef<HTMLElement>>('bottomTools');
  private screenTools = viewChild<ElementRef<HTMLElement>>('screenTools');
  private pageOfferBox = viewChild<ElementRef<HTMLElement>>('pageOfferBox');
  private shownKey = signal<string | null>(null);
  public isPreparing = computed(
    () => (this.shownKey() !== null || this.isMeasuring()) && this.shownKey() !== this.viewKey(),
  );
  private nextMeasure = signal<{ key: string; measure: CanvasMeasure } | null>(null);
  private nextFrames = computed(() =>
    this.isPreparing() && !this.isAwaited() ? this.contentFramesOf(this.layoutAt()(1).frames) : null,
  );
  private nextSections = computed(
    () => {
      const reveal = this.reveal();

      return reveal ? sectionsAskedBy(reveal, this.layoutAt()(1)) : [];
    },
    { equal: (a, b) => a.join() === b.join() },
  );
  private sentKey: string | null = null;
  private sentNextScale: number | null = null;
  /** What the swap brought into view, until the shell has taken it over. */
  private swapped: { reveal: NextReveal | null; isWhole: boolean } | null = null;
  private wholeAskedOn = computed(() => ({
    fitKey: this.fitKey(),
    reveal: this.reveal(),
    rounds: this.newRound(),
  }));
  /** Whether the view being prepared shall stand whole once it lands; another choice or a step of undo ends it. */
  private isWholeAsked = linkedSignal<ReturnType<CanvasComponent['wholeAskedOn']>, boolean>({
    source: this.wholeAskedOn,
    computation: ({ fitKey, reveal, rounds }, previous) =>
      !!previous?.value &&
      fitKey === previous.source.fitKey &&
      reveal === previous.source.reveal &&
      !(rounds?.isStep && rounds.key !== previous.source.rounds?.key),
  });
  private live = computed(() => ({
    layoutAt: this.layoutAt(),
    step: this.step(),
    fitKey: this.fitKey(),
    isWhole: this.isWholeAsked(),
    focusRow: this.focusRow(),
    newRound: this.newRound(),
    reveal: this.reveal(),
    viewTarget: this.viewTarget(),
    savedView: this.savedView(),
    selection: this.selection(),
    pins: this.pins(),
    markedComponent: this.markedComponent(),
    markedElement: this.markedElement(),
    soughtPlaces: this.soughtPlaces(),
    changeMode: this.changeMode(),
    adoptRefusal: this.adoptRefusal(),
    designImageUrls: this.designImageUrls(),
    dataSets: this.dataSets(),
    sdkBase: this.sdkBase(),
  }));

  protected shown = linkedSignal<{ live: LiveView; isHeld: boolean }, LiveView>({
    source: () => ({ live: this.live(), isHeld: this.isPreparing() }),
    computation: ({ live, isHeld }, previous) => {
      if (!isHeld) return live;

      return previous?.value ?? { ...live, layoutAt: (zoom) => ({ ...live.layoutAt(zoom), frames: [] }) };
    },
  });
  /** The view the canvas was told to show; Studio follows once the canvas answers that it does. */
  private swapping = signal<{
    key: string;
    live: LiveView;
    view: CanvasView;
    reveal: NextReveal | null;
    late: ReadonlySet<string>;
  } | null>(null);
  /** The states of the shown page that are still being drawn: neither their frames nor their names are there yet. */
  private late = signal(NO_LATE);
  private finishedLate = signal<readonly string[]>([]);
  /** Ends before the swap: a spinner that leaves in the swap would delay the frame of the new names. */
  public isDrawingNext = computed(() => this.isPreparing() && !this.swapping());
  private checked = signal<NonNullable<CanvasContent['checked']> | null>(null);
  private sentContent: readonly unknown[] = [];
  /** The inputs as the shown view has them. */
  private held = {
    layoutAt: computed(() => {
      const { layoutAt } = this.shown();
      const late = this.late();
      if (!late.size) return layoutAt;

      return (zoom: number) => {
        const layout = layoutAt(zoom);

        return { ...layout, frames: layout.frames.filter(({ id }) => !late.has(id)) };
      };
    }),
    step: computed(() => this.shown().step),
    fitKey: computed(() => this.shown().fitKey),
    focusRow: computed(() => this.shown().focusRow),
    newRound: computed(() => this.shown().newRound),
    reveal: computed(() => this.shown().reveal),
    viewTarget: computed(() => this.shown().viewTarget),
    savedView: computed(() => this.shown().savedView),
    selection: computed(() => this.shown().selection),
    pins: computed(() => this.shown().pins),
    markedComponent: computed(() => this.shown().markedComponent),
    markedElement: computed(() => this.shown().markedElement),
    soughtPlaces: computed(() => this.shown().soughtPlaces),
    changeMode: computed(() => this.shown().changeMode),
    adoptRefusal: computed(() => this.shown().adoptRefusal),
    designImageUrls: computed(() => this.shown().designImageUrls),
    dataSets: computed(() => this.shown().dataSets),
    sdkBase: computed(() => this.shown().sdkBase),
  };
  private readonly canvasSource = this.studio.canvasUrl;
  protected readonly canvasUrl = inject(DomSanitizer).bypassSecurityTrustResourceUrl(this.canvasSource);
  private bridge = signal<CanvasRemote | null>(null);
  protected canvasLoad = signal(0);
  /** The design files each hung frame runs, by its `hungKeyOf`. */
  private hungFrames = signal<ReadonlyMap<string, readonly string[]>>(new Map());
  private scrollStore = signal<ScrollStore>({});
  private scrollScope = computed(() => canvasScopeOf(this.held.viewTarget(), this.held.step()));
  private lastMeasure = signal(unmeasuredPage(''), { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  private lastErrors = signal<{ scope: string; errors: NonNullable<CanvasMeasure['errors']> }>({
    scope: '',
    errors: {},
  });
  private measure = computed(() => {
    const scope = this.scrollScope();
    const measure = this.lastMeasure();

    return measure.scope === scope ? measure : unmeasuredPage(scope);
  });
  private shownErrors = computed(() => {
    const { scope, errors } = this.lastErrors();

    return scope === this.scrollScope() ? errors : {};
  });
  public viewErrors = computed(() => {
    if (!this.isPreparing()) return this.shownErrors();
    const next = this.nextMeasure();

    return (next?.key === this.viewKey() && next.measure.errors) || {};
  });
  private awaitsWidth = computed(() => layoutAwaitsWidth(this.held.layoutAt()(1), this.measure().heights));
  private sectionTops = computed(() => this.measure().sectionTops);
  private scrolls = computed(() => scrollsOfScope(this.scrollStore(), this.scrollScope()));
  private viewportSize = signalElementDimensions(this.viewport);
  private commentBoxSize = signalElementDimensions(this.commentBox);
  private screenToolsSize = signalElementDimensions(this.screenTools);
  protected screenToolsHeight = computed(() => this.screenToolsSize().offset?.height ?? 0);
  private bottomToolsSize = signalElementDimensions(this.bottomTools);
  private bottomToolsHeight = computed(() => this.bottomToolsSize().client?.height ?? 0);
  protected commentText = signal('');
  private draft = signal<CommentBoxState | null>(null);
  /** Whether the open page is used at real size in place of the canvas, whose zoom, place and mark stay. */
  public prototype = signal(false);
  /** Whether the prototype was asked for while the view is prepared: it opens once that view stands. */
  public prototypeAsked = signal(false);
  public scale = signal(1);
  public tx = signal(0);
  public ty = signal(0);
  protected dragging = signal(false);
  private press$ = new Subject<void>();
  private pressed = false;
  private pressedOn: PressedOn | null = null;
  /** The events built for a press in the canvas document, which carry no key of their own. */
  private inspectingEvents = new WeakSet<Event>();
  private viewMoved = false;
  /** Whether a round landed in the open view, whose zoom then stays until the person changes it. */
  private isZoomKept = false;
  /** False once the pointer went into the canvas frame, whose moves arrive untrusted: Chromium keeps `:hover` on the label it left. */
  protected pointerOnShell = false;
  private fitRun = 0;
  private fittedKey = signal('');
  private wantedReveal = linkedSignal<RevealRequest | null>(this.reveal);
  private settledReveal: RevealRequest | null = null;
  /** The settled request whose measured place may still arrive; null once the person moved the view. */
  private placeAwaited: RevealRequest | null = null;
  /** The request of a step whose sections may still get their new height, and whether the view went to one of them. */
  private steppedAwaited: { request: RevealRequest; until: number; movedFrom: CanvasPlace | null } | null = null;
  /** The request whose round heading is in view already. */
  private headedReveal: RevealRequest | null = null;
  private openedByStep: { key: string; row: string } | null = null;
  private fitGeometry = '';
  private isFittedToTrial = false;
  private shownLayoutAt: ((zoom: number) => CanvasLayout) | null = null;
  private drawnKey: string | null = null;
  private lastHold: CanvasHold | null = null;
  private placedRow: PlacedRow | null = null;
  private restoredKey: string | null = null;
  private leftView: LeftView | null = null;
  /** The section marked in a view the person came back to: it stands where they left it. */
  private leftMark: string | null = null;
  private pageKey = '';
  private pendingView: { target: ViewTarget; zoom: ViewZoom } | null = null;
  private viewUpdates$ = new Subject<void>();
  private clickDropped$ = new Subject<void>();
  /** The last click made while the view was prepared anew: its frame answers it once that view stands. */
  private waitingClick = signal<WaitingClick | null>(null);
  public layout = computed(() => this.held.layoutAt()(this.scale()));
  protected readonly SCREEN_SHORTCUTS = SCREEN_SHORTCUTS;
  protected readonly SCREEN_SIDES = [
    { key: 'w', name: 'Breite' },
    { key: 'h', name: 'Höhe' },
  ] as const;
  protected readonly SCREEN_EDGES = [
    { name: 'right', x: true, y: false, cursor: 'ew-resize' },
    { name: 'bottom', x: false, y: true, cursor: 'ns-resize' },
    { name: 'corner', x: true, y: true, cursor: 'nwse-resize' },
  ] as const;
  protected screen = signal(DEFAULT_SCREEN);
  private screenDevice = computed(() => screenDeviceOf(this.screen().w));
  private prototypeSource = computed(() => {
    const layout = this.held.layoutAt()(1);
    const source = prototypeSourceOf(layout, this.held.selection()?.id ?? null);

    return source && prototypeSourceAt(layout, { source, device: this.screenDevice() });
  });
  private openedSource = computed(() => (this.prototype() ? this.prototypeSource() : null));
  /** The place of the screen when its drag began: a scale that changed under the pointer would run away from it. */
  protected resizing = signal<{ scale: number; centerX: number; centerY: number; dx: number; dy: number } | null>(null);
  private prototypeRun = signal(0);
  /** The steps through the prototype; a step without a page shows what it was opened with. */
  private visits = signal<Visits>({ at: 0, list: [] });
  private visit = computed(() => this.visits().list[this.visits().at] ?? null);
  private visitCount = 0;
  /** Where the page of each step is scrolled to. */
  private visitTops = new Map<number, number>();
  private heldWidth: number | null = null;
  private openedFrame = linkedSignal<CanvasFrame | null, CanvasFrame | null>({
    source: this.openedSource,
    computation: (source, previous) => {
      if (!this.prototype()) return null;
      // The size goes to the canvas with the view: read tracked, each step of a drag would send every frame anew.
      const size = untracked(this.screen);
      this.screenDevice();
      const id = `prototyp:${this.prototypeRun()}`;

      if (!source) return previous?.value ?? null;
      const frame = prototypeFrameOf(source, { id, ...size });

      return this.alone() ? { ...frame, edgeless: true } : frame;
    },
  });
  private linkedPageIds = computed(() => this.pages().flatMap(({ id, page }) => (page?.component ? [id] : [])), {
    equal: (a, b) => a.join() === b.join(),
  });
  private prototypeFrame = computed<CanvasFrame | null>(() => {
    const frame = this.openedFrame();
    const visit = this.visit();
    if (!frame || !visit) return frame;
    const page = visit.pageId === null ? null : this.pages().find(({ id }) => id === visit.pageId)?.page;

    return { ...frame, page: page ?? frame.page, visit: { id: visit.id, fragment: visit.fragment, top: visit.top } };
  });
  // Not inline as the source below: Angular reruns the computation for an equal key too, so each new read of the product would end the offer.
  private offerPlace = computed(
    () => `${this.prototype()}:${this.visit()?.id}:${this.openedFrame()?.page?.component?.file}`,
  );
  /** The page a link meant and the product lacks; any step through the prototype ends the offer. */
  private pageOffer = linkedSignal<string, (MissingPage & { on: string }) | null>({
    source: this.offerPlace,
    computation: () => null,
  });
  protected shownOffer = computed(() => {
    const offer = this.pageOffer();
    if (!offer) return null;
    const waiting = this.alone() ? null : pageRoundOfferOf(this.pages(), offer.id);
    if (waiting) return waiting;
    const wanted = pageOfferOf(offer, { pages: this.pages(), on: offer.on });

    return wanted && { ...wanted, round: null, text: `„${wanted.name}“ führt noch nirgendwohin. Jetzt bauen?` };
  });
  private askedAt = computed(() => ({ place: this.offerPlace(), chat: this.chat() }));
  /** What goes on in Studio, told only in the window of the prototype. */
  private pageInStudio = linkedSignal<{ place: string; chat: Chat | null }, AskedPage | null>({
    source: this.askedAt,
    computation: ({ place, chat }, previous) => {
      if (!previous?.value || previous.source.place !== place) return null;
      const { value: asked } = previous;
      const isOver = asked.isOver || (!!chat && asked.messageId !== null && isMessageOver(chat, asked.messageId));

      return isOver === !!asked.isOver ? asked : { ...asked, isOver };
    },
  });
  protected shownPointer = computed(() => {
    const asked = this.pageInStudio();
    const chat = this.chat();

    return asked && chat && studioPointerOf(asked, chat);
  });
  /** The page the prototype shows after its links were followed. */
  public linkedPageLabel = computed(() => {
    const pageId = this.prototype() ? (this.visit()?.pageId ?? null) : null;

    return pageId === null ? null : (this.pages().find(({ id }) => id === pageId)?.name ?? null);
  });
  protected screenPlace = computed(() => {
    const view = this.viewportSize().client;
    if (!this.prototype() || !view) return null;
    if (this.alone()) return { scale: 1, left: 0, top: 0 };
    const screen = this.screen();
    const room = {
      left: SCREEN_PADDING,
      top: SCREEN_PADDING,
      w: view.width - SCREEN_PADDING * 2,
      h: view.height - SCREEN_PADDING * 2 - Math.max(FIT_PADDING, this.screenToolsHeight() + FIT_TOOLS_GAP),
    };
    const scale = this.resizing()?.scale;
    if (!scale) return screenPlaceOf(screen, room);

    return {
      scale,
      left: room.left + (room.w - screen.w * scale) / 2,
      top: room.top + (room.h - screen.h * scale) / 2,
    };
  });
  private canvasView = computed(() => {
    const { frames } = this.layout();
    const place = this.prototypeFrame() && this.screenPlace();

    return {
      tx: place ? place.left : this.tx(),
      ty: place ? place.top : this.ty(),
      scale: place ? place.scale : this.scale(),
      ...(place && { screen: this.screen() }),
      frameTops: Object.fromEntries(frames.map(({ id, y }) => [id, y])),
      frameLefts: Object.fromEntries(frames.map(({ id, x }) => [id, x])),
      scrolls: Object.fromEntries(frames.map(({ id }) => [id, this.scrolls()[id] ?? 0])),
    };
  });

  protected screenPercent = computed(() => Math.round((this.screenPlace()?.scale ?? 1) * 100));

  protected chromeTransform = computed(() => `translate(${this.tx()}px, ${this.ty()}px) scale(${this.scale()})`);

  protected selectionInWork = computed(() => {
    const id = this.held.selection()?.id;

    return !!id && this.layout().frames.some((frame) => frame.selectId === id && frame.inWork);
  });
  private markedSection = computed(() => this.layout().frames.find((frame) => frame.marked)?.marked ?? null);
  private labelScale = computed(() => labelScaleOf(this.scale()));
  protected labelTransform = computed(() => `scale(${this.labelScale()})`);
  protected percent = computed(() => Math.round(this.scale() * 100));
  protected rowsOnScreen = computed(() =>
    this.layout().rows.map((row) => ({
      ...row,
      left: this.tx(),
      top: this.ty() + row.y * this.scale(),
    })),
  );
  /** The layout without the page frames not measured yet: a pin there has no section to stand on and would jump. */
  private pinLayout = computed(() => {
    const layout = this.layout();
    const { heights } = this.measure();
    const hung = this.hungFrames();

    return {
      ...layout,
      frames: layout.frames.filter(
        (frame) =>
          !frame.page?.component || frame.drawing || hung.has(hungKeyOf(frame)) || heights[frame.id] !== undefined,
      ),
    };
  });
  private isPageMeasured$ = toObservable(
    computed(() => !!this.layout().frames.length && this.pinLayout().frames.length === this.layout().frames.length),
  );
  private pinsOnScreen = computed(() =>
    pinsOnCanvasOf(this.pinLayout(), {
      pins: this.held.pins(),
      sectionTops: this.sectionTops(),
      scrolls: this.scrolls(),
      pinHeight: PIN_H / this.scale(),
    }).map((pin) => ({
      ...pin,
      left: this.tx() + pin.x * this.scale(),
      top: this.ty() + pin.y * this.scale(),
    })),
  );

  protected scrollbarsOnScreen = computed(() =>
    this.layout()
      .frames.filter((frame) => scrollMaxOf(frame) > 0 && !frame.inWork)
      .map((frame) => ({
        frame,
        contentHeight: frame.h + scrollMaxOf(frame),
        offset: this.scrollOf(frame),
        left: this.tx() + (frame.x + frame.w + FRAME_BORDERS) * this.scale() + SCROLLBAR_GAP,
        top: this.ty() + frame.y * this.scale(),
        height: (frame.h + FRAME_BORDERS) * this.scale(),
      })),
  );

  private workSections = computed(
    () => {
      const { frames } = this.layout();

      return workSectionsOf(
        frames.filter((frame) => frame.round === null && !frame.component),
        this.changing(),
      );
    },
    { equal: (a, b) => a.join() === b.join() },
  );

  private workRects = toSignal(
    toObservable(
      computed(() => ({ sections: this.workSections(), bridge: this.bridge(), measure: this.measure() })),
    ).pipe(
      switchMap(({ sections, bridge }) =>
        sections.length && bridge
          ? bridge.workRectsOf$(sections, { retryStale: () => bridge === this.bridge() })
          : of([]),
      ),
    ),
    { initialValue: [] },
  );
  private workMarks = computed(() => {
    const changing = this.changing();
    if (!changing.length) return [];

    return workMarksOf(this.layout(), {
      places: changing,
      rects: this.workRects(),
      scrolls: this.scrolls(),
    });
  });

  private namedWork = computed(() => new Set(this.workMarks().map(({ frameId }) => frameId)));
  protected chipsOnScreen = computed(() =>
    this.layout()
      .frames.filter((frame) => frame.label || frame.inWork || this.namedWork().has(frame.id))
      .map((frame) => ({
        frame,
        isChanging: this.namedWork().has(frame.id),
        left: this.tx() + frame.x * this.scale(),
        top: this.ty() + frame.y * this.scale() - CHIP_H * this.labelScale(),
        width: ((frame.labelW ?? frame.w) * this.scale()) / this.labelScale(),
        height: CHIP_H + ((frame.h + FRAME_BORDERS) * this.scale()) / this.labelScale() + WEAK_MARK_ROOM,
      })),
  );

  private changingOnScreen = computed(() =>
    this.workMarks().map(({ frameId, boxes }) => ({
      frameId,
      boxes: boxes.map(({ left, right, top, bottom }) => ({
        left: this.tx() + left * this.scale(),
        top: this.ty() + top * this.scale(),
        width: (right - left) * this.scale(),
        height: (bottom - top) * this.scale(),
      })),
    })),
  );

  private draftOnScreen = computed(() => {
    const draft = this.draft();
    if (!draft) return [];

    const at = this.draftAtNow(draft);
    const left = this.tx() + at.x * this.scale();
    const top = this.ty() + at.y * this.scale();
    const viewport = this.viewportSize().client ?? { width: Infinity, height: Infinity };
    const measured = this.commentBoxSize().client;

    return [
      {
        key: draft.key,
        frameId: draft.place?.frame.id ?? draft.editFrameId ?? '',
        left,
        top,
        box: commentBoxPlacementOf({
          anchor: { left, top },
          box: { width: measured?.width || COMMENT_BOX_W, height: measured?.height ?? 0 },
          viewport: {
            width: viewport.width,
            height: viewport.height - this.bottomToolsHeight(),
          },
        }),
        label: draft.label,
        number: draft.number,
        editing: draft.editId !== null,
      },
    ];
  });

  /** Every mark over a frame belongs in its group: the group hides them together while the frame is interactive. */
  protected markGroups = computed(() => {
    const changing = this.changingOnScreen();
    const pins = this.pinsOnScreen();
    const drafts = this.draftOnScreen();
    const frameIds = [...new Set([...changing, ...pins].map(({ frameId }) => frameId))];

    return [
      ...frameIds.map((frameId) => ({
        key: `frame:${frameId}`,
        frameId,
        changing: changing.filter((change) => change.frameId === frameId),
        pins: pins.filter((pin) => pin.frameId === frameId),
        drafts: [],
      })),
      ...drafts.map((draft) => ({ key: 'draft', frameId: draft.frameId, changing: [], pins: [], drafts: [draft] })),
    ];
  });

  private seenRounds: number | null = null;
  private seenRoundsKey: string | null = null;
  private seenRoundsPlace: string | null = null;
  /** The views to go back through after steps of undo and redo; null once anything else moved the view. */
  private stepViews: readonly StepView[] | null = null;
  private handMove = NO_HAND_MOVE;
  private isPieceHeld = false;
  protected orderPlaces = signal<string | null>(null);
  /** The release can reach the canvas before the Escape that Studio hears first: the drop that then comes is refused. */
  private isPieceDragCancelled = false;

  private start = { x: 0, y: 0 };

  private last = { x: 0, y: 0 };
  protected readonly WORK_MARKS = WORK_MARKS;

  constructor() {
    fromEvent(this.host.nativeElement, 'pointerdown', { capture: true })
      .pipe(
        tap(() => this.dropClick()),
        takeUntilDestroyed(),
      )
      .subscribe();

    fromEvent<KeyboardEvent>(this.document, 'keydown', { capture: true })
      .pipe(
        tap((event) => this.cancelPieceDrag(event)),
        takeUntilDestroyed(),
      )
      .subscribe();

    const heldOn = (type: 'pointermove' | 'pointerup' | 'pointercancel') =>
      fromEvent<PointerEvent>(this.document, type, { capture: true });
    this.press$
      .pipe(
        switchMap(() =>
          merge(
            heldOn('pointermove').pipe(tap((event) => this.pan(event))),
            merge(heldOn('pointerup'), heldOn('pointercancel')).pipe(tap((event) => this.endPan(event))),
          ).pipe(takeWhile(() => this.pressed)),
        ),
        takeUntilDestroyed(),
      )
      .subscribe();

    this.viewUpdates$
      .pipe(
        debounceTime(VIEW_SAVE_DELAY),
        tap(() => this.flushView()),
        takeUntilDestroyed(),
      )
      .subscribe();

    // After the render: the bar of the next view is measured in the page.
    afterRenderEffect(() => {
      const key = this.viewKey();
      const bridge = this.bridge();
      const isPreparing = this.isPreparing();
      if (isPreparing && (this.isAwaited() || this.swapping())) return;
      const late = isPreparing ? this.nextLateOf(key) : NO_LATE;
      if (!late) return;
      untracked(() => {
        const live = this.live();
        if (!isPreparing || !bridge) {
          this.shownKey.set(key);

          return;
        }
        const next = this.nextViewOf(live);
        if (!late.size || this.standsWithout(late, { live, ...next })) this.swapping.set({ key, live, late, ...next });
      });
    });

    effect(() => {
      const late = this.late();
      const finished = new Set(this.finishedLate());
      if (!late.size || this.isPreparing()) return;
      const { frames } = this.shown().layoutAt(this.scale());
      const states = this.contentFramesOf(frames.filter(({ id }) => late.has(id)));
      if (!states.every((frame) => !!frame.drawing || finished.has(finishedKeyOf(frame)))) return;
      const offsets = standScrollsOf(states, { ...this.measure(), scrolls: this.scrolls() });
      untracked(() => {
        // Before the frames appear: scrolled only after that, a state would jump once.
        this.scrollStore.update((store) => scrollStoreWith(store, { scope: this.scrollScope(), offsets }));
        this.late.set(NO_LATE);
      });
    });

    effect(() => {
      this.fitKey();
      if (this.alone()) return;
      untracked(() => {
        this.prototype.set(false);
        this.prototypeAsked.set(false);
      });
    });

    effect(() => {
      const visits = this.alone();
      if (!visits) return;
      untracked(() => {
        this.visitTops.clear();
        this.visits.set({ ...visits, list: visits.list.map((visit) => ({ ...visit, id: ++this.visitCount })) });
        this.prototypeRun.update((run) => run + 1);
        this.prototype.set(true);
      });
    });

    const { defaultView: ownWindow } = this.document;
    // The ResizeObserver of Studio's window reports an element of this one only when Studio's window paints.
    toObservable(this.alone)
      .pipe(
        switchMap((alone) => (alone && ownWindow ? fromEvent(ownWindow, 'resize').pipe(startWith(null)) : EMPTY)),
        tap(() => ownWindow && this.screen.set({ w: ownWindow.innerWidth, h: ownWindow.innerHeight })),
        takeUntilDestroyed(),
      )
      .subscribe();

    // Studio's own keys are heard on its document only.
    toObservable(this.alone)
      .pipe(
        switchMap((alone) => (alone && ownWindow ? fromEvent<KeyboardEvent>(ownWindow, 'keydown') : EMPTY)),
        tap((event) => {
          const step = visitStepOfKeys(event, this.platform);
          if (!step) return;
          event.preventDefault();
          this.stepVisit(step);
        }),
        takeUntilDestroyed(),
      )
      .subscribe();

    effect(() => {
      if (this.alone() && this.bridge()) this.focusPage();
    });

    effect(() => {
      const key = this.held.fitKey();
      untracked(() => {
        const unfolds = this.held.reveal()?.unfolds;
        const left = this.leftView?.key === this.viewKey() ? this.leftView : null;
        this.expanded.set(new Set([...(left?.expanded ?? []), ...(unfolds === undefined ? [] : [unfolds])]));
        this.cancelComment();
        this.flushView();
        this.pageKey = key;
        this.wantedReveal.update((wanted) => (wanted && 'row' in wanted && wanted !== this.reveal() ? null : wanted));
        this.viewMoved = false;
        this.isZoomKept = false;
        this.stepViews = null;
        this.openedByStep = null;
        this.seenRoundsKey = this.held.newRound()?.key ?? null;
        const target = this.held.viewTarget();
        if (!target || this.restoredKey !== zoomKeyOf(target)) this.restoredKey = null;
        const run = ++this.fitRun;
        const { swapped } = this;
        if (swapped) {
          this.swapped = null;
          if (swapped.isWhole) {
            this.restoredKey = target && zoomKeyOf(target);
            this.placeFit('all', null);
          } else if (!this.restoreView()) this.fit('width');
          this.leftView = null;
          if (swapped.reveal) this.takeRevealed(swapped.reveal);
          this.fittedKey.set(key);

          return;
        }
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (run !== this.fitRun) return;
            if (!this.restoreView()) this.fit('width');
            this.leftView = null;
            this.fittedKey.set(key);
          }),
        );
      });
    });

    effect(() => {
      const layoutAt = this.held.layoutAt();
      const awaitsWidth = this.awaitsWidth();
      const geometry = `${layoutGeometryKey(layoutAt(1))}|${awaitsWidth}`;
      untracked(() => {
        // Read before the lines below: they replace the layout the person moved the view on.
        const wasMovedAway = this.isMovedAway();
        this.keepZoomOnLanding();
        if (!this.takeStep(layoutAt)) this.holdInPlace(layoutAt);
        if (geometry === this.fitGeometry) return;
        this.fitGeometry = geometry;
        const element = this.viewport().nativeElement;
        const view = {
          scale: this.scale(),
          tx: this.tx(),
          ty: this.ty(),
          width: element.clientWidth,
          height: element.clientHeight,
        };
        const layout = layoutAt(view.scale);
        const { heights } = this.measure();
        const moved = this.viewMoved || this.isZoomKept;
        const isTrialOver = !moved && this.isFittedToTrial && !this.hasTriedInputs();
        if (!isTrialOver && !layoutChangeNeedsFit(layout, { moved, heights, ...view })) return;
        if (this.stepViews) this.panToPage();
        else if (wasMovedAway) return;
        else if (this.isZoomKept) this.panToPage();
        else this.fit('width');
      });
    });

    effect(() => {
      const layout = this.layout();
      const draft = this.draft();
      if (draft && !this.draftHeld(layout, draft)) {
        untracked(() => this.cancelComment());
      }
    });

    effect(() => {
      this.handMove = handMoveOnWork(this.handMove, { begun: this.begun(), busy: this.busy() });
    });

    effect(() => {
      const next = this.held.newRound();
      if (!next) return;
      untracked(() => {
        const target = this.held.viewTarget();
        const place = target && zoomKeyOf(target);
        if (place !== this.seenRoundsPlace) this.seenRounds = null;
        this.seenRoundsPlace = place;
        this.keepZoomOnLanding();
        this.takeStep(this.held.layoutAt());
        const row = newRoundPanOf({
          previous: this.seenRounds,
          count: next.count,
          rowId: next.row,
          isStep: next.isStep,
          isMovedByHand: this.handMove.isMoved,
        });
        if (this.seenRounds !== null && next.count > this.seenRounds) this.handMove = handMoveOnLanding(this.handMove);
        if (next.key !== this.seenRoundsKey) this.stepViews = null;
        this.seenRounds = next.count;
        this.seenRoundsKey = next.key;
        if (row && !this.heldId()) {
          requestAnimationFrame(() => requestAnimationFrame(() => this.revealRound({ row, device: next.device })));
        }
      });
    });

    effect(() => {
      const marked = this.markedSection();
      const isLeft = marked === this.leftMark;
      this.leftMark = null;
      if (!marked || isLeft) return;
      untracked(() => requestAnimationFrame(() => requestAnimationFrame(() => this.scrollToMarked(marked))));
    });

    effect(() => {
      const zoom = { scale: this.scale(), tx: this.tx(), ty: this.ty() };
      untracked(() => {
        const target = this.held.viewTarget();
        if (!this.viewMoved || !target) return;

        if (this.pendingView && zoomKeyOf(this.pendingView.target) !== zoomKeyOf(target)) {
          this.flushView();
        }
        this.pendingView = { target, zoom };
        this.viewUpdates$.next();
      });
    });

    effect(() => {
      const size = this.viewportSize().client;
      if (!size) return;
      untracked(() => {
        if (this.prototype()) return;
        const isBack = this.heldWidth === size.width;
        this.heldWidth = null;
        if (isBack) return;
        const element = this.viewport().nativeElement;
        const view = {
          scale: this.scale(),
          tx: this.tx(),
          ty: this.ty(),
          width: element.clientWidth,
          height: element.clientHeight,
        };
        if (resizeNeedsFit(this.held.layoutAt()(view.scale), { moved: this.viewMoved, ...view })) this.fit('width');
      });
    });

    this.studio.askedStates$
      .pipe(
        filter(() => !this.alone()),
        tap((event) => this.checkStates(event)),
        takeUntilDestroyed(),
      )
      .subscribe();

    const shell = this.document.defaultView;
    if (shell) {
      canvasRemotes$({
        shell,
        frameOf: () => this.canvasFrame()?.nativeElement.contentWindow ?? null,
        origin: new URL(this.canvasSource, this.document.baseURI).origin,
        listeners: {
          input: (input) => this.canvasInput(input),
          work: () => this.studio.canvasWork$(this.alone() ? 'prototype-window' : 'studio'),
          hung: (hang) => this.reloadHungCanvas(hang),
          statesMarked: () => this.studio.showBrowserStates(),
          statesChecked: ({ key, missing }) => {
            if (this.checked()?.key === key) this.endCheck(missing);
          },
          designChanged: (paths) => {
            this.readmitChangedFrames(paths);
            this.designChange.emit(paths);
          },
          outline: (outline, mark) => {
            this.outlineChange.emit(outline);
            if (mark) this.markPiece(mark);
          },
          inputs: (inputs) => this.inputsShown.emit(inputs),
          measure: (measure, scope) => {
            if (measure.key === this.swapping()?.key) this.finishSwap(measure);
            if (measure.key !== this.shownKey()) return;
            this.finishedLate.set(measure.finished ?? []);
            if (this.isPreparing()) {
              if (measure.next) this.nextMeasured(measure.next);

              return;
            }
            this.lastMeasure.update((current) => pageMeasureWith(current, { scope, measure }));
            this.lastErrors.set({ scope, errors: measure.errors ?? {} });
            const rendered = renderedSectionsByFileOf(untracked(this.layout).frames, measure.sections);
            if (Object.keys(rendered).length) this.renderedSections.emit(rendered);
            if (measure.drawn) this.drawnUses.emit(measure.drawn);
            if (measure.heights) this.heights.emit({ scope, heights: measure.heights });
          },
        },
      })
        .pipe(
          tap((bridge) => {
            this.isPieceHeld = false;
            this.orderPlaces.set(null);
            this.bridge.set(bridge);
          }),
          takeUntilDestroyed(),
        )
        .subscribe();
    }

    effect(() => {
      const cursor = this.dragging() ? 'grabbing' : this.tool() === 'comment' ? 'crosshair' : 'default';
      this.bridge()?.setInputMode({ cursor, busy: this.busy() });
      const frame = this.canvasFrame()?.nativeElement;
      if (!this.prototypeFrame() && frame && frame.ownerDocument.activeElement === frame) frame.blur();
    });

    effect(() => {
      const bridge = this.bridge();
      if (!bridge) return;
      const view = this.canvasView();
      if (this.sentKey === this.shownKey()) bridge.setView(view);
    });

    effect(() => {
      const bridge = this.bridge();
      if (!bridge) return;
      const swap = this.swapping();
      const live = swap?.live ?? this.shown();
      const late = swap?.late ?? this.late();
      const key = swap?.key ?? this.shownKey() ?? '';
      const next = this.viewKey() === key ? null : this.nextFrames();
      const nextSections = next && this.nextSections();
      const nextScale = next && untracked(() => this.nextScaleOf(this.live()));
      this.sentKey = key;
      const { designImageUrls, dataSets, sdkBase } = next ? this.live() : live;
      const isOtherProduct =
        designImageUrls !== live.designImageUrls || dataSets !== live.dataSets || sdkBase !== live.sdkBase;
      const product = isOtherProduct && { designImageUrls, dataSets, sdkBase };
      const soughtPlaces = next && this.live().soughtPlaces;
      const prototype = swap ? null : this.prototypeFrame();
      const pageIds = prototype && this.linkedPageIds();
      const scope = canvasScopeOf(live.viewTarget, live.step);
      const content = {
        selectedId: live.selection?.id ?? null,
        markedComponent: live.markedComponent,
        markedElement: live.markedElement,
        soughtPlaces: live.soughtPlaces,
        designImageUrls: live.designImageUrls,
        dataSets: live.dataSets,
        sdkBase: live.sdkBase,
        keepsFor: live.viewTarget?.productId,
      };
      const parts = [
        bridge,
        key,
        scope,
        live.layoutAt,
        late,
        ...Object.values(content),
        this.hungFrames(),
        next,
        soughtPlaces,
        nextSections,
        nextScale,
        designImageUrls,
        dataSets,
        sdkBase,
        prototype,
        pageIds,
        this.checked(),
      ];
      if (parts.every((part, index) => part === this.sentContent[index])) return;
      this.sentContent = parts;
      this.sentNextScale = nextScale;
      bridge.setContent(
        {
          key,
          view: swap?.view ?? untracked(this.canvasView),
          ...(next && {
            next: {
              key: this.viewKey(),
              frames: next,
              ...(product && { product }),
              ...(soughtPlaces && { soughtPlaces }),
              ...(nextSections?.length && { sections: nextSections }),
              ...(nextScale !== null && { scale: nextScale }),
            },
          }),
          frames: this.contentFramesOf([
            ...(this.alone() ? [] : live.layoutAt(1).frames).map((frame) =>
              late.has(frame.id) ? { ...frame, late: true as const } : frame,
            ),
            ...(prototype ? [prototype] : []),
          ]),
          ...content,
          ...(pageIds && { pageIds }),
          ...(this.checked() && { checked: this.checked() ?? undefined }),
        },
        scope,
      );
    });

    effect(() => {
      const offsets = standScrollsOf(this.layout().frames, { ...this.measure(), scrolls: this.scrolls() });
      if (!Object.keys(offsets).length) return;
      untracked(() =>
        this.scrollStore.update((store) => scrollStoreWith(store, { scope: this.scrollScope(), offsets })),
      );
    });

    effect(() => this.revealWhenShown());

    effect(() => {
      const click = this.waitingClick();
      if (!click || this.isPreparing()) return;
      untracked(() => {
        this.waitingClick.set(null);
        this.answerWaiting(click);
      });
    });

    effect(() => {
      if (!this.prototypeAsked() || this.isPreparing()) return;
      untracked(() => {
        this.prototypeAsked.set(false);
        if (this.prototypeSource()) this.togglePrototype();
      });
    });
  }

  /** The errors the frames of the shown view draw instead of, or over, their design. */
  public frameErrors() {
    const errors = this.shownErrors();
    const found = this.layout().frames.flatMap(({ id }) => errors[id] ?? []);

    return [...new Map(found.map((error) => [`${error.file}\n${error.text}`, error])).values()];
  }

  public fit(mode: 'all' | 'width' = 'all', focusId: string | null = this.held.focusRow()) {
    if (mode === 'all') {
      this.viewMovedByHand();
      this.isWholeAsked.set(this.isPreparing() && this.fitKey() !== this.held.fitKey());
    }
    this.placeFit(mode, focusId);
  }

  /** Pans to the frames of `device` when their top is out of view; the zoom stays. */
  /** Whether `section` is on screen; of a page that is not drawn yet it answers once it is, unless the person chooses something else. */
  public isSectionInView$(section: string) {
    return this.isPageMeasured$.pipe(
      take(1),
      switchMap((isMeasured) => (isMeasured ? this.isOnScreen$(section) : this.isDrawnLater$(section))),
      takeUntil(this.clickDropped$),
      takeUntilDestroyed(this.destroyRef),
    );
  }

  public revealFrames(device: FrameDevice) {
    const layout = this.layout();
    const shown = layout.frames.filter((frame) => !frame.variant);
    const frames = shown.length ? shown : layout.frames;
    if (!frames.length) return;

    this.panToBoxes([roundBoxOf(layout, { frames, view: this.viewOnScreen(), device })], { onlyIfHidden: true });
  }

  public panToPageTop() {
    this.panToRow('page');
  }

  public zoomBy(factor: number, origin?: { x: number; y: number }) {
    const element = this.viewport().nativeElement;
    this.viewMovedByHand();
    this.viewMoved = true;
    const next = zoomByHandOf({ scale: this.scale(), factor });
    const x = origin?.x ?? element.clientWidth / 2;
    const y = origin?.y ?? element.clientHeight / 2;
    const canvasY = (y - this.ty()) / this.scale();
    const anchor = zoomAnchorOf(this.layout(), canvasY);
    const layout = this.held.layoutAt()(next);
    const at = { x: (x - this.tx()) / this.scale(), y: canvasY };
    this.tx.set(x - anchorXOf(layout, { from: this.layout(), at }) * next);
    this.ty.set(y - anchorYOf(layout, { anchor, fallback: canvasY }) * next);
    this.scale.set(next);
  }

  /** Call it when the person chose something else: a click that still waits for its answer then selects nothing. */
  public dropClick() {
    this.waitingClick.set(null);
    this.clickDropped$.next();
  }

  public togglePrototype() {
    if (this.prototypeAsked() || (!this.prototype() && this.isPreparing())) {
      this.prototypeAsked.update((asked) => !asked);

      return;
    }
    if (!this.prototype()) {
      this.heldWidth = this.viewportSize().client?.width ?? null;
      this.prototypeRun.update((run) => run + 1);
      this.visitTops.clear();
      this.visits.set({ at: 0, list: [{ id: ++this.visitCount, pageId: null, fragment: null }] });
    }
    this.resizing.set(null);
    this.prototype.update((shown) => !shown);
    if (this.prototype() && !this.isTyping()) this.focusPage();
  }

  /** Goes back or forward through the pages opened in the prototype. */
  public stepVisit(by: -1 | 1) {
    const visit = this.visit();
    this.visits.update(({ at, list }) => ({ list, at: Math.max(0, Math.min(list.length - 1, at + by)) }));
    if (this.visit() !== visit) this.forgetPrototypeHangs();
  }

  /** What the prototype shows now, to go on with in a window of its own. */
  public openedPrototype(): OpenedPrototype | null {
    const source = this.openedSource();

    const { at, list } = this.visits();
    const left = list.map((visit) => ({ ...visit, top: this.visitTops.get(visit.id) ?? visit.top }));

    return source && { source, screen: this.screen(), visits: { at, list: left } };
  }

  public closePrototype() {
    if (!(this.prototype() || this.prototypeAsked()) || this.alone()) return false;
    this.togglePrototype();

    return true;
  }

  /** Keys go to the page in use, so an Escape closes what is open in it before it closes the prototype. */
  public focusPage() {
    this.canvasFrame()?.nativeElement.focus({ preventScroll: true });
  }

  protected showVariants({ pageId, round }: Pick<RoundElsewhere, 'pageId' | 'round'>) {
    this.closePrototype();
    this.variantsAsk.emit({ pageId, round });
  }

  protected acceptOffer({ id, name, section, on }: PageOffer) {
    const offer = { id, name, section, on };
    this.closeOffer();
    const messageId = crypto.randomUUID();
    // Before the pointer: a message the chat does not have yet counts as over.
    this.pageAsk.emit({ ...offer, messageId });
    this.pointToStudio(offer, messageId);
  }

  protected followPointer({ pageId, round }: StudioPointer) {
    if (round) this.variantsAsk.emit({ pageId, round });
    else this.studioAsk.emit();
  }

  protected closePointer() {
    this.pageInStudio.set(null);
    this.focusPage();
  }

  protected closeOffer() {
    this.pageOffer.set(null);
    this.focusPage();
  }

  protected takeShortcut({ w, h }: ScreenSize) {
    this.screen.set({ w, h });
    this.focusPage();
  }

  protected endResize() {
    this.resizing.set(null);
    this.focusPage();
  }

  protected startResize(event: PointerEvent) {
    const place = this.screenPlace();
    event.stopPropagation();
    if (!place || !(event.currentTarget instanceof HTMLElement)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { w, h } = this.screen();
    const halfW = (w * place.scale) / 2;
    const halfH = (h * place.scale) / 2;
    const centerX = place.left + halfW;
    const centerY = place.top + halfH;
    this.resizing.set({
      scale: place.scale,
      centerX,
      centerY,
      dx: event.clientX - centerX - halfW,
      dy: event.clientY - centerY - halfH,
    });
  }

  protected resizeScreen({ clientX, clientY, buttons }: PointerEvent, { x, y }: { x: boolean; y: boolean }) {
    const from = this.resizing();
    if (!from) return;
    if (!buttons) {
      this.endResize();

      return;
    }
    const { w, h } = this.screen();
    this.screen.set({
      w: (x && screenSideOf((2 * (clientX - from.dx - from.centerX)) / from.scale)) || w,
      h: (y && screenSideOf((2 * (clientY - from.dy - from.centerY)) / from.scale)) || h,
    });
  }

  protected typeSide(side: keyof ScreenSize, event: Event) {
    if (!(event.target instanceof HTMLInputElement)) return;
    const value = screenSideOf(Number.parseFloat(event.target.value));
    if (value) this.screen.update((screen) => ({ ...screen, [side]: value }));
    event.target.value = `${this.screen()[side]}`;
  }

  protected inWorkLabelOf(frame: CanvasFrame) {
    return frame.drawing?.split('\n')[0] ?? WORK_MARKS.changed;
  }

  protected isFrameSelected(frame: CanvasFrame) {
    return this.held.selection()?.id === frame.selectId;
  }

  protected resetScroll() {
    const element = this.viewport().nativeElement;
    element.scrollLeft = 0;
    element.scrollTop = 0;
  }

  protected toggleRound(round: number) {
    this.expanded.update((current) => {
      const next = new Set(current);
      if (!next.delete(round)) next.add(round);

      return next;
    });
  }

  protected submitCommentOnEnter(event: Event) {
    if ((event as KeyboardEvent).shiftKey) return;

    event.preventDefault();
    this.submitComment();
  }

  protected submitComment() {
    const draft = this.draft();
    const text = this.commentText().trim();
    if (!draft || !text) return;
    if (!this.draftHeld(this.layout(), draft)) {
      this.cancelComment();

      return;
    }

    if (draft.editId) this.commentEdit.emit({ id: draft.editId, text });
    else if (draft.place) {
      this.commentAdd.emit({ ...draft.place, text });
    }
    this.cancelComment();
  }

  protected editDraft(pin: CanvasPin) {
    if (!pin.draft) return;

    this.commentText.set(pin.text);
    this.draft.set({
      key: (this.draft()?.key ?? 0) + 1,
      editId: pin.id,
      editFrameId: frameAt(this.layout(), { x: pin.x, y: pin.y })?.frame.id ?? null,
      place: null,
      at: { x: pin.x, y: pin.y },
      number: pin.number,
      label: `Entwurf ${pin.number}`,
    });
    requestAnimationFrame(() => this.commentField()?.focus());
  }

  protected deleteDraft() {
    const id = this.draft()?.editId;
    if (id) this.commentDelete.emit(id);
    this.cancelComment();
  }

  protected cancelComment() {
    this.draft.set(null);
    this.commentText.set('');
  }

  /** A click of the pointer has its answer from `endPan` already; one without a pointer has a `detail` of 0. */
  protected clickLabel(frame: CanvasFrame, event: MouseEvent) {
    if (!event.detail) this.chooseByKey(frame);
  }

  protected chooseByKey(frame: CanvasFrame) {
    this.dropClick();
    this.chooseFrame(frame);
  }

  protected zoomWheel(event: WheelEvent) {
    event.preventDefault();
    this.pointerOnShell = event.isTrusted;
    const rect = this.viewport().nativeElement.getBoundingClientRect();
    if (this.prototype()) return;
    if (event.deltaX) {
      this.viewMovedByHand();
      this.tx.update((value) => value - event.deltaX);
      this.viewMoved = true;
    }
    if (event.deltaY) {
      this.zoomBy(Math.exp(-event.deltaY * 0.002), { x: event.clientX - rect.left, y: event.clientY - rect.top });
    }
  }

  protected startPan(event: PointerEvent) {
    this.pointerOnShell = event.isTrusted;
    if (event.button > 1 || this.prototype()) return;

    this.pressed = true;
    this.pressedOn = this.pressedOnOf(event);
    this.start = { x: event.clientX, y: event.clientY };
    this.last = this.start;
    this.press$.next();
  }

  protected scrollFrame(frameId: string, top: number) {
    this.placeAwaited = null;
    this.scrollStore.update((store) =>
      scrollStoreWith(store, { scope: this.scrollScope(), offsets: { [frameId]: top } }),
    );
  }

  /** Whether the view named `key` stands on the canvas, not one that is still prepared. */
  public shows(key: string) {
    return this.shownKey() === key;
  }

  public viewNow(): LeftView | null {
    const key = this.shownKey();

    return key === null
      ? null
      : {
          key,
          scale: this.scale(),
          tx: this.tx(),
          ty: this.ty(),
          scrolls: { ...this.scrolls() },
          expanded: this.expanded(),
        };
  }

  /** Shows `view` again as soon as it stands on the canvas. */
  public returnTo(view: LeftView) {
    this.expanded.set(view.expanded);
    this.scrollStore.update((store) =>
      scrollStoreWith(store, { scope: this.scrollScope(), offsets: { ...view.scrolls } }),
    );
    if (!this.shows(view.key)) {
      this.leftView = view;

      return;
    }
    this.viewMoved = true;
    this.scale.set(view.scale);
    this.tx.set(view.tx);
    this.ty.set(view.ty);
  }

  public askMenuForMarked() {
    const bridge = this.bridge();
    if (!bridge || this.prototype() || this.isPreparing()) return;
    bridge
      .markedRects$()
      .pipe(
        filter(() => this.bridge() === bridge),
        tap(([rect]) => {
          const { left, top } = this.canvasOffset();
          this.menuAsk.emit(rect ? { x: left + rect.left, y: top + rect.top, marked: true } : null);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  protected askMenuByPointer(event: MouseEvent) {
    if (this.prototype() || isMenuKey(event) || this.isTyping()) return;
    event.preventDefault();
    this.askMenuAt(event);
  }

  private askMenuAt({ clientX: x, clientY: y }: ClientPoint) {
    const hit = this.canvasHitOf({ clientX: x, clientY: y });
    const bridge = this.bridge();
    const waits = () => !!hit && this.waitsForView(hit.frame, { at: hit, asksMenu: true });
    if (!hit || !bridge || hit.frame.inWork || this.prototype() || waits()) {
      this.menuAsk.emit(null);

      return;
    }
    const { frame } = hit;
    const made = { frame, bridge, fitKey: this.held.fitKey(), tool: this.tool() };
    const file = frame.page?.alone ? frame.page.component?.file : null;
    bridge
      .pointInfoAt$(frame.id, {
        ...this.canvasPointOf({ clientX: x, clientY: y }),
        retryStale: () => !waits() && !!this.hitNow({ clientX: x, clientY: y }, made),
      })
      .pipe(
        filter(() => !waits() && this.isShownAsMade(made)),
        tap(({ components, element }) =>
          this.menuAsk.emit({
            x,
            y,
            components,
            drawing: file ? { file, device: frame.device ?? 'desktop' } : null,
            path: element ?? null,
          }),
        ),
        takeUntil(this.clickDropped$),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  private checkStates({ id, asked }: StatesAsked) {
    // The view on its way, not `shown()`: a drawing still being prepared would count as right and never be asked for again.
    const { layoutAt, designImageUrls, sdkBase } = this.live();
    const frames = asked ? checkedFramesOf(layoutAt(this.scale()).frames, asked) : [];
    const isAsked = !!asked && !!frames.length && !!this.bridge();
    this.checked.set(
      isAsked ? { key: `${id}`, frames, product: { designImageUrls, sdkBase, dataSets: asked.dataSets } } : null,
    );
    if (asked && !isAsked) this.studio.answerNamedStates(id, []);
  }

  private endCheck(missing: Record<string, string>) {
    const key = this.checked()?.key;
    this.checked.set(null);
    this.studio.answerNamedStates(
      Number(key),
      Object.entries(missing).map(([id, words]) => ({ component: checkedComponentOf(id), words })),
    );
  }

  private follow({ pageId, fragment }: { pageId: string | null; fragment: string | null }) {
    const openedPageId = shownPageIdOf(this.openedFrame()?.page?.component);
    const target = pageId === null ? (this.visit()?.pageId ?? null) : pageId === openedPageId ? null : pageId;
    const visit = { id: ++this.visitCount, pageId: target, fragment };
    this.visits.update(({ at, list }) => ({ at: at + 1, list: [...list.slice(0, at + 1), visit] }));
    this.forgetPrototypeHangs();
  }

  private pointToStudio(missing: MissingPage, messageId: string | null = null) {
    if (this.alone()) this.pageInStudio.set({ ...missing, messageId });
  }

  private offerPage(missing: MissingPage) {
    const round = openPageRoundOf(this.pages(), missing.id);
    if (round && this.alone()) {
      this.pointToStudio(missing);
      this.variantsAsk.emit({ pageId: missing.id, round });

      return;
    }
    const on = shownPageIdOf(this.prototypeFrame()?.page?.component);
    this.pageInStudio.set(null);
    this.pageOffer.set(round ? { ...missing, on } : pageOfferOf(missing, { pages: this.pages(), on }));
    // Never on „Ja“: an Enter still held from the link would accept.
    afterNextRender(() => this.focusOffer(), { injector: this.injector });
  }

  private focusOffer() {
    const box = this.pageOfferBox()?.nativeElement;
    const canvas = this.canvasFrame()?.nativeElement;
    const { activeElement, defaultView } = this.document;
    box?.focus({ preventScroll: true });
    if (!box || !defaultView || activeElement === canvas) return;
    // The canvas runs in a process of its own: under load the focus its click took is reported only after the click, and leaves the offer.
    fromEvent(defaultView, 'blur')
      .pipe(
        delay(0),
        takeWhile(() => !!this.shownOffer()),
        filter(() => this.document.activeElement === canvas),
        take(1),
        tap(() => box.focus({ preventScroll: true })),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  private pan(event: PointerEvent) {
    if (!event.buttons) {
      this.endPress();

      return;
    }

    if (!this.dragging()) {
      if (this.isAtPress(event)) return;

      this.dragging.set(true);
      this.viewMovedByHand();
      this.viewMoved = true;
      if (event.isTrusted) this.viewport().nativeElement.setPointerCapture(event.pointerId);
    }

    this.tx.update((value) => value + event.clientX - this.last.x);
    this.ty.update((value) => value + event.clientY - this.last.y);
    this.last = { x: event.clientX, y: event.clientY };
  }

  private endPress() {
    this.pressed = false;
    this.dragging.set(false);
  }

  private isAtPress(event: PointerEvent) {
    return Math.hypot(event.clientX - this.start.x, event.clientY - this.start.y) <= PRESS_SLOP;
  }

  private endPan(event: PointerEvent) {
    const wasClick = !this.dragging() && this.isAtPress(event);
    this.endPress();
    if (!wasClick || event.type === 'pointercancel') return;

    const isOnLabel = !!this.pressedOn?.frameId && !this.pressedOn.at;
    if (this.tool() === 'move' || isOnLabel) this.choosePressed();
    else this.openComment(event);
  }

  private pressedOnOf(event: PointerEvent): PressedOn | null {
    // Right after a capture of the window Chromium gives a press to the iframe element, not to the document in it.
    const canvas = [this.viewport().nativeElement, this.canvasFrame()?.nativeElement];
    if (canvas.some((element) => element === event.target)) {
      const hit = this.canvasHitOf(event);

      return {
        frameId: hit?.frame.id ?? null,
        at: hit && { x: hit.x, y: hit.y },
        inspects: isInspecting(event) || this.inspectingEvents.has(event),
      };
    }
    const label = this.canvasLabels().find(({ nativeElement }) => nativeElement.contains(event.target as Node));
    const frameId = label?.nativeElement.dataset['chip'];

    return frameId ? { frameId, at: null } : null;
  }

  private chooseFrame(frame: CanvasFrame, on: Pick<PressedOn, 'at' | 'inspects'> = { at: null }) {
    if (frame.inWork || this.waitsForView(frame, on)) return;
    const event = on.at && { ...this.clientPointOf(frame, on.at), inspects: on.inspects };
    if (frame.device) this.frameDevice.emit(frame.device);

    const changeMode = this.held.changeMode();
    const bridge = this.bridge();
    const isPicked = framePickOf({ changeMode, frame, section: null }).kind !== 'none';
    if (!event && !isPicked) {
      this.pickName.emit(frame.selectId);

      return;
    }
    if (!event || !bridge || isPicked) {
      this.pickFrame(frame, { section: null, components: [], changeMode });

      return;
    }
    const fitKey = this.held.fitKey();
    const made = { frame, bridge, fitKey, tool: 'move' as const };
    const isShown = () => this.held.changeMode() === changeMode && this.isShownAsMade(made);
    const retryStale = () => !this.waitsForView(frame, on) && isShown() && !!this.hitNow(event, made);
    bridge
      .pointInfoAt$(frame.id, { ...this.canvasPointOf(event), inspects: event.inspects, clicks: true, retryStale })
      .pipe(
        filter(() => !this.waitsForView(frame, on) && isShown()),
        tap(({ sectionId, components, element, inspected, open, showing }) => {
          if (frame.page?.alone)
            this.pickElement.emit({
              device: frame.device ?? 'desktop',
              file: frame.page.component?.file ?? null,
              path: element ?? null,
            });
          else
            this.pickFrame(frame, {
              section: sectionId ?? (components.length || open ? '' : null),
              components,
              changeMode,
              inspected,
              open,
              showing,
            });
        }),
        takeUntil(this.clickDropped$),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  private isTyping() {
    return !!this.document.activeElement?.matches('input, textarea, [contenteditable]');
  }

  /** Chooses what the press began on: the view can move under a resting pointer before the release. */
  private choosePressed() {
    const on = this.pressedOn;
    if (!on) return;
    if (!on.frameId) {
      this.choose.emit(null);

      return;
    }
    const frame = this.layout().frames.find(({ id }) => id === on.frameId);
    if (frame) this.chooseFrame(frame, on);
  }

  /** Whether the view is prepared anew, so that a click on `frame` is kept until it stands. */
  private waitsForView(
    { id }: CanvasFrame,
    { at, inspects, asksMenu }: Pick<WaitingClick, 'at' | 'inspects' | 'asksMenu'>,
  ) {
    if (!this.isPreparing()) return false;
    this.waitingClick.set({ frameId: id, at, inspects, asksMenu, scope: this.scrollScope(), tool: this.tool() });

    return true;
  }

  private answerWaiting({ frameId, at, inspects, scope, tool, asksMenu }: WaitingClick) {
    const frame = this.layout().frames.find(({ id }) => id === frameId);
    if (!frame || scope !== this.scrollScope() || tool !== this.tool()) return;
    if (asksMenu) {
      if (at) this.askMenuAt(this.clientPointOf(frame, at));
    } else if (tool === 'move' || !at) this.chooseFrame(frame, { at, inspects });
    else this.openComment(this.clientPointOf(frame, at));
  }

  private clientPointOf(frame: CanvasFrame, at: { x: number; y: number }): ClientPoint {
    const rect = this.viewport().nativeElement.getBoundingClientRect();

    return {
      clientX: rect.left + this.tx() + (frame.x + at.x) * this.scale(),
      clientY: rect.top + this.ty() + (frame.y + at.y) * this.scale(),
    };
  }

  private canvasOffset() {
    return (this.canvasFrame() ?? this.viewport()).nativeElement.getBoundingClientRect();
  }

  private placeFit(mode: 'all' | 'width', focusId: string | null) {
    this.stepViews = null;
    this.isFittedToTrial = this.hasTriedInputs();
    // The open prototype widens the viewport: with a held width its end would keep a fit made for that width.
    if (this.prototype()) this.heldWidth = null;
    const { scale, tx, ty, row } = this.fitOf(this.held.layoutAt(), { mode, focusId });
    this.scale.set(scale);
    this.tx.set(tx);
    if (row) this.placeRow(row, ty);
    else this.ty.set(ty);
  }

  private fitOf(layoutAt: LiveView['layoutAt'], { mode, focusId }: { mode: 'all' | 'width'; focusId: string | null }) {
    const element = this.viewport().nativeElement;
    if (!layoutAt(1).frames.length || !element.clientWidth) {
      return { scale: 1, tx: element.clientWidth / 2, ty: element.clientHeight / 2, row: null };
    }

    const bottom = element.clientHeight - Math.max(FIT_PADDING, this.bottomToolsHeight() + FIT_TOOLS_GAP);
    const room = bottom - FIT_PADDING;
    const widthScale = this.widthScale(layoutAt);
    const scale = mode === 'width' ? widthScale : zoomToFitHeight(layoutAt, { height: room, max: widthScale });
    const layout = layoutAt(scale);
    const height = layout.bounds.height * scale;
    const focus = mode === 'width' ? layout.rows.find((row) => row.id === focusId) : undefined;

    return {
      scale,
      tx: (element.clientWidth - layout.bounds.width * scale) / 2,
      ty: focus
        ? FIT_PADDING - focus.y * scale
        : Math.max(FIT_PADDING, Math.min((element.clientHeight - height) / 2, bottom - height)),
      row: focus?.id ?? null,
    };
  }

  private contentFramesOf(frames: readonly CanvasFrame[]) {
    const hung = this.hungFrames();

    return frames.map((frame) => {
      if (!hung.has(hungKeyOf(frame))) return frame;
      const pageId = frame.screen && shownPageIdOf(frame.page?.component);
      const label = (pageId && this.pages().find(({ id }) => id === pageId)?.name) || frame.label;

      return hungFrameOf({ ...frame, label });
    });
  }

  /** The frames of the next view that may follow it; null while it cannot be shown. */
  private nextLateOf(key: string): ReadonlySet<string> | null {
    if (this.isMeasuring()) return null;
    const next = this.nextMeasure();
    const frames = this.nextFrames() ?? [];
    if (!frames.length) return NO_LATE;
    const measure = next?.key === key ? next.measure : null;
    if (measure?.noteScale !== undefined && measure.noteScale !== this.sentNextScale) return null;
    const finished = new Set(measure?.finished);

    const late = lateStatesOf(frames, (frame) => !!frame.drawing || finished.has(finishedKeyOf(frame)));

    return late && new Set(late.map(({ id }) => id));
  }

  /** Whether the person misses nothing they asked for, or see already, while `late` is still being drawn. */
  private standsWithout(late: ReadonlySet<string>, { live, view }: { live: LiveView; view: CanvasView }) {
    if (this.isSameView(live) || live.reveal || live.focusRow) return false;
    const frames = live.layoutAt(view.scale).frames.filter(({ id }) => !late.has(id));
    const { clientWidth: width, clientHeight: height } = this.viewport().nativeElement;

    return (
      frames.some(({ selectId }) => !live.selection || selectId === live.selection.id) &&
      showsOneOf(frames, { ...view, width, height })
    );
  }

  /** Never read from the heights: those of the notes follow this zoom, and the two would chase each other. */
  private nextScaleOf(live: LiveView) {
    if (this.isSameView(live)) return this.scale();
    const { layoutAt, savedView, viewTarget } = live;

    return (viewTarget && savedView?.scale) || this.widthScale(layoutAt);
  }

  /** Whether `live` only draws the shown view anew: the camera then stays where it is. */
  private isSameView({ fitKey }: LiveView) {
    return this.shownKey() !== null && fitKey === this.held.fitKey();
  }

  private nextViewOf(live: LiveView): { view: CanvasView; reveal: NextReveal | null } {
    const { layoutAt, focusRow, viewTarget, step, isWhole } = live;
    const isSameView = this.isSameView(live);
    const start = isSameView
      ? { scale: this.scale(), tx: this.tx(), ty: this.ty() }
      : isWhole
        ? this.fitOf(layoutAt, { mode: 'all', focusId: null })
        : (this.savedViewOf(live) ?? this.fitOf(layoutAt, { mode: 'width', focusId: focusRow }));
    const kept = scrollsOfScope(this.scrollStore(), canvasScopeOf(viewTarget, step));
    const measure = this.nextMeasure()?.measure;
    const stand = standScrollsOf(layoutAt(start.scale).frames, {
      heights: measure?.heights ?? {},
      sectionTops: measure?.sectionTops ?? {},
      reach: measure?.reach ?? {},
      scrolls: kept,
    });
    const stored = { ...kept, ...stand };
    const isStepped = !!live.reveal && 'section' in live.reveal && !!live.reveal.stepped;
    const left = isStepped ? this.leftViewOf(live) : null;
    const reveal = isSameView || isWhole ? null : this.nextRevealOf(live, { start: left ?? start, stored });
    const { scale, tx, ty } = reveal?.at ?? start;
    const { frames } = layoutAt(scale);
    const scrolls = { ...stored, ...reveal?.scrolls };

    const view = {
      tx,
      ty,
      scale,
      frameTops: Object.fromEntries(frames.map(({ id, y }) => [id, y])),
      frameLefts: Object.fromEntries(frames.map(({ id, x }) => [id, x])),
      scrolls: Object.fromEntries(
        frames.map((frame) => [frame.id, Math.min(scrolls[frame.id] ?? 0, scrollMaxOf(frame))]),
      ),
    };

    return { view, reveal };
  }

  /** Where the next view shows the section asked for; null when that is known only once the view is drawn. */
  private nextRevealOf(
    { layoutAt, reveal, focusRow }: LiveView,
    { start, stored }: { start: CanvasPlace; stored: Readonly<Record<string, number>> },
  ): NextReveal | null {
    const measure = this.nextMeasure()?.measure;
    if (!reveal || !measure) return null;
    const asked = 'section' in reveal ? reveal : null;
    const needsWidth = asked?.readable && start.scale < LABEL_MIN_ZOOM && this.widthScale(layoutAt) > start.scale;
    const place = needsWidth ? this.fitOf(layoutAt, { mode: 'width', focusId: focusRow }) : start;
    const layout = layoutAt(place.scale);
    const { sectionTops, sectionBoxes = {}, pinned } = measure;
    const reach = measure.reach ?? {};
    const plan = revealPlanOf(layout, {
      request: reveal,
      heights: measure.heights ?? {},
      sectionTops,
      reach,
      errors: measure.errors,
      scrolls: (frame) => scrollMaxOf(frame) > 0,
    });
    if (!plan || plan.kind === 'none') return null;
    const storedOf = (frame: CanvasFrame) => Math.min(stored[frame.id] ?? 0, scrollMaxOf(frame));
    const { clientWidth, clientHeight } = this.viewport().nativeElement;
    const toolsHeight = this.bottomToolsHeight();
    const pannedTo = (
      from: CanvasPlace,
      { boxes, ...how }: RevealMove & { boxes: readonly CanvasRect[] },
    ): CanvasPlace => {
      const shift = revealShiftOf({
        viewport: { left: 0, right: clientWidth, top: 0, bottom: clientHeight },
        toolsHeight,
        boxes,
        padding: FIT_PADDING,
        onlyIfHidden: how.onlyIfHidden,
        nearest: how.nearest,
        isJump: how.readable,
      });

      return { scale: from.scale, tx: from.tx + (shift?.dx ?? 0), ty: from.ty + (shift?.dy ?? 0) };
    };
    const { device } = reveal;
    const headed = headedFramesOf(reveal, plan);
    const head = headed.length
      ? pannedTo(place, {
          boxes: [roundBoxOf(layout, { frames: headed, view: { left: 0, top: 0, ...place }, device })],
          onlyIfHidden: asked?.roundOnly,
        })
      : place;
    const view = { left: 0, top: 0, ...head };
    if (plan.kind === 'round') return { request: reveal, plan, at: head, scrolls: {} };

    if (plan.kind === 'place') {
      const scrolls = placeScrollsOf(plan.frames, { offsetOf: storedOf, reach, round: plan.round });
      const offsetOf = (frame: CanvasFrame) => scrolls[frame.id] ?? storedOf(frame);
      const boxes = placeBoxesOf(plan.frames, { view, device, offsetOf, reach });

      return { request: reveal, plan, at: pannedTo(head, { boxes, ...PLACE_MOVE }), scrolls };
    }

    const { section } = plan;
    const span = plan.round.length ? undefined : asked?.span;
    const scrolls = sectionScrollsOf(layout.frames, {
      section,
      span,
      device,
      reach,
      pinned,
      stays: asked?.stays,
      offsetOf: storedOf,
    });
    const boxes = sectionBoxesOf(plan, {
      view,
      sectionBoxes,
      offsetOf: (frame) => (pinned[frame.id]?.includes(section) ? 0 : (scrolls[frame.id] ?? storedOf(frame))),
    });
    if (!boxes.length) return null;
    if (asked?.stepped) {
      const pages = layout.frames.filter(({ variant }) => !variant);
      const standing = asked.stepped.flatMap((id) =>
        sectionBoxesOf(
          { section: id, frames: pages },
          { view, sectionBoxes, offsetOf: (frame) => (pinned[frame.id]?.includes(id) ? 0 : storedOf(frame)) },
        ),
      );
      if (this.isInSight(standing, { frames: pages, view })) return { request: reveal, plan, at: head, scrolls: {} };
    }
    const size = { width: clientWidth, height: clientHeight - toolsHeight };
    const frames = asked?.stepped ? framesMostInView(plan.frames, { view, size }) : plan.frames;
    const shown = deviceBoxesOf(boxes, { frames, device }).map((box) =>
      jumpBoxOf(box, { span, room: clientHeight - toolsHeight }),
    );

    return { request: reveal, plan, at: pannedTo(head, { boxes: shown, ...sectionMoveOf(reveal, plan) }), scrolls };
  }

  private takeRevealed({ request, plan, at, scrolls }: NextReveal) {
    this.headedReveal = request;
    if (plan.kind !== 'round' || plan.settled) this.settledReveal = request;
    this.placeAwaited = plan.kind === 'section' && plan.round.length ? request : null;
    this.scrollStore.update((store) => scrollStoreWith(store, { scope: this.scrollScope(), offsets: scrolls }));
    if (this.scale() === at.scale && this.tx() === at.tx && this.ty() === at.ty) return;
    this.stepViews = null;
    this.viewMoved = true;
    this.scale.set(at.scale);
    this.tx.set(at.tx);
    this.ty.set(at.ty);
  }

  private finishSwap(measure: CanvasMeasure) {
    const swap = this.swapping();
    if (!swap) return;
    const left = this.shown();
    // Asked again here: Einpassen may have been pressed, or taken back, after the canvas was told to show the view.
    const isWhole = this.isWholeAsked() && swap.live.fitKey === this.fitKey();
    this.swapped = this.isSameView(swap.live) ? null : { reveal: isWhole ? null : swap.reveal, isWhole };
    if (isWhole) this.isWholeAsked.set(false);
    this.shown.set(swap.live);
    this.late.set(swap.late);
    this.shownKey.set(swap.key);
    this.swapping.set(null);
    this.nextMeasure.set(null);
    if (canvasScopeOf(left.viewTarget, left.step) !== canvasScopeOf(swap.live.viewTarget, swap.live.step))
      this.forgetLeftHangs();
    const scope = this.scrollScope();
    this.lastMeasure.set(pageMeasureWith(unmeasuredPage(scope), { scope, measure }));
    this.lastErrors.set({ scope, errors: measure.errors ?? {} });
  }

  private nextMeasured({ key, measure }: { key: string; measure: CanvasMeasure }) {
    if (key !== this.viewKey()) return;
    const scope = canvasScopeOf(this.viewTarget(), this.step());
    this.nextMeasure.set({ key, measure });
    const rendered = renderedSectionsByFileOf(this.nextFrames() ?? [], measure.sections);
    if (Object.keys(rendered).length) this.renderedSections.emit(rendered);
    if (measure.drawn) this.drawnUses.emit(measure.drawn);
    if (measure.heights) this.heights.emit({ scope, heights: measure.heights });
  }

  private reloadHungCanvas({ unsettled, stack }: { unsettled: string[]; stack: string }) {
    const files = designFilesIn(stack);
    const shown = this.shown()
      .layoutAt(1)
      .frames.map((frame) => ({ frame, canvasId: frame.id }));
    const next = this.isPreparing() ? this.layoutAt()(1).frames : [];
    const prototype = this.prototypeFrame();
    const frames = [
      ...shown,
      ...(prototype ? [{ frame: prototype, canvasId: prototype.id }] : []),
      ...next.map((frame) => ({ frame, canvasId: `${NEXT_FRAME}${frame.id}` })),
    ].filter(({ frame }) => frame.page?.component && !frame.drawing);
    const hung = hungFramesOf(frames, { unsettled, files }).map(
      (frame) => [hungKeyOf(frame), [frame.page?.component?.file ?? '', ...files]] as const,
    );
    this.hungFrames.update((current) => new Map([...current, ...hung]));
    this.finishedLate.set([]);
    this.bridge.set(null);
    this.canvasLoad.update((load) => load + 1);
  }

  private readmitChangedFrames(paths: string[]) {
    const hung = [...this.hungFrames()];
    const kept = hung.filter(([, files]) => !canEndHang(files, paths));
    if (kept.length < hung.length) this.hungFrames.set(new Map(kept));
  }

  /** A view the person left gets a new try when it is opened again. */
  private forgetLeftHangs() {
    const prototype = this.prototypeFrame();
    const frames = [...this.shown().layoutAt(1).frames, ...(prototype ? [prototype] : [])];
    const shown = new Set(frames.map(hungKeyOf));
    const hung = [...this.hungFrames()];
    const kept = hung.filter(([key]) => shown.has(key));
    if (kept.length < hung.length) this.hungFrames.set(new Map(kept));
  }

  /** A page the prototype left out gets a new try with each step through it. */
  private forgetPrototypeHangs() {
    const id = this.openedFrame()?.id;
    const hung = [...this.hungFrames()];
    const kept = hung.filter(([key]) => !id || !key.endsWith(`|${id}`));
    if (kept.length < hung.length) this.hungFrames.set(new Map(kept));
  }

  private pickFrame(
    frame: CanvasFrame,
    {
      section,
      components,
      changeMode,
      inspected,
      open,
      showing = [],
    }: {
      section: string | null;
      components: readonly ComponentPlace[];
      changeMode: boolean;
      inspected?: readonly string[];
      open?: string;
      showing?: readonly string[];
    },
  ) {
    const pick = framePickOf({ changeMode, frame, section });
    if (pick.kind === 'section')
      this.pickSection.emit({
        section: pick.section,
        stays: [frame.id, ...showing],
        components,
        frame: { id: frame.selectId, label: frame.selectLabel },
        ...(inspected && { inspected }),
        ...(open && { open }),
      });
    if (pick.kind !== 'frame') return;

    this.choose.emit({
      id: frame.selectId,
      label: frame.selectLabel,
      variant:
        frame.variant && frame.round
          ? {
              round: frame.round,
              id: frame.optionId,
              label: frame.selectLabel,
              kind: frame.kind,
              targetId: frame.targetId,
            }
          : undefined,
    });
  }

  private dropPiece({ id, frameId, pieces, names, rows, text, from, to, space, section }: PieceDrop) {
    const bridge = this.bridge();
    const frame = this.layout().frames.find((one) => one.id === frameId);
    const answered: PieceMove['answered'] = ({ places, ...answer }) => {
      if (places && this.isPieceHeld) this.orderPlaces.set(orderPlacesText(places));
      bridge?.pieceAnswered({ id, ...answer });
    };
    if (!frame || this.isPieceDragCancelled) {
      answered({ isWritten: false });

      return;
    }
    const pageId = frame.page?.alone ? null : shownPageIdOf(frame.page?.component);
    const drawing = (frame.page?.drawingOf && /^drawing-(.+)$/u.exec(frame.optionId)?.[1]) || null;
    this.pieceMove.emit({ pageId, drawing, pieces, names, rows, text, from, to, space, section, answered });
  }

  private markPiece(mark: PieceMark) {
    const frame = this.layout().frames.find(({ id }) => id === mark.frameId);
    if (!frame) return;
    if (mark.path)
      this.pickElement.emit({
        device: frame.device ?? 'desktop',
        file: frame.page?.component?.file ?? null,
        path: mark.path,
      });
    else this.pieceMark.emit(mark);
  }

  /** Studio holds the focus while the canvas drags, so the canvas does not hear the key itself. */
  private cancelPieceDrag(event: KeyboardEvent) {
    if (!this.isPieceHeld || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.isPieceDragCancelled = true;
    this.bridge()?.cancelPieceDrag();
  }

  private canvasInput(input: CanvasInput) {
    const viewport = this.viewport().nativeElement;
    if (input.type === 'escape') {
      if (this.shownOffer()) this.closeOffer();
      else if (!this.closePrototype())
        viewport.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      return;
    }
    if (input.type === 'link') {
      this.follow(input);

      return;
    }
    if (input.type === 'missing-page') {
      this.offerPage(input);

      return;
    }
    if (input.type === 'menu') {
      const { left, top } = this.canvasOffset();
      if (input.byKey) this.askMenuForMarked();
      else this.askMenuAt({ clientX: input.x + left, clientY: input.y + top });

      return;
    }
    if (input.type === 'visit-step') {
      this.stepVisit(input.by);

      return;
    }
    if (input.type === 'visit-top') {
      this.visitTops.set(input.id, input.top);

      return;
    }
    if (input.type === 'step') {
      this.stateStep.emit(input.direction);

      return;
    }

    if (input.type === 'piece-drag') {
      this.isPieceHeld = input.isHeld;
      this.orderPlaces.set(null);
      if (input.isHeld) this.isPieceDragCancelled = false;

      return;
    }
    if (input.type === 'pan-by') {
      this.viewMovedByHand();
      this.viewMoved = true;
      this.tx.update((value) => value + input.x);
      this.ty.update((value) => value + input.y);

      return;
    }
    if (input.type === 'piece-drop') {
      this.dropPiece(input);

      return;
    }

    const offset = this.canvasOffset();
    const init = {
      bubbles: true,
      cancelable: true,
      clientX: input.x + offset.left,
      clientY: input.y + offset.top,
      button: input.button,
      buttons: input.buttons,
      ctrlKey: input.ctrlKey,
      shiftKey: input.shiftKey,
    };
    const event =
      input.type === 'wheel'
        ? new WheelEvent('wheel', { ...init, deltaX: input.deltaX, deltaY: input.deltaY })
        : new PointerEvent(input.type, {
            ...init,
            pointerId: input.pointerId,
            pointerType: 'mouse',
            isPrimary: true,
          });
    if (input.inspects) this.inspectingEvents.add(event);
    viewport.dispatchEvent(event);
  }

  private scrollOf(frame: CanvasFrame) {
    return Math.min(this.scrolls()[frame.id] ?? 0, scrollMaxOf(frame));
  }

  private canvasPointOf(event: ClientPoint) {
    return canvasPointOf({ x: event.clientX, y: event.clientY }, this.canvasOffset());
  }

  private canvasHitOf(event: ClientPoint) {
    const rect = this.viewport().nativeElement.getBoundingClientRect();

    return frameAt(this.layout(), {
      x: (event.clientX - rect.left - this.tx()) / this.scale(),
      y: (event.clientY - rect.top - this.ty()) / this.scale(),
    });
  }

  private isShownAsMade(made: ClickMade) {
    return (
      !this.isPreparing() &&
      this.bridge() === made.bridge &&
      this.held.fitKey() === made.fitKey &&
      this.tool() === made.tool
    );
  }

  private hitNow(event: ClientPoint, made: ClickMade) {
    if (!this.isShownAsMade(made)) return null;
    const current = this.canvasHitOf(event);

    return current?.frame.id === made.frame.id && !current.frame.inWork ? current : null;
  }

  /** A mark lands after the jump that set it: both have to ask for the same place, or the mark takes the jump back. */
  private scrollToMarked(section: string) {
    const wanted = this.wantedReveal();
    this.scrollPhonesTo(section, wanted && 'section' in wanted && wanted.section === section ? wanted : {});
  }

  private scrollPhonesTo(
    section: string,
    { span, device, stays }: Partial<Pick<SectionReveal, 'span' | 'device' | 'stays'>> = {},
  ) {
    const { reach, pinned } = this.measure();
    const offsets = sectionScrollsOf(this.layout().frames, {
      stays,
      section,
      span,
      device,
      reach,
      pinned,
      offsetOf: (frame) => this.scrollOf(frame),
    });
    this.scrollStore.update((store) => scrollStoreWith(store, { scope: this.scrollScope(), offsets }));
  }

  private draftHeld(layout: CanvasLayout, draft: NonNullable<ReturnType<typeof this.draft>>) {
    return draftHeldBy(layout, {
      frameId: draft.place?.frame.id ?? draft.editFrameId ?? null,
      at: draft.at,
      sectionId: draft.place?.sectionId,
    });
  }

  private draftAtNow(draft: CommentBoxState) {
    if (draft.editId) {
      return editDraftAtOf(this.layout(), {
        editId: draft.editId,
        at: draft.at,
        pins: this.held.pins(),
        sectionTops: this.sectionTops(),
        scrolls: this.scrolls(),
        pinHeight: PIN_H / this.scale(),
      });
    }
    if (!draft.place) return draft.at;

    const { frame, x, y, sectionId, sectionY } = draft.place;

    return (
      draftAtOf(this.layout(), {
        frame,
        x,
        y,
        sectionId,
        sectionY,
        sectionTops: this.sectionTops(),
        scrolls: this.scrolls(),
        pinHeight: PIN_H / this.scale(),
      }) ?? draft.at
    );
  }

  /** The heading row or frame the person works at: the one whose label is under the pointer, unless a pan of Studio put it there, else the one the comment box is on. */
  private heldId() {
    const label = this.pointerOnShell
      ? this.canvasLabels().find(({ nativeElement }) => nativeElement.matches(':hover'))?.nativeElement
      : undefined;
    const draft = this.draft();

    return label?.dataset['row'] ?? label?.dataset['chip'] ?? draft?.place?.frame.id ?? draft?.editFrameId ?? null;
  }

  private isMovedAway() {
    const shown = this.shownLayoutAt?.(this.scale());
    if (!shown || !this.viewMoved) return false;
    const { clientWidth: width, clientHeight: height } = this.viewport().nativeElement;

    return viewNeedsFit(shown, { scale: this.scale(), tx: this.tx(), ty: this.ty(), width, height });
  }

  private holdInPlace(layoutAt: (zoom: number) => CanvasLayout) {
    const shownAt = this.shownLayoutAt;
    this.shownLayoutAt = layoutAt;
    const scale = this.scale();
    const wasDrawn = this.drawnKey === this.held.fitKey();
    if (drawsRoundOn(layoutAt(scale), this.measure().heights)) this.drawnKey = this.held.fitKey();
    const id = this.heldId();
    if (!shownAt) return;
    if (!id) {
      this.holdPlacedRow(shownAt(scale), layoutAt(scale));
      if (wasDrawn && !this.placedRow) this.holdMiddle(shownAt(scale), layoutAt(scale));

      return;
    }

    if (isClosedByLanding(id, { from: shownAt(scale), to: layoutAt(scale) })) return;

    const from = labelledYOf(shownAt(scale), id);
    const to = labelledYOf(layoutAt(scale), id);
    if (from !== null && to !== null) this.ty.update((ty) => ty + (from - to) * scale);
  }

  private keepZoomOnLanding() {
    const next = this.held.newRound();
    if (!next || next.isStep || this.seenRounds === null || next.key === this.seenRoundsKey) return;
    if (next.count > this.seenRounds) this.isZoomKept = true;
  }

  /** Shows the open rounds undo or redo led to at the zoom of the view; false when the rounds are still the seen ones or the agent changed them. */
  private takeStep(layoutAt: LiveView['layoutAt']) {
    const next = this.held.newRound();
    if (!next?.isStep || this.seenRoundsKey === null || next.key === this.seenRoundsKey) return false;

    const left = { key: this.seenRoundsKey, scale: this.scale(), tx: this.tx(), ty: this.ty() };
    const { views, back } = stepViewsOn(this.stepViews ?? [], { key: next.key, left });
    const known = this.shownLayoutAt?.(left.scale).rows;
    const opened =
      known &&
      layoutAt(left.scale).rows.find(
        ({ id, kind, targetId, toggle }) =>
          id.startsWith('round-') &&
          (!toggle || toggle.open) &&
          !known.some((row) => row.id === id && row.kind === kind && row.targetId === targetId),
      );
    this.openedByStep = opened ? { key: next.key, row: opened.id } : null;
    this.seenRounds = next.count;
    this.seenRoundsKey = next.key;
    this.shownLayoutAt = layoutAt;
    const wanted = this.wantedReveal();
    if (!wanted || (!('stepped' in wanted) && !('openedByStep' in wanted))) this.settledReveal = wanted;
    this.placeAwaited = null;
    this.placedRow = null;
    this.viewMoved = true;
    if (back) {
      this.scale.set(back.scale);
      this.tx.set(back.tx);
      this.ty.set(back.ty);
    }
    this.stepViews = views;

    return true;
  }

  private panToHiddenRound(rowId: string, device: FrameDevice) {
    const layout = this.layout();
    const { clientWidth: width, clientHeight } = this.viewport().nativeElement;
    const from = layout.rows.find(({ id }) => id === rowId)?.y;
    if (from === undefined) return;

    const to = Math.min(...layout.rows.filter(({ y }) => y > from).map(({ y }) => y));
    const frames = layout.frames.filter(({ y }) => y >= from && y < to);
    const height = clientHeight - this.bottomToolsHeight();
    if (!frames.length || showsOneOf(frames, { scale: this.scale(), tx: this.tx(), ty: this.ty(), width, height }))
      return;

    this.panToBoxes([roundBoxOf(layout, { frames, view: this.viewOnScreen(), device })], {});
    this.placeRow(rowId, this.ty());
  }

  /** Brings the page back into a view that shows no frame after a step, at the same zoom. */
  private panToPage() {
    const views = this.stepViews;
    this.revealFrames(this.held.newRound()?.device ?? 'desktop');
    this.stepViews = views;
  }

  private holdPlacedRow(from: CanvasLayout, to: CanvasLayout) {
    this.placedRow = placedRowOn(this.placedRow, { from, to, view: { ty: this.ty(), scale: this.scale() } });
    if (this.placedRow) this.ty.set(this.placedRow.ty);
  }

  private placeRow(id: string, ty: number) {
    this.placedRow = { id, ty, scale: this.scale() };
    this.ty.set(ty);
  }

  private holdMiddle(from: CanvasLayout, to: CanvasLayout) {
    const { clientHeight: height } = this.viewport().nativeElement;
    if (!height) return;

    this.lastHold = middleHoldOf({
      from,
      to,
      view: { ty: this.ty(), scale: this.scale(), height },
      last: this.lastHold,
    });
    this.ty.set(this.lastHold.ty);
  }

  private revealRound(request: RoundReveal) {
    this.panToRow(request.row);
    this.panToHiddenRound(request.row, request.device);
    this.headedReveal = request;
    this.wantedReveal.set(request);
  }

  private panToRow(rowId: string) {
    this.pointerOnShell = false;
    const ty = rowPanOf(this.held.layoutAt()(this.scale()), { rowId, scale: this.scale(), padding: FIT_PADDING });
    if (ty === null) return;

    this.viewMoved = true;
    this.placeRow(rowId, ty);
  }

  private viewMovedByHand() {
    this.isWholeAsked.set(false);
    this.stepViews = null;
    this.handMove = handMoveOnMove(this.handMove);
    this.settledReveal = untracked(this.wantedReveal);
    this.placeAwaited = null;
    this.steppedAwaited = null;
    this.dropClick();
  }

  private revealWhenShown() {
    const request = this.wantedReveal();
    const bridge = this.bridge();
    // Read before the return below: a settled request still has to see the layout its measured place arrives with.
    const layout = this.layout();
    const isSettled = request === this.settledReveal && request !== this.placeAwaited && !this.awaitsStepped(request);
    if (
      !request ||
      isSettled ||
      !bridge ||
      this.isPreparing() ||
      this.late().size ||
      this.fittedKey() !== this.held.fitKey()
    )
      return;

    if ('row' in request && request.openedByStep !== undefined) {
      this.settledReveal = request;
      const opened = this.openedByStep;
      if (opened?.key === request.openedByStep && opened.key === this.held.newRound()?.key) {
        const views = this.stepViews;
        this.panToHiddenRound(opened.row, request.device);
        this.stepViews = views;
      }

      return;
    }

    const plan = revealPlanOf(layout, {
      request,
      ...this.measure(),
      errors: this.shownErrors(),
      scrolls: (frame) => scrollMaxOf(frame) > 0,
    });
    if (!plan || (request === this.settledReveal && plan.kind !== 'place' && !this.awaitsStepped(request))) return;

    untracked(() => {
      if ('row' in request && this.heldId()) {
        this.settledReveal = request;

        return;
      }
      if (plan.kind === 'none') {
        this.settledReveal = request;

        return;
      }
      if ('section' in request && request.readable && this.widthShowsMore()) {
        this.fit('width');

        return;
      }
      const round = headedFramesOf(request, plan);
      if (round.length && this.settledReveal !== request && this.headedReveal !== request) {
        this.headedReveal = request;
        this.panToBoxes([roundBoxOf(layout, { frames: round, view: this.viewOnScreen(), device: request.device })], {
          onlyIfHidden: 'section' in request && request.roundOnly,
        });
      }
      if (plan.kind === 'place') this.revealPlace(request, plan);
      else if (plan.kind === 'section') this.revealSection(request, plan);
      else if (plan.settled) this.settledReveal = request;
    });
  }

  private widthShowsMore() {
    const scale = this.scale();

    return scale < LABEL_MIN_ZOOM && this.widthScale() > scale;
  }

  private widthScale(layoutAt = this.held.layoutAt()) {
    const room = this.viewport().nativeElement.clientWidth - FIT_PADDING * 2;

    return zoomToFitWidth(layoutAt, { room, max: 1 });
  }

  private isDrawnLater$(section: string) {
    return this.isPageMeasured$.pipe(
      filter((isMeasured) => isMeasured),
      take(1),
      map(() => Object.values(this.sectionTops()).some((tops) => section in tops)),
    );
  }

  private isOnScreen$(section: string) {
    const bridge = this.bridge();

    return (bridge?.sectionRectsOf$(section, { retryStale: () => bridge === this.bridge() }) ?? of([])).pipe(
      take(1),
      map((rects) => {
        const view = this.viewport().nativeElement.getBoundingClientRect();
        const offset = this.canvasOffset();

        return rects.some((rect) => {
          const { left, right, top, bottom } = studioRectOf(rect, offset);

          return left < view.right && right > view.left && top < view.bottom && bottom > view.top;
        });
      }),
    );
  }

  private viewOnScreen() {
    const { left, top } = this.viewport().nativeElement.getBoundingClientRect();

    return { left, top, tx: this.tx(), ty: this.ty(), scale: this.scale() };
  }

  private revealPlace(request: RevealRequest, { frames, round }: PlacePlan) {
    this.settledReveal = request;
    this.placeAwaited = null;
    const { reach } = this.measure();
    const offsetOf = (frame: CanvasFrame) => this.scrollOf(frame);
    const offsets = placeScrollsOf(frames, { offsetOf, reach, round });
    this.scrollStore.update((store) => scrollStoreWith(store, { scope: this.scrollScope(), offsets }));
    this.panToBoxes(
      placeBoxesOf(frames, { view: this.viewOnScreen(), device: request.device, offsetOf, reach }),
      PLACE_MOVE,
    );
  }

  private revealSection(request: RevealRequest, plan: SectionPlan) {
    if ('section' in request && request.stepped) this.revealStepped(request, request.stepped);
    else this.scrollToRevealed(request, { request, plan });
  }

  private awaitsStepped(request: RevealRequest | null) {
    return !!request && this.steppedAwaited?.request === request && Date.now() < this.steppedAwaited.until;
  }

  private revealStepped(request: SectionReveal, stepped: readonly string[]) {
    const bridge = this.bridge();
    if (!bridge) return;
    if (request !== this.settledReveal && this.steppedAwaited?.request !== request)
      this.steppedAwaited = { request, until: Date.now() + STEPPED_DRAWN_WITHIN, movedFrom: null };
    const retryStale = () => request === this.wantedReveal() && this.awaitsStepped(request);
    steppedSectionRects$(bridge, { sections: stepped, retryStale })
      .pipe(
        filter(() => retryStale()),
        tap((found) => {
          const pages = this.layout().frames.filter(({ variant }) => !variant);
          const view = this.viewOnScreen();
          const { clientWidth: width, clientHeight } = this.viewport().nativeElement;
          const height = clientHeight - this.bottomToolsHeight();
          const offset = this.canvasOffset();
          const rects = found.flat().map((rect) => ({ frameId: rect.frameId, ...studioRectOf(rect, offset) }));
          const at = found.findIndex((of) => of.some(({ frameId }) => pages.some(({ id }) => id === frameId)));
          const section = stepped[at];
          const movedFrom = this.steppedAwaited?.movedFrom;
          const isInSight = this.isInSight(rects, { frames: pages, view });
          if (section === undefined || (isInSight && !movedFrom)) {
            this.settledReveal = request;

            return;
          }
          const holding = pages.filter(({ id }) => found[at]?.some(({ frameId }) => frameId === id));
          const frames = framesMostInView(holding, { view: movedFrom ?? view, size: { width, height } });
          if (this.steppedAwaited) this.steppedAwaited.movedFrom ??= view;
          this.scrollToRevealed(request, {
            request: { ...request, section },
            plan: { kind: 'section', section, frames, round: [] },
          });
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  private isInSight(
    rects: readonly (CanvasRect & { frameId: string })[],
    { frames, view }: { frames: readonly CanvasFrame[]; view: ReturnType<CanvasComponent['viewOnScreen']> },
  ) {
    const { clientWidth: width, clientHeight } = this.viewport().nativeElement;
    const boxes = shownInFramesOf(rects, { frames, view }).map(({ left, right, top, bottom }) => ({
      x: left - view.left,
      y: top - view.top,
      w: right - left,
      h: bottom - top,
    }));

    return showsOneOf(boxes, { scale: 1, tx: 0, ty: 0, width, height: clientHeight - this.bottomToolsHeight() });
  }

  /** `asked` is the request to settle, `request` what it leads to. */
  private scrollToRevealed(asked: RevealRequest, { request, plan }: { request: RevealRequest; plan: SectionPlan }) {
    const { section } = plan;
    const isWanted = () => asked === this.wantedReveal() && (asked !== this.settledReveal || this.awaitsStepped(asked));
    this.scrollPhonesTo(section, plan.round.length && 'section' in request ? { stays: request.stays } : request);
    this.bridge()
      ?.sectionRectsOf$(section, {
        retryStale: isWanted,
      })
      .pipe(
        filter(isWanted),
        tap((rects) => this.revealRects(rects, { settles: asked, request, plan })),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  private revealRects(
    rects: SectionRect[],
    { settles, request, plan }: { settles: RevealRequest; request: RevealRequest; plan: SectionPlan },
  ) {
    const shown = deviceBoxesOf(rects, { frames: plan.frames, device: request.device });
    if (!shown.length) return;

    this.settledReveal = settles;
    const offset = this.canvasOffset();
    const room = this.viewport().nativeElement.clientHeight - this.bottomToolsHeight();
    const asked = 'section' in request ? request : null;
    const isRound = plan.round.length > 0;
    this.placeAwaited = isRound ? request : null;
    this.panToBoxes(
      shown.map((rect) => jumpBoxOf(studioRectOf(rect, offset), { span: isRound ? undefined : asked?.span, room })),
      sectionMoveOf(request, plan),
    );
  }

  private panToBoxes(boxes: readonly CanvasRect[], { onlyIfHidden, nearest, readable }: RevealMove) {
    const { left, right, top, bottom } = this.viewport().nativeElement.getBoundingClientRect();
    const shift = revealShiftOf({
      viewport: { left, right, top, bottom },
      toolsHeight: this.bottomToolsHeight(),
      boxes,
      padding: FIT_PADDING,
      onlyIfHidden,
      nearest,
      isJump: readable,
    });
    if (!shift) return;

    this.stepViews = null;
    this.viewMoved = true;
    this.tx.update((tx) => tx + shift.dx);
    this.ty.update((ty) => ty + shift.dy);
  }

  private openComment(event: ClientPoint) {
    const hit = this.canvasHitOf(event);
    if (!hit || hit.frame.inWork || this.waitsForView(hit.frame, { at: hit })) return;
    if (hit.frame.device) this.frameDevice.emit(hit.frame.device);

    const bridge = this.bridge();
    const fitKey = this.held.fitKey();
    const point = this.canvasPointOf(event);
    const currentHit = () => this.hitNow(event, { frame: hit.frame, bridge, fitKey, tool: 'comment' });
    (
      bridge?.pointInfoAt$(hit.frame.id, {
        ...point,
        retryStale: () => !this.waitsForView(hit.frame, { at: hit }) && !!currentHit(),
      }) ?? of(NO_POINT_INFO)
    )
      .pipe(
        filter(() => !this.waitsForView(hit.frame, { at: hit })),
        tap((info) => {
          const current = currentHit();
          if (current) this.draftCommentAt(current, { point, scale: this.scale(), info });
        }),
        takeUntil(this.clickDropped$),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  private draftCommentAt(
    hit: NonNullable<ReturnType<typeof this.canvasHitOf>>,
    { point, scale, info }: { point: CanvasPoint; scale: number; info: CanvasPointInfo },
  ) {
    const { components, sectionId, sectionTop, headings } = info;
    const componentId = components.at(-1)?.id ?? null;
    this.commentText.set('');
    const sectionY = sectionTop === null ? null : (point.y - sectionTop) / scale;
    const place = pinPlaceOf({ frame: hit.frame, componentId, sectionId, sectionY, headings });
    const placed = hit.frame.page?.components?.find(({ id }) => id === place.componentId);
    const componentName = hit.frame.component?.name ?? placed?.name;
    const section = componentName ?? info.sectionName;
    const sdkPart = componentName === undefined ? info.sdkPart : undefined;
    this.draft.set({
      key: (this.draft()?.key ?? 0) + 1,
      editId: null,
      place: { ...hit, y: hit.y + this.scrollOf(hit.frame), section, ...(sdkPart && { sdkPart }), ...place },
      at: { x: hit.frame.x + hit.x, y: hit.frame.y + hit.y },
      number: this.held.pins().length + 1,
      label: pinLabelOf({
        frame: hit.frame.label,
        section,
      }),
    });
    requestAnimationFrame(() => this.commentField()?.focus());
  }

  private restoreView() {
    const target = this.held.viewTarget();
    const saved = this.savedViewOf(this.shown());
    if (!target || !saved) return false;

    const key = zoomKeyOf(target);
    const isLeft = saved === this.leftView;
    if (this.restoredKey === key && !isLeft) return false;
    if (isLeft) this.leftMark = this.markedSection();

    this.restoredKey = key;
    this.viewMoved = true;
    this.scale.set(saved.scale);
    this.tx.set(saved.tx);
    this.ty.set(saved.ty);

    return true;
  }

  private leftViewOf({ savedView, viewTarget, layoutAt }: LiveView) {
    if (!viewTarget || !layoutAt(1).frames.length) return null;

    return this.leftView?.key === this.viewKey() ? this.leftView : savedView;
  }

  /** The view the person left, unless it shows no frame. */
  private savedViewOf(live: LiveView) {
    const savedView = this.leftViewOf(live);
    if (!savedView) return null;
    const { layoutAt } = live;
    const { clientWidth: width, clientHeight: height } = this.viewport().nativeElement;

    return viewShowsFrame(layoutAt(savedView.scale), { ...savedView, width, height }) ? savedView : null;
  }

  private flushView() {
    if (this.pendingView) this.viewChange.emit(this.pendingView);
    this.pendingView = null;
  }
}
