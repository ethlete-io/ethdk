import { DOCUMENT } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  animationFrames,
  concatMap,
  EMPTY,
  firstValueFrom,
  from,
  fromEvent,
  map,
  merge,
  of,
  reduce,
  switchMap,
  take,
  tap,
  timer,
} from 'rxjs';
import {
  ApplicationRef,
  booleanAttribute,
  Component,
  computed,
  createComponent,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  RendererFactory2,
  resource,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { BUTTON_IMPORTS, FORM_FIELD_IMPORTS, SELECT_IMPORTS } from '@ethlete/components';
import { injectRenderer, signalElementMutations } from '@ethlete/core';
import { drawsNothing } from './blank-drawing';
import { ScopeSheets } from './scope-sheet-host';
import { SCOPE_SHEET_ATTRIBUTE } from './scope-sheets.mjs';
import { LayoutFact, settledLayoutFacts$ } from './clipped-content';
import { layoutReportOf } from './layout-report.mjs';
import { folderChangesEntry } from './change-folders.mjs';
import { onDirectionChange } from './direction-changes';
import { forceRenderedStyles, forceStyleElements } from './forced-styles';
import { FoundationDirectionExample, FoundationExampleComponent } from './foundation-example.component';
import { typeScaleOf } from './foundation-example.mjs';
import { FoundationBoardComponent, FoundationBoardDirection } from './foundation-board.component';
import { spacingTokenFactorsOf } from './foundation-board.mjs';
import {
  DirectionSwitches,
  inputsOnly,
  inputValuesOf,
  startSwitchValuesOf,
  switchCombinationsOf,
  switchProblemsOf,
  SwitchValues,
} from './direction-switches';
import { drivenHostValuesOf, shownHostStateOf } from './hosted-samples.mjs';
import { sampleLabelOf, STATE_INPUT } from './axis-rows.mjs';
import {
  failureLineOf,
  germanRenderErrorOf,
  hostPartOf,
  loadFailureOf,
  partOfSketch,
  switchLabelOf,
} from './switch-failures.mjs';
import { sampleStartOf, switchValueLabelOf } from './sample-values';
import { forceStateTarget } from './state-target';
import {
  directionThemeRules,
  loadDirection,
  LoadedDirection,
  loadCellThemes,
  seenCellThemes,
  partThemeClasses,
  withPickedColor,
  timeOf,
} from './direction-themes';
import { sdkRulesOf } from './theme-exports.mjs';
import { switchValueProviders } from './hosted-switches';
import { PartCaseDrawing, PartTheme } from './part-cases.types';
import { revealNextTab } from './reveal-own-part.mjs';
import { NoteBoxComponent } from './notes/note-box.component';
import { DirectionSteps } from './progress/direction-steps';
import { FailedModuleWatch } from './failed-module-watch';
import { missingModuleNoteOf } from './failed-modules.mjs';
import { cropBoxOf, insideCropOf, OwnPartBox } from './crop-box.mjs';
import { caseTargetOf, drawingChildrenOf } from './change/case-interaction';
import { dimPathOf, elementBoxOf, frameScaleOf, holdsOwnPart, ownPartBoxesOf, ownPartSelectorOf } from './own-part';
import { resolvesProductSdk, SdkScope } from './sdk-scope.mjs';
import { fitScaleOf, MIN_STAGE_FIT } from './stage-scale.mjs';
import { foundationOf, LOGO_PART, RADIUS_PART } from './foundations.mjs';
import { DirectionSummary, NotePoint, NoteSummary } from './sketch.types';

declare const STUDIO_V2_SDK_SCOPE: SdkScope;

export type DirectionNote = { text: string; point: NotePoint | null };

let renderTurns = Promise.resolve();

/** Resolves in a task of its own after every earlier turn, so cells whose directions load together render one per task. */
const nextRenderTurn = () => {
  const turn = renderTurns.then(() => firstValueFrom(timer(0)).then(() => undefined));

  renderTurns = turn;

  return turn;
};

const MAX_SWITCH_CHIPS = 8;
const CROP_MARGIN = 24;
const SCREEN_PART_MARGIN = 16;
const CUT_EDGE_WIDTH = 3;

const scrollerOf = (element: HTMLElement) => {
  for (let parent = element.parentElement; parent; parent = parent.parentElement)
    if (getComputedStyle(parent).overflowX !== 'visible') return parent;

  return null;
};

/** The px from `cell`'s content start to the end of `scroller`'s content box, whatever is scrolled. */
const widthLeftIn = ({
  scroller,
  cell,
  start = cell,
}: {
  scroller: HTMLElement;
  cell: HTMLElement;
  start?: HTMLElement;
}) => {
  const scrollerStyle = getComputedStyle(scroller);
  const cellStyle = getComputedStyle(cell);
  const contentEnd = scroller.clientWidth - parseFloat(scrollerStyle.paddingRight);
  const cellStart =
    start.getBoundingClientRect().left -
    scroller.getBoundingClientRect().left -
    scroller.clientLeft +
    scroller.scrollLeft +
    parseFloat(cellStyle.paddingLeft);

  return contentEnd - cellStart - parseFloat(cellStyle.paddingRight);
};

const setsContainerType = (scope: HTMLElement) => {
  const walker = scope.ownerDocument.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (getComputedStyle(node as Element).containerType !== 'normal') return true;

  return false;
};

const sizeContainedWidthOf = ({
  root,
  frame,
  renderer,
  fluidMinWidth,
}: {
  root: HTMLElement;
  frame: HTMLElement;
  renderer: NonNullable<ReturnType<typeof injectRenderer>>;
  fluidMinWidth: number | null;
}) => {
  if (getComputedStyle(root).containerType === 'normal' && !setsContainerType(root)) return null;

  // On the frame, outside the observed theme scope: a write inside it wakes the cell's mutation effects.
  renderer.setAttribute(frame, 'data-sk-measure-contained', '');
  const width = fitFrameWidthOf(frame, renderer);
  renderer.removeAttribute(frame, 'data-sk-measure-contained');

  return Math.max(width, fluidMinWidth ?? 0);
};

const loadsImageIn = (root: HTMLElement) => {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (node instanceof HTMLImageElement && !node.complete && node.loading !== 'lazy') return true;

  return false;
};

const readsFluidIn = (root: HTMLElement) => {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node as HTMLElement;
    if (element.getAttribute('aria-modal') === 'true') return true;
    if (element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).overflowX !== 'visible') return true;
  }

  return false;
};

const fitCaseWidthOf = ({
  root,
  frame,
  renderer,
  fluidMinWidth,
}: {
  root: HTMLElement;
  frame: HTMLElement;
  renderer: NonNullable<ReturnType<typeof injectRenderer>>;
  fluidMinWidth: number | null;
}) => {
  renderer.setAttribute(frame, 'data-sk-measure-width', '');
  const width = Math.ceil(parseFloat(getComputedStyle(frame).width));
  const fluid = fluidMinWidth !== null && width < fluidMinWidth && readsFluidIn(root);
  renderer.removeAttribute(frame, 'data-sk-measure-width');

  return fluid ? fluidMinWidth : width;
};

// scrollWidth rounds to whole px, so a text a fraction wider than its box shows an ellipsis at an equal scrollWidth.
const overflowsBox = (element: HTMLElement, style: CSSStyleDeclaration) => {
  if (element.scrollWidth > element.clientWidth) return true;
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  const content = range.getBoundingClientRect();
  const box = element.getBoundingClientRect();

  return (
    content.width > 0 &&
    (content.right > box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight) + 0.01 ||
      content.left < box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft) - 0.01)
  );
};

const cutsTextIn = (root: HTMLElement) => {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node as HTMLElement;
    const style = getComputedStyle(element);
    if ((style.overflowX === 'hidden' || style.overflowX === 'clip') && overflowsBox(element, style)) return true;
  }

  return false;
};

/** The least frame width from `from` up to `to` at which no element in `root` cuts its content; `from` when even `to` cuts it. */
const uncutWidthOf = ({
  root,
  frame,
  from,
  to,
  renderer,
}: {
  root: HTMLElement;
  frame: HTMLElement;
  from: number;
  to: number;
  renderer: NonNullable<ReturnType<typeof injectRenderer>>;
}) => {
  if (from >= to) return from;

  const { width, containerType } = frame.style;
  const cutsAt = (candidate: number) => {
    renderer.setCssProperty(frame, 'width', String(candidate) + 'px');
    return cutsTextIn(root);
  };
  renderer.setCssProperty(frame, 'container-type', 'inline-size');
  let uncut = from;
  if (cutsAt(from) && !cutsAt(to)) {
    let cut = from;
    uncut = to;
    while (uncut - cut > 1) {
      const middle = Math.floor((cut + uncut) / 2);
      if (cutsAt(middle)) cut = middle;
      else uncut = middle;
    }
  }
  renderer.setCssProperty(frame, 'width', width || null);
  renderer.setCssProperty(frame, 'container-type', containerType || null);

  return uncut;
};

const fitFrameWidthOf = (frame: HTMLElement, renderer: NonNullable<ReturnType<typeof injectRenderer>>) => {
  renderer.setAttribute(frame, 'data-sk-measure-width', '');
  const width = parseFloat(getComputedStyle(frame).width);
  renderer.removeAttribute(frame, 'data-sk-measure-width');

  return Math.ceil(width);
};

const FAILED_IMPORT =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/u;

const sameEntries = (a: string[], b: string[]) =>
  a.length === b.length && a.every((entry, index) => entry === b[index]);

const sameSwitchValues = (a: SwitchValues | null, b: SwitchValues | null) =>
  a === b ||
  (!!a &&
    !!b &&
    Object.keys(a).length === Object.keys(b).length &&
    Object.entries(a).every(([key, value]) => key in b && Object.is(value, b[key])));

const sameFoundationExample = (a: FoundationDirectionExample | null, b: FoundationDirectionExample | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.kind === b.kind &&
    a.themes === b.themes &&
    a.icons === b.icons &&
    JSON.stringify([a.scale, a.ownScale, a.typeScale]) === JSON.stringify([b.scale, b.ownScale, b.typeScale]));

const sameBoardDirection = (a: FoundationBoardDirection | null, b: FoundationBoardDirection | null) =>
  a === b || (!!a && !!b && JSON.stringify(a) === JSON.stringify(b));

const FOUNDATION_EXAMPLE_VARS = [
  '--et-spacing',
  ...['xs', 'sm', 'md', 'lg', 'xl', 'full'].map((step) => '--et-radius-' + step),
  '--et-font-family',
  '--et-font-family-heading',
];

@Component({
  selector: 'et-direction-cell',
  template: `
    <div class="flex flex-col gap-space-2">
      <div [class.min-h-7]="!headless()" class="flex items-center gap-space-2">
        @if (!headless()) {
          <h3
            class="m-0 self-start rounded-full px-space-2 py-0.5 font-ui-medium text-ui-xs text-et-surface-text shadow-[0_0_0_1px_var(--et-surface-border)]"
            data-sk-head-name
          >
            <span class="block cap-trim">{{ label() ?? direction().key }}</span>
          </h3>
        }
        @if (picked()) {
          <span class="text-ui-xs text-et-surface-text-muted" data-picked>gewählt</span>
        } @else if (pickable() && direction().entry) {
          <button (click)="choose.emit()" et-button type="button" size="sm" variant="outline" color="surface">
            {{ pickLabel() }}
          </button>
        }
        @if (notable() && renderable() && !noteOpen()) {
          <button (click)="startNote()" et-button type="button" size="sm" variant="outline" color="surface">
            {{ noteLabel() }}
          </button>
        }
      </div>
      @if (switchEntries().length) {
        <div class="flex flex-col gap-space-1" data-switches>
          @for (toggle of switchEntries(); track toggle.key) {
            <div
              [attr.aria-label]="toggle.key"
              [attr.data-switch]="toggle.key"
              class="flex flex-wrap items-center gap-space-1"
              role="group"
            >
              <span class="min-w-16 text-ui-xs text-et-surface-text-muted">{{ toggle.key }}</span>
              @if (toggle.options.length > MAX_SWITCH_CHIPS) {
                <div class="w-60 max-w-full">
                  <et-form-field size="sm">
                    <et-select
                      [value]="pickedSwitchIndex(toggle)"
                      [aria-label]="toggle.key"
                      [attr.data-switch-select]="toggle.key"
                      (valueChange)="flipIndex(toggle, $event)"
                    >
                      @for (option of toggle.options; track $index) {
                        <et-select-option [value]="$index" [label]="option.label">{{ option.label }}</et-select-option>
                      }
                    </et-select>
                  </et-form-field>
                </div>
              } @else {
                @for (option of toggle.options; track $index) {
                  <button
                    [pressed]="switchValues()[toggle.key] === option.value"
                    (click)="flip(toggle.key, option.value)"
                    et-button
                    type="button"
                    size="sm"
                    variant="outline"
                    color="surface"
                    pressedColor="brand"
                  >
                    {{ option.label }}
                  </button>
                }
              }
            </div>
          }
        </div>
      }
      @if (switchFailures().length) {
        <ul
          class="m-0 flex max-w-2xl list-none flex-col gap-space-1 p-0 text-ui-xs text-et-surface-text-muted"
          data-switch-failures
        >
          @for (failure of switchFailures(); track $index) {
            <li>Schalter {{ failure }}</li>
          }
        </ul>
      }
    </div>
    <div
      #screen
      [class.hidden]="examplesOnly()"
      [class.overflow-clip]="cropPending() || (fits() && (scaledView()?.scale ?? 1) < 1)"
      [style.visibility]="cropPending() ? 'hidden' : null"
      [style.width.px]="scaledView()?.outerWidth"
      [style.height.px]="cropPending() ? 0 : scaledView()?.outerHeight"
      [style.max-height.px]="screenHeight() ?? maxHeight()"
      [style.overflow-y]="screenHeight() || maxHeight() ? 'auto' : null"
      [style.scrollbar-width]="screenHeight() || maxHeight() ? 'none' : null"
      class="self-start"
      data-cell-screen
    >
      <div
        [style.padding.px]="cropBox() && !cropTarget() ? CROP_MARGIN : null"
        [style.background-color]="cropBox() ? cropSource()?.backdrop : null"
        [style.scale]="scaledView()?.scale"
        [class.origin-top-left]="scaledView()"
        class="w-max"
      >
        <div
          [class.overflow-clip]="cropBox()"
          [style.width.px]="cropBox()?.width"
          [style.height.px]="cropBox()?.height"
          [attr.data-part-crop]="cropBox() ? '' : null"
        >
          <div
            #frame
            [style.translate]="cropBox() ? -cropBox()!.left + 'px ' + -cropBox()!.top + 'px' : null"
            [attr.data-sk-sdk]="usesProductSdk() ? 'product' : null"
            [attr.data-sk-sketch]="sketchKey()"
            [class.w-fit]="shownFrameWidth() === null"
            [style.container-type]="shownFrameWidth() === null ? null : 'inline-size'"
            [style.width.px]="shownFrameWidth()"
            [style.min-height.px]="frameHeight()"
            [style.visibility]="themesPending() ? 'hidden' : null"
            class="relative contain-layout self-start bg-et-surface-background"
            data-sk-frame
          >
            @if (!renderable()) {
              <p class="m-0 w-60 p-space-3 text-ui-sm text-et-surface-text-muted">old format, not renderable</p>
            } @else {
              @if (loaded() || drawing()) {
                <div
                  #themeScope
                  [attr.data-et-force]="fixedInteraction()"
                  class="min-h-[inherit] overflow-clip contain-paint isolate bg-[var(--et-surface-background-solid,var(--et-surface-background))] text-[color:var(--et-surface-color-solid,var(--et-surface-text))]"
                  data-direction-root
                ></div>
              } @else if (!failed() && component.isLoading()) {
                <p class="m-0 w-60 p-space-3 text-ui-sm text-et-surface-text-muted" data-cell-loading>Lädt …</p>
              }
            }
            @for (point of points(); track $index) {
              <span
                [style.left.px]="point.x"
                [style.top.px]="point.y"
                class="pointer-events-none absolute size-space-2 -translate-1/2 rounded-full bg-et-tone-fill shadow-[0_0_0_2px_var(--et-surface-background)]"
                data-note-point
              ></span>
            }
            @for (item of outlinedFacts(); track $index) {
              <span
                [style.left.px]="item.x"
                [style.top.px]="item.y"
                [style.width.px]="item.width"
                [style.height.px]="item.height"
                class="pointer-events-none absolute shadow-[0_0_0_1px_var(--et-tone-fill)]"
                data-clipped-outline
              ></span>
              @for (edge of item.cutEdges; track edge.side) {
                <span
                  [style.left.px]="edge.side === 'left' || edge.side === 'right' ? edge.x - CUT_EDGE_WIDTH / 2 : edge.x"
                  [style.top.px]="edge.side === 'top' || edge.side === 'bottom' ? edge.y - CUT_EDGE_WIDTH / 2 : edge.y"
                  [style.width.px]="edge.side === 'top' || edge.side === 'bottom' ? edge.length : CUT_EDGE_WIDTH"
                  [style.height.px]="edge.side === 'top' || edge.side === 'bottom' ? CUT_EDGE_WIDTH : edge.length"
                  [attr.data-cut-edge]="edge.side"
                  class="pointer-events-none absolute bg-et-tone-fill shadow-[0_0_0_1px_var(--et-surface-background)]"
                ></span>
              }
            }
            @if (markOwnPart() && ownPart().length) {
              @if (!crop()) {
                <svg class="pointer-events-none absolute inset-0 size-full" aria-hidden="true" data-own-part-dim>
                  <path [attr.d]="ownPartDim()" class="fill-et-surface-background opacity-70" fill-rule="evenodd" />
                </svg>
              }
              @for (box of ownPart(); track $index) {
                <span
                  [style.left.px]="box.x"
                  [style.top.px]="box.y"
                  [style.width.px]="box.width"
                  [style.height.px]="box.height"
                  [class.shadow-[0_0_0_2px_var(--et-tone-fill)]]="!crop()"
                  [class.shadow-[inset_0_0_0_2px_var(--et-tone-fill)]]="crop()"
                  class="pointer-events-none absolute"
                  data-own-part
                ></span>
              }
            }
            @if (frameHeight() && !crop()) {
              <span
                [style.top.px]="frameHeight()"
                class="pointer-events-none absolute inset-x-0 border-t border-dashed border-et-tone-fill"
                data-screen-end
              >
                <span
                  class="absolute end-space-1 top-space-1 rounded-control-sm bg-et-surface-background px-space-1 text-ui-xs text-et-surface-text-muted"
                  data-screen-end-label
                  >Bildschirmende {{ frameHeight() }} px</span
                >
              </span>
            }
            <span
              class="pointer-events-none absolute inset-0 shadow-[0_0_0_0.1rem_var(--et-surface-border)]"
              data-frame-border
            ></span>
            @if (placing()) {
              <button
                (click)="place($event)"
                class="absolute inset-0 size-full cursor-crosshair p-0"
                aria-label="Stelle für die Notiz markieren"
                data-note-place
                et-button
                type="button"
                variant="transparent"
                color="surface"
              ></button>
            }
          </div>
        </div>
      </div>
    </div>
    @if (
      direction().description ||
      direction().cost ||
      direction().drawnProblems?.length ||
      blank() ||
      failedOverGood() ||
      stepOutside()
    ) {
      <div class="flex flex-col gap-space-1 text-ui-xs text-et-surface-text-muted contain-inline-size">
        @if (direction().description; as description) {
          <p class="m-0" data-direction-description>{{ description }}</p>
        }
        @if (direction().cost; as cost) {
          <p class="m-0" data-direction-cost>Aufwand: {{ cost }}</p>
        }
        @for (problem of direction().drawnProblems ?? []; track problem) {
          <p class="m-0 w-fit text-et-tone-fill" role="status" data-direction-drawn-problem>
            Zeichenfehler: {{ problem }}
          </p>
        }
        @if (failedOverGood()) {
          <p
            [attr.data-direction-progress]="drawingStep() && !missingImport() ? '' : null"
            class="m-0 w-fit"
            role="status"
            data-direction-failed
          >
            {{ failureNote() }}
          </p>
        } @else if (stepOutside()) {
          <p
            [attr.role]="missingImport() ? 'alert' : 'status'"
            [attr.data-direction-progress]="drawingStep() && !missingImport() ? '' : null"
            class="m-0 w-fit"
            data-direction-failed
          >
            {{ failureNote() }}
          </p>
        } @else if (blank()) {
          @if (drawingStep(); as step) {
            <p class="m-0 w-fit" role="status" data-direction-progress>{{ step }}</p>
          } @else {
            <p class="m-0 w-fit text-et-tone-fill" role="status" data-direction-blank>
              Leer: die Richtung rendert nichts.
            </p>
          }
        }
      </div>
    }
    @if (boardDirection(); as board) {
      @if (board.kind !== 'type') {
        <et-foundation-board [direction]="board" [hideRadius]="radiusIsOwned()" />
      }
    }
    @if (foundationExample(); as example) {
      <et-foundation-example [direction]="example" />
    }
    @if (boardDirection(); as board) {
      @if (board.kind === 'type') {
        <et-foundation-board [direction]="board" />
      }
    }
    @if (notable() && renderable()) {
      <et-note-box
        [(open)]="noteOpen"
        [notes]="notes()"
        [hint]="
          point() ? 'Die Notiz gilt der markierten Stelle.' : 'Ein Klick in die Zeichnung heftet sie an eine Stelle.'
        "
        [label]="noteLabel()"
        (save)="saveNote($event)"
        (dismiss)="stopPlacing()"
        externalTrigger
      />
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    FORM_FIELD_IMPORTS,
    SELECT_IMPORTS,
    FoundationBoardComponent,
    FoundationExampleComponent,
    NoteBoxComponent,
  ],
  host: {
    class:
      'flex shrink-0 flex-col gap-space-5 [contain:paint] rounded-control-md p-space-3 data-selected:shadow-[0_0_0_2px_var(--et-tone-fill)]',
    '[attr.data-selected]': 'picked() ? "" : null',
    '[attr.data-direction]': 'direction().key',
    '[attr.data-layout-measured]': 'measuredLayout() ? "" : null',
  },
})
export class DirectionCellComponent {
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private parentInjector = inject(Injector);
  private environmentInjector = inject(EnvironmentInjector);
  private appRef = inject(ApplicationRef);
  private renderer = injectRenderer();
  private scopeSheets = inject(ScopeSheets);
  private directionSteps = inject(DirectionSteps, { optional: true });
  private failedModules = inject(FailedModuleWatch);

  public direction = input.required<DirectionSummary>();
  public sketchKey = input.required<string>();
  public foundationPart = input<string | null>(null);
  public label = input<string | null>(null);
  public pickable = input(false);
  public picked = input(false);
  public pickLabel = input('Auswählen');
  public notable = input(false, { transform: booleanAttribute });
  public notes = input<NoteSummary[]>([]);
  /** Renders this one switch case, without switches; values the component has no input for are left out. */
  public fixedValues = input<SwitchValues | null>(null);
  public fixedTheme = input<PartTheme | null>(null);
  public fixedInteraction = input<string | null>(null);
  public drawing = input<PartCaseDrawing | null>(null);
  public noteLabel = input('Notiz zur Richtung');
  /** Applies the switches to every instance of the direction's components in the cell, not only to its root. */
  public everyInstance = input(false, { transform: booleanAttribute });
  /** The export rendered instead of the default one; ignored when the direction renders inside a host. */
  public piece = input<string | null>(null);
  /** Draws the direction in a container this wide, for its `@container` rules; null fits the frame to the drawing. */
  public frameWidth = input<number | null>(null);
  public fitToRow = input(false, { transform: booleanAttribute });
  /** With `fitToRow`: how many cells split the row width, each scaled to its equal share. */
  public rowShare = input(1);
  /** Scales the drawing down to the width left from the cell's own start to the stage end. */
  public fitToStage = input(false, { transform: booleanAttribute });
  /** The screen height of the width: the frame is at least this tall and a dashed line marks the screen end. */
  public frameHeight = input<number | null>(null);
  /** Caps the cell's shown height in px; a taller drawing scrolls inside it. */
  public maxHeight = input<number | null>(null);
  public headless = input(false, { transform: booleanAttribute });
  /** Marks the direction inside its host and shows only its slot with a margin, not the whole host. */
  public crop = input(false, { transform: booleanAttribute });
  public markOwnPart = input(true);
  /** Shows only the drawing child at this path, unscaled when it fits, with a margin; wins over `crop`. */
  public cropTarget = input<readonly number[] | null>(null);
  public discarded = input<{ name: string }[]>([]);
  /** Switch values a parent row sets for several cells at once; the cell then shows no switches of its own. */
  public sharedValues = input<SwitchValues | null>(null);
  /** Reports the width the frame takes on `intrinsicWidth` while it has no `frameWidth`; 0 when nothing renders. */
  public reportsWidth = input(false, { transform: booleanAttribute });
  /** The least width of a free frame around a size-contained drawing, and of a fitted one that clips or holds a modal. */
  public fluidMinWidth = input<number | null>(null);
  /** The width `intrinsicWidth` starts from instead of the fitted width, e.g. the part's declared case width. */
  public leastWidth = input<number | null>(null);
  /** Grows the reported `intrinsicWidth` until no content is cut, up to this width. */
  public uncutMaxWidth = input<number | null>(null);

  public choose = output();
  /** The width, in the frame's own px, of the widest instance of the part a cropped cell measured. */
  public slotWidth = output<number>();
  /** With `fitToRow` or `fitToStage` and no `frameWidth`: the unscaled width the drawing takes, on every change. */
  public naturalWidth = output<number>();
  /** Whether the drawn part sets `container-type`, so its `@container` rules answer to the frame width. */
  public containerQuery = output<boolean>();
  public intrinsicWidth = output<number>();
  /** The height in px the cell shows its drawing at, scaled, on every change. */
  public shownHeight = output<number>();
  /** A cropped cell rendered its host but found no own part in it, e.g. behind an `@if` that is off. */
  public partHidden = output<void>();
  public note = output<DirectionNote>();
  /** The cell's switches and current values, while `sharedValues` is set. */
  public switchesShown = output<{ switches: DirectionSwitches; values: SwitchValues }>();

  private themeScope = viewChild<ElementRef<HTMLElement>>('themeScope');
  private frame = viewChild<ElementRef<HTMLElement>>('frame');
  private screen = viewChild<ElementRef<HTMLElement>>('screen');
  private exampleHost = viewChild(FoundationExampleComponent, { read: ElementRef<HTMLElement> });
  private scopeResizes = signal(0);
  private renderedRoot = signal<HTMLElement | null>(null);
  private containedWidth = signal<number | null>(null);
  protected shownFrameWidth = computed(() => this.frameWidth() ?? this.containedWidth());
  private scopeMutations = signalElementMutations(this.themeScope, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });

  protected placing = signal(false);
  protected noteOpen = signal(false);
  protected point = signal<NotePoint | null>(null);
  private renderError = signal<string | null>(null);
  private partName = computed(() => partOfSketch(this.sketchKey().split('/')[1] ?? ''));
  protected blank = signal(false);
  private layout = signal<LayoutFact[]>([]);
  protected ownPart = signal<OwnPartBox[]>([]);
  private ownPartMeasured = signal(false);
  protected ownPartDim = computed(() => dimPathOf(this.ownPart()));
  protected readonly CUT_EDGE_WIDTH = CUT_EDGE_WIDTH;
  private stageWidth = signal<number | null>(null);
  private measuredFrameSize = signal<ResizeObserverSize | null>(null);
  protected fits = computed(() => this.fitToRow() || this.fitToStage());
  protected readonly CROP_MARGIN = CROP_MARGIN;
  private targetBox = signal<OwnPartBox | null>(null);
  protected cropSource = computed(() => {
    const target = this.targetBox();
    if (this.cropTarget())
      return (
        target && {
          ...target,
          x: target.x - CROP_MARGIN,
          y: target.y - CROP_MARGIN,
          width: target.width + 2 * CROP_MARGIN,
          height: target.height + 2 * CROP_MARGIN,
        }
      );

    return this.crop() ? (this.ownPart()[0] ?? null) : null;
  });
  protected cropBox = computed(() => {
    const source = this.cropSource();

    return source ? cropBoxOf([source]) : null;
  });
  private shownLayout = computed(() => insideCropOf(this.layout(), this.cropBox()));
  protected outlinedFacts = computed(() => this.shownLayout().filter((fact) => fact.kind === 'cut'));
  protected scaledView = computed(() => {
    const box = this.cropBox();
    const frame = this.measuredFrameSize();
    const padding = this.cropTarget() ? 0 : 2 * CROP_MARGIN;
    const width = box ? box.width + padding : frame?.inlineSize;
    const height = box ? box.height + padding : frame?.blockSize;
    if (!width || height === undefined) return null;

    const stage = this.stageWidth() ?? width;
    const scale = !this.fitToRow() && stage < MIN_STAGE_FIT ? 1 : fitScaleOf(stage, width);
    if (!box && (!this.fits() || scale === 1)) return null;

    return { scale, outerWidth: width * scale, outerHeight: height * scale };
  });
  private scrolledTo: string | null = null;
  protected readonly MAX_SWITCH_CHIPS = MAX_SWITCH_CHIPS;
  protected switchFailures = signal<string[]>([]);
  protected measuredLayout = signal(false);
  private reportedLayout: string | null = null;
  private reportedContainerQuery: boolean | null = null;
  private reportedSwitchFailures = false;
  private changedAt = signal(0);
  private entry = computed(() => this.direction().entry);
  private host = computed(() => this.direction().host ?? null, {
    equal: (a, b) => a?.entry === b?.entry && a?.query === b?.query && a?.parent === b?.parent,
  });
  protected screenHeight = computed(() => {
    const height = this.host()?.parent && !this.crop() ? this.frameHeight() : null;

    return height ? height * (this.scaledView()?.scale ?? 1) : null;
  });
  private mergedAt = computed(() => timeOf(this.direction().changedAt));
  private productThemes = computed(() => this.direction().themes, { equal: sameEntries });
  private iconOverrides = computed(() => this.direction().iconOverrides ?? [], {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  protected points = computed(() => {
    const placed = this.point();
    const saved = this.notes().flatMap((note) => (note.point ? [note.point] : []));

    return placed ? [...saved, placed] : saved;
  });

  protected renderable = computed(() => !!this.entry() || !!this.drawing());

  protected usesProductSdk = computed(() => {
    const entry = this.entry() ?? this.drawing()?.entry;
    const { workspaceRoot, projectRoot } = STUDIO_V2_SDK_SCOPE;

    return !!entry && workspaceRoot !== `${projectRoot}/` && resolvesProductSdk(entry, STUDIO_V2_SDK_SCOPE);
  });
  private drawingThemes = resource({
    params: () => (this.drawing() ? this.productThemes() : undefined),
    loader: ({ params }) => loadCellThemes(params),
  });
  private cellThemes = computed(() =>
    this.drawingThemes.hasValue() ? this.drawingThemes.value() : seenCellThemes(this.productThemes()),
  );
  protected component = resource({
    params: () => {
      const entry = this.entry();
      const changedAt = this.changedAt() || this.mergedAt();

      return entry
        ? {
            entry,
            host: this.host(),
            changedAt,
            productThemes: this.productThemes(),
            iconOverrides: this.iconOverrides(),
            everyInstance: this.everyInstance(),
            piece: this.piece(),
          }
        : undefined;
    },
    loader: ({ params }) =>
      loadDirection(params, this.parentInjector).then((loaded) =>
        nextRenderTurn().then(() => this.withShownHostState(loaded)),
      ),
  });

  protected missingImport = computed(() => {
    const error = this.component.error();
    const missing = this.discarded().map(({ name }) => name);

    return error && missing.length && FAILED_IMPORT.test(String(error))
      ? `Import ${missing.join(', ')} fehlt - der Agent zeichnet neu.`
      : null;
  });

  private missingModule = computed(() => {
    const error = this.component.error();

    return error && FAILED_IMPORT.test(String(error)) ? missingModuleNoteOf([...this.failedModules.missing()]) : null;
  });

  private loadError = computed(() => {
    const error = this.component.error();
    const missingModule = this.missingModule();

    return error ? (this.missingImport() ?? (missingModule ? `${missingModule} (${error})` : String(error))) : null;
  });

  protected failed = computed(() => !!this.loadError() || !!this.renderError());
  protected drawingStep = computed(() => this.directionSteps?.stepOf(this.sketchKey(), this.direction().key) ?? null);
  protected failedOverGood = computed(() => this.failed() && !!this.renderedRoot());
  protected stepOutside = computed(() => this.failed() && !this.renderedRoot());
  protected failureNote = computed(
    () =>
      this.missingImport() ??
      this.drawingStep() ??
      failureLineOf({ error: this.renderError(), renderedRoot: !!this.renderedRoot() }),
  );

  protected cropPending = computed(
    () => (this.crop() || !!this.cropTarget()) && !this.cropBox() && !this.loadError() && !this.renderError(),
  );

  protected loaded = linkedSignal({
    source: () => ({ entry: this.entry(), value: this.component.hasValue() ? this.component.value() : null }),
    computation: ({ entry, value }, previous?: { source: { entry: unknown }; value: LoadedDirection | null }) =>
      value ??
      (previous?.source.entry === entry &&
      (this.component.isLoading() || (!!this.component.error() && !this.missingImport()))
        ? previous.value
        : null),
  });

  // The theme rules sit in an implicit @scope, which matches only descendants of the scope root.
  private themeClasses = computed(() =>
    partThemeClasses(this.fixedTheme(), this.loaded()?.themes ?? this.cellThemes()),
  );

  protected themesPending = computed(
    () => !!this.drawing() && !this.loaded() && !this.cellThemes() && this.drawingThemes.isLoading(),
  );
  private foundationExampleKind = computed(() => {
    const part = this.foundationPart();

    return part ? foundationOf(part)?.example : null;
  });
  protected examplesOnly = computed(() => this.foundationExampleKind() === 'icons');
  private foundationBoard = signal<HTMLElement | null>(null);
  protected foundationExample = computed<FoundationDirectionExample | null>(
    () => {
      const kind = this.foundationExampleKind();
      if (!kind) return null;

      const board = this.foundationBoard();
      const loaded = this.loaded();

      if (loaded && kind === 'icons')
        return { kind, scale: {}, ownScale: {}, themes: loaded.themes, icons: loaded.icons };
      if (!board || !loaded) return null;

      this.scopeResizes();
      void this.direction().scale;
      const style = getComputedStyle(board);
      const scale: Record<string, string> = Object.fromEntries(
        FOUNDATION_EXAMPLE_VARS.map((name) => [name, style.getPropertyValue(name).trim()]).filter(([, value]) => value),
      );

      const ownPrefix = foundationOf(this.foundationPart() ?? '')?.ownVarPrefix;
      const ownScale = Object.fromEntries(
        Object.entries(scale).filter(([name]) => ownPrefix !== undefined && name.startsWith(ownPrefix)),
      );

      const typeScale =
        kind === 'type' ? typeScaleOf((loaded.ownType as { ɵcmp?: { styles?: string[] } }).ɵcmp?.styles ?? []) : null;

      return { kind, scale, ownScale, themes: loaded.themes, icons: loaded.icons, typeScale };
    },
    { equal: sameFoundationExample },
  );
  protected radiusIsOwned = computed(
    () => this.foundationPart() !== RADIUS_PART && !!this.directionSteps?.productHasPart(this.sketchKey(), RADIUS_PART),
  );
  protected boardDirection = computed<FoundationBoardDirection | null>(
    () => {
      const example = this.foundationExample();
      const loaded = this.loaded();
      const entry = this.entry();

      if (this.foundationPart() === LOGO_PART)
        return loaded && entry && !this.drawing() && !this.drawingStep() && !this.failed()
          ? { kind: 'logo', entry, themes: this.productThemes(), changedAt: this.direction().changedAt }
          : null;

      switch (example?.kind) {
        case 'colours':
          return {
            kind: 'colours',
            themes: example.themes as Extract<FoundationBoardDirection, { kind: 'colours' }>['themes'],
          };
        case 'scale': {
          const styles = (loaded?.ownType as { ɵcmp?: { styles?: string[] } } | undefined)?.ɵcmp?.styles ?? [];

          return Object.keys(example.ownScale).length
            ? {
                kind: 'scale',
                ownScale: example.ownScale,
                spacingFactors: spacingTokenFactorsOf(styles.join('\n')),
                themes: example.themes as Extract<FoundationBoardDirection, { kind: 'scale' }>['themes'],
                entry,
              }
            : null;
        }
        case 'type': {
          const fonts = Object.fromEntries(
            Object.entries(example.scale).filter(([name]) => name.startsWith('--et-font-family')),
          );

          return Object.keys(fonts).length ? { kind: 'type', fonts, typeScale: example.typeScale ?? null } : null;
        }
        default:
          return null;
      }
    },
    { equal: sameBoardDirection },
  );
  private switches = computed(() => this.loaded()?.switches ?? null);
  private keptFixedValues = computed(() => this.fixedValues(), { equal: sameSwitchValues });
  private switchSource = computed(() => ({
    loaded: this.loaded(),
    fixed: this.keptFixedValues(),
    interaction: this.fixedInteraction(),
    shared: this.sharedValues(),
  }));
  protected switchValues = linkedSignal({
    source: this.switchSource,
    computation: ({ loaded, fixed, interaction, shared }) => {
      const own = this.ownSwitchValuesOf({ loaded, fixed, interaction });
      const switches = loaded?.switches;
      if (!shared || !switches || loaded.switchTypes) return own;

      return {
        ...own,
        ...Object.fromEntries(Object.entries(shared).filter(([key, value]) => switches[key]?.includes(value))),
      };
    },
  });
  protected switchEntries = computed(() =>
    Object.entries(this.keptFixedValues() || this.sharedValues() ? {} : (this.switches() ?? {}))
      .filter(([, values]) => Array.isArray(values) && values.length >= 2)
      .map(([key, values]) => ({
        key,
        options: (values as unknown[]).map((value) => ({ value, label: switchValueLabelOf(value) })),
      })),
  );

  constructor() {
    forceRenderedStyles(inject(RendererFactory2));

    const document = inject(DOCUMENT);

    fromEvent(document.fonts, 'loadingdone')
      .pipe(
        tap(() => this.scopeResizes.update((count) => count + 1)),
        takeUntilDestroyed(),
      )
      .subscribe();

    toObservable(this.themeScope)
      .pipe(
        switchMap((scope) =>
          scope
            ? merge(
                fromEvent(scope.nativeElement, 'load', { capture: true }),
                fromEvent(scope.nativeElement, 'error', { capture: true }),
              )
            : EMPTY,
        ),
        tap(() => this.scopeResizes.update((count) => count + 1)),
        takeUntilDestroyed(),
      )
      .subscribe();

    onDirectionChange((folder, at) => {
      if ([this.entry(), this.host()?.entry].some((entry) => folderChangesEntry(folder, entry))) this.changedAt.set(at);
    });

    effect((onCleanup) => {
      const scope = this.themeScope()?.nativeElement;
      const loaded = this.loaded();

      const values = this.switchValues();
      const themeClasses = this.themeClasses();
      const exampleKind = this.foundationExampleKind();

      if (!scope || !loaded || this.examplesOnly()) return;

      const created = untracked(() => this.create(scope, { ...loaded, values }));
      for (const name of themeClasses) if (created) this.renderer.addClass(created.location.nativeElement, name);

      if (exampleKind && created) this.foundationBoard.set(created.location.nativeElement);
      this.renderedRoot.set(created?.location.nativeElement ?? null);

      onCleanup(() => {
        if (exampleKind) this.foundationBoard.set(null);
        this.renderedRoot.set(null);
        created?.destroy();
      });
    });

    effect(() => {
      this.scopeResizes();
      const scope = this.themeScope()?.nativeElement;
      const root = this.renderedRoot() ?? (this.drawing() && scope?.firstElementChild ? scope : null);
      const frame = this.frame()?.nativeElement;
      const free = this.frameWidth() === null;
      const width =
        root && frame && free
          ? sizeContainedWidthOf({ root, frame, renderer: this.renderer, fluidMinWidth: this.fluidMinWidth() })
          : null;
      const reportsWidth = this.reportsWidth();
      const least = this.leastWidth();
      const uncutMaxWidth = this.uncutMaxWidth();
      const fitted = (root: HTMLElement, frame: HTMLElement) => {
        const from =
          least ??
          width ??
          fitCaseWidthOf({ root, frame, renderer: this.renderer, fluidMinWidth: this.fluidMinWidth() });

        return uncutMaxWidth === null
          ? from
          : uncutWidthOf({ root, frame, from, to: uncutMaxWidth, renderer: this.renderer });
      };
      const intrinsic =
        reportsWidth && free
          ? root && frame
            ? // A framed cell reports no more, so a report before its images are in would lock the group frame too narrow.
              loadsImageIn(root)
              ? null
              : fitted(root, frame)
            : this.failed() || !this.renderable()
              ? 0
              : null
          : null;

      untracked(() => {
        this.containedWidth.set(width);
        if (intrinsic !== null) this.intrinsicWidth.emit(intrinsic);
      });
    });

    effect((onCleanup) => {
      const scope = this.themeScope()?.nativeElement;
      const scale = Object.entries(this.direction().scale ?? {});
      if (!scope) return;

      for (const [name, value] of scale) this.renderer.setCssProperty(scope, name, value);
      onCleanup(() => scale.forEach(([name]) => this.renderer.setCssProperty(scope, name, null)));
    });

    effect(() => {
      const screen = this.screen()?.nativeElement;
      const height = this.screenHeight();
      const boxes = this.ownPart();
      const key = `${this.entry()}|${this.host()?.query}`;
      if (!screen || !height || !boxes.length || !this.ownPartMeasured() || this.scrolledTo === key) return;

      this.scrolledTo = key;
      const top = Math.min(...boxes.map((box) => box.y)) * (this.scaledView()?.scale ?? 1);
      untracked(() => screen.scrollTo({ top: Math.max(0, top - SCREEN_PART_MARGIN) }));
    });

    effect(() => {
      const height = this.scaledView()?.outerHeight ?? this.measuredFrameSize()?.blockSize;
      if (height !== undefined) untracked(() => this.shownHeight.emit(Math.round(height)));
    });

    effect(() => {
      const width = this.crop() ? Math.max(0, ...this.ownPart().map((box) => box.width)) : 0;
      if (width) untracked(() => this.slotWidth.emit(Math.round(width)));
    });

    effect(() => {
      if (this.cropPending() && this.ownPartMeasured() && this.loaded()) untracked(() => this.partHidden.emit());
    });

    effect((onCleanup) => {
      const host = this.elementRef.nativeElement;
      const row = host.parentElement;
      const fitToRow = this.fitToRow();
      const rowShare = this.rowShare();
      const fits = this.fits();
      if ((!this.crop() && !fits) || !row) return;

      const scroller = scrollerOf(host);
      if (!scroller) return;

      const frame = fits ? this.frame()?.nativeElement : undefined;
      // eslint-disable-next-line ethlete/no-native-observers -- a single observer measures both the stage and the unscaled frame
      const observer = new ResizeObserver((entries) => {
        const left = widthLeftIn({ scroller, cell: host, start: fitToRow ? row : host });
        const share = fitToRow ? Math.max(1, rowShare) : 1;
        const hostStyle = getComputedStyle(host);
        const between =
          share > 1
            ? (parseFloat(getComputedStyle(row).columnGap) || 0) +
              parseFloat(hostStyle.paddingLeft) +
              parseFloat(hostStyle.paddingRight)
            : 0;
        this.stageWidth.set(Math.max(0, (left - between * (share - 1)) / share));
        const frameSize = entries.find(({ target }) => target === frame)?.borderBoxSize[0];
        if (!frameSize) return;

        this.measuredFrameSize.set(frameSize);
        if (untracked(this.frameWidth) === null) this.naturalWidth.emit(frameSize.inlineSize);
      });
      observer.observe(scroller);
      observer.observe(row);
      if (frame) observer.observe(frame);
      onCleanup(() => observer.disconnect());
    });

    effect((onCleanup) => {
      const scope = this.themeScope()?.nativeElement;
      if (!scope) return;

      const example = this.exampleHost()?.nativeElement;
      // eslint-disable-next-line ethlete/no-native-observers -- signalElementDimensions reads clientWidth per cell, which forces a full layout each and froze a 130-cell grid for ~77 s
      const observer = new ResizeObserver(() => this.scopeResizes.update((count) => count + 1));
      observer.observe(scope);
      if (example) observer.observe(example);
      onCleanup(() => observer.disconnect());
    });

    const ownPartSelector = computed(() => {
      const loaded = this.host()?.parent || this.crop() ? this.loaded() : null;

      return loaded?.switchTypes ? ownPartSelectorOf(loaded.switchTypes, loaded.ownIcons) : '';
    });

    const layoutTarget = computed(() => {
      const scope = this.themeScope()?.nativeElement;
      const frame = this.frame()?.nativeElement;
      this.scopeResizes();
      this.scopeMutations();

      return scope && frame && this.loaded()
        ? { scope, frame, ownPart: ownPartSelector(), example: this.exampleHost()?.nativeElement }
        : null;
    });

    toObservable(layoutTarget)
      .pipe(
        switchMap((target) =>
          target
            ? animationFrames().pipe(
                take(1),
                switchMap(() => settledLayoutFacts$(target.scope, target)),
                map((facts) => ({ target, facts })),
              )
            : of(null),
        ),
        tap((measured) => {
          if (!measured) {
            this.layout.set([]);
            this.measuredLayout.set(false);
            this.blank.set(false);

            return;
          }

          const { target, facts } = measured;
          this.layout.set(facts);
          this.measuredLayout.set(true);
          this.emitContainerQuery(setsContainerType(target.scope));
          this.blank.set(
            !this.renderError() && [target.scope, target.example].every((drawn) => !drawn || drawsNothing(drawn)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();

    effect((onCleanup) => {
      const scope = this.themeScope()?.nativeElement;
      const frame = this.frame()?.nativeElement;
      const selector = ownPartSelector();

      if (!scope || !frame || !selector)
        return untracked(() => {
          this.ownPart.set([]);
          this.ownPartMeasured.set(false);
        });

      this.scopeResizes();
      this.scopeMutations();

      const request = requestAnimationFrame(() => {
        const boxes = ownPartBoxesOf({ root: scope, frame }, selector);

        if (!boxes.length && revealNextTab(scope)) return;

        this.ownPart.set(boxes);
        this.ownPartMeasured.set(true);
      });

      onCleanup(() => cancelAnimationFrame(request));
    });

    effect((onCleanup) => {
      const scope = this.themeScope()?.nativeElement;
      const frame = this.frame()?.nativeElement;
      const path = this.cropTarget();
      if (!scope || !frame || !path) return untracked(() => this.targetBox.set(null));

      this.scopeResizes();
      this.scopeMutations();

      const request = requestAnimationFrame(() => {
        const root = drawingChildrenOf(scope)[0];
        const target = root && caseTargetOf(root, path)?.target;
        this.targetBox.set(target ? elementBoxOf({ root: scope, frame, element: target }) : null);
      });

      onCleanup(() => cancelAnimationFrame(request));
    });

    effect(() => {
      const elements = this.layout().map(({ kind, label, colourTheme }) => ({ kind, label, colourTheme }));
      const sketchKey = this.sketchKey();
      const frameWidth = this.frameWidth();
      const values = this.keptFixedValues();
      const host = this.host();

      if (!this.measuredLayout()) return;

      untracked(() => {
        const layoutReport = layoutReportOf({
          sketchKey,
          direction: this.direction().key,
          frameWidth,
          elements,
          values,
          host,
        });

        if (!layoutReport) return;

        const report = JSON.stringify(layoutReport);

        if (report === this.reportedLayout) return;

        this.reportedLayout = report;
        void fetch('/api/layout', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: report,
        }).catch(() => undefined);
      });
    });

    effect(() => {
      const switches = this.switches();
      const values = this.switchValues();

      if (switches && this.sharedValues()) untracked(() => this.switchesShown.emit({ switches, values }));
    });

    const switchCheck = computed(() => {
      const loaded = this.loaded();

      if (!loaded) return null;

      return { loaded, switches: this.keptFixedValues() || this.crop() ? null : loaded.switches };
    });

    toObservable(switchCheck)
      .pipe(
        switchMap((check) =>
          check ? (check.switches ? this.switchFailuresOf$(check.loaded, check.switches) : of([])) : EMPTY,
        ),
        tap((failures) => this.switchFailures.set(failures)),
        takeUntilDestroyed(),
      )
      .subscribe();

    effect(() => {
      const [product, sketch] = this.sketchKey().split('/');
      const error = this.loadError() ?? this.renderError();
      const failures = [
        ...(error ? [loadFailureOf(error)] : []),
        ...this.switchFailures().map((failure) => `Schalter ${failure}`),
      ];

      if (!sketch || (this.host() && !this.host()?.parent)) return;

      untracked(() => {
        if (!failures.length && !this.reportedSwitchFailures) return;

        this.reportedSwitchFailures = failures.length > 0;
        void fetch('/api/switches', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ product, sketch, direction: this.direction().key, failures }),
        }).catch(() => undefined);
      });
    });

    effect((onCleanup) => {
      const scope = this.themeScope()?.nativeElement;
      const drawing = this.drawing();
      if (!scope || !drawing) return;

      const content = this.renderer.createElement('div');
      for (const name of this.themeClasses()) this.renderer.addClass(content, name);
      this.renderer.setProperty(content, 'innerHTML', drawing.body);
      this.renderer.appendChild(scope, content);
      onCleanup(() => this.renderer.removeChild(scope, content));
    });

    effect((onCleanup) => {
      const scope = this.themeScope()?.nativeElement;
      const drawing = this.drawing();
      const drawingThemes = this.cellThemes();
      const loaded = this.loaded();
      const themes = loaded ? loaded.themes : drawingThemes;
      const entry = loaded ? this.entry() : drawing?.entry;
      const rules = [
        themes ? directionThemeRules(withPickedColor(themes, this.fixedTheme()), entry) : '',
        sdkRulesOf(this.productThemes()),
        drawing?.styles ?? '',
      ].join('\n');

      if (!scope || !rules.trim()) return;

      const sheet = this.scopeSheets.share(rules);

      this.renderer.setAttribute(scope, SCOPE_SHEET_ATTRIBUTE, sheet.id);
      onCleanup(() => {
        this.renderer.removeAttribute(scope, SCOPE_SHEET_ATTRIBUTE);
        sheet.release();
      });
    });
  }

  protected place(event: MouseEvent) {
    if (!this.placing()) return;

    const element = (event.currentTarget as HTMLElement).parentElement as HTMLElement;
    const frame = element.getBoundingClientRect();
    const scale = frameScaleOf(element, frame);
    const keyboard = event.detail === 0;

    this.point.set({
      x: Math.round((keyboard ? frame.width / 2 : event.clientX - frame.left) / scale),
      y: Math.round((keyboard ? frame.height / 2 : event.clientY - frame.top) / scale),
    });
  }

  protected pickedSwitchIndex(toggle: { key: string; options: { value: unknown }[] }) {
    const index = toggle.options.findIndex(({ value }) => value === this.switchValues()[toggle.key]);

    return index === -1 ? null : index;
  }

  protected flipIndex(toggle: { key: string; options: { value: unknown }[] }, index: unknown) {
    const option = typeof index === 'number' ? toggle.options[index] : undefined;
    if (option) this.flip(toggle.key, option.value);
  }

  protected startNote() {
    this.noteOpen.set(true);
    this.placing.set(true);
  }

  protected saveNote(text: string) {
    this.note.emit({ text, point: this.point() });
  }

  protected flip(key: string, value: unknown) {
    this.switchValues.update((values) => ({ ...values, [key]: value }));
  }

  protected stopPlacing() {
    this.placing.set(false);
    this.point.set(null);
  }

  private emitContainerQuery(containerQuery: boolean) {
    if (containerQuery === this.reportedContainerQuery) return;

    this.reportedContainerQuery = containerQuery;
    this.containerQuery.emit(containerQuery);
  }

  private ownSwitchValuesOf({
    loaded,
    fixed,
    interaction,
  }: {
    loaded: LoadedDirection | null;
    fixed: SwitchValues | null;
    interaction: string | null;
  }) {
    const fixedValues: SwitchValues = { ...(interaction ? { interaction } : {}), ...fixed };

    if (loaded?.switchTypes && fixed) return fixedValues;
    if (loaded?.switchTypes && this.host()?.parent)
      return {
        ...startSwitchValuesOf(loaded.switches, this.inputDefaultsOf(loaded, loaded.ownType)),
      };
    if (loaded?.switchTypes) return this.host() ? {} : startSwitchValuesOf(loaded.switches, {});
    if (loaded && fixed)
      return {
        ...sampleStartOf(loaded.samples),
        ...inputsOnly(loaded.type, fixedValues),
        ...this.stateOf(loaded, fixedValues),
      };

    return loaded?.switches ? startSwitchValuesOf(loaded.switches, this.inputDefaultsOf(loaded)) : {};
  }

  private stateOf(loaded: LoadedDirection, values: SwitchValues): SwitchValues {
    return loaded.stateTarget && STATE_INPUT in values ? { [STATE_INPUT]: values[STATE_INPUT] } : {};
  }

  /** Renders every switch combination off-screen, one per task, so a sketch with many cells never blocks the page. */
  private switchFailuresOf$(loaded: LoadedDirection, switches: DirectionSwitches) {
    const problems = switchProblemsOf(
      { drawn: loaded.switchTypes ?? [loaded.type], others: loaded.ownTypes },
      loaded.stateTarget
        ? Object.fromEntries(Object.entries(switches).filter(([key]) => key !== STATE_INPUT))
        : switches,
    );

    if (problems.length) return of(problems);
    if (!Object.keys(switches).length) return of([]);

    return from(switchCombinationsOf(switches)).pipe(
      concatMap((values) => timer(0).pipe(map(() => this.switchFailureOf(loaded, values)))),
      reduce((failures, failure) => (failure ? [...failures, failure] : failures), [] as string[]),
    );
  }

  private switchFailureOf(loaded: LoadedDirection, values: SwitchValues) {
    try {
      const ref = this.instantiate(loaded, values);

      try {
        ref.changeDetectorRef.detectChanges();
      } finally {
        ref.destroy();
      }

      return null;
    } catch (error) {
      return `${switchLabelOf(values, sampleLabelOf)} wirft: ${this.renderErrorOf(error, loaded)}`;
    }
  }

  private renderErrorOf(error: unknown, loaded: LoadedDirection) {
    const entry = this.host()?.entry;
    const hostPart = entry ? hostPartOf(entry) : null;
    const own = (loaded.ownType as { ɵcmp?: { inputs?: Record<string, unknown> } } | undefined)?.ɵcmp?.inputs ?? {};

    return germanRenderErrorOf(
      error,
      this.partName(),
      hostPart
        ? {
            label: hostPart.direction ? `${hostPart.part} ${hostPart.direction}` : hostPart.part,
            part: hostPart.part,
            ownsInput: (input) => input in own,
          }
        : null,
    );
  }

  private inputDefaultsOf(loaded: LoadedDirection, type = loaded.type) {
    try {
      const ref = this.instantiate({ ...loaded, type }, {});

      try {
        return inputValuesOf(type, ref.instance);
      } finally {
        ref.destroy();
      }
    } catch {
      return {};
    }
  }

  private withShownHostState(loaded: LoadedDirection): LoadedDirection {
    const switchTypes = loaded.switchTypes;

    if (!switchTypes || !loaded.hostSwitches) return loaded;

    const selector = ownPartSelectorOf(switchTypes, []);
    const values = startSwitchValuesOf(loaded.switches, {});
    const shows = (state: SwitchValues) => {
      try {
        const ref = this.instantiate({ ...loaded, hostValues: { ...loaded.hostValues, ...state } }, values);

        try {
          ref.changeDetectorRef.detectChanges();

          return holdsOwnPart(ref.location.nativeElement, selector);
        } finally {
          ref.destroy();
        }
      } catch {
        return false;
      }
    };
    const state = shownHostStateOf({ own: loaded.switches, host: loaded.hostSwitches }, shows);

    return Object.keys(state).length ? { ...loaded, hostValues: { ...loaded.hostValues, ...state } } : loaded;
  }

  private instantiate(
    loaded: Pick<
      LoadedDirection,
      'type' | 'injector' | 'switchTypes' | 'stateTarget' | 'hostValues' | 'switches' | 'hostSwitches'
    >,
    values: SwitchValues,
  ) {
    const hostValues = {
      ...loaded.hostValues,
      ...drivenHostValuesOf({ own: loaded.switches, host: loaded.hostSwitches }, values),
    };
    const ref = createComponent(loaded.type, {
      environmentInjector: this.environmentInjector,
      elementInjector: loaded.switchTypes
        ? Injector.create({ providers: switchValueProviders(values, hostValues), parent: loaded.injector })
        : loaded.injector,
    });

    try {
      for (const [key, value] of Object.entries(loaded.switchTypes ? {} : inputsOnly(loaded.type, values)))
        if (!loaded.stateTarget || key !== STATE_INPUT) ref.setInput(key, value);
    } catch (error) {
      ref.destroy();
      throw error;
    }

    return ref;
  }

  private create(scope: HTMLElement, loaded: LoadedDirection & { values: SwitchValues }) {
    this.renderError.set(null);

    try {
      const ref = this.instantiate(loaded, loaded.values);

      this.renderer.appendChild(scope, ref.location.nativeElement);

      try {
        ref.changeDetectorRef.detectChanges();
      } catch (error) {
        this.renderer.removeChild(scope, ref.location.nativeElement);
        ref.destroy();
        throw error;
      }

      if (loaded.stateTarget)
        forceStateTarget(ref.location.nativeElement, {
          target: loaded.stateTarget,
          owners: loaded.stateOwners,
          state: loaded.values[STATE_INPUT],
          renderer: this.renderer.renderer,
        });
      if (this.fixedInteraction() || loaded.stateTarget) forceStyleElements(ref.location.nativeElement);
      this.appRef.attachView(ref.hostView);

      return ref;
    } catch (error) {
      this.renderError.set(this.renderErrorOf(error, loaded));

      return null;
    }
  }
}
