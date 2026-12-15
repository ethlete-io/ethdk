import { PlatformLocation } from '@angular/common';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  forwardRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { signalElementDimensions } from '@ethlete/core';
import { catchError, EMPTY, fromEvent, merge, take, tap, timer } from 'rxjs';
import { mergedFromOf } from './merged-from.mjs';
import { userWidthsOf } from './user-widths.mjs';
import { createActionGate } from './action-gate.mjs';
import { pendingUsesOf } from './pending-uses.mjs';
import { AxisGridComponent } from './axis-grid.component';
import { AxisPick, AxisWidth } from './axis-rows.mjs';
import { CaseKeeperComponent } from './change/case-keeper.component';
import { ChangeCasesComponent } from './change/change-cases.component';
import { DrawingSortListComponent } from './change/drawing-sort-list.component';
import { UserChangePair, UserChangePairsComponent } from './change/user-change-pairs.component';
import { FoundationBoardComponent, hasFoundationBoard } from './foundation-board.component';
import { IconBoardComponent, isIconFoundation } from './icon-board.component';
import { AssetBoardComponent } from './asset-board.component';
import { FoundationExampleComponent, foundationExampleKindsOf } from './foundation-example.component';
import { DirectionCellComponent } from './direction-cell.component';
import { ElementCellsComponent } from './element-cells.component';
import { DirectionGridComponent } from './direction-grid.component';
import { caseFrameWidthOf } from './case-frame.mjs';
import { checkWidthsOf } from './width-check.mjs';
import { FREE_COLUMN, narrowCheckColumnsOf, userRoundColumnsOf, widthColumnsOf } from './round-columns.mjs';
import { StudioLogoComponent } from './logo/studio-logo.component';
import { NoteOutcome } from './notes/note-outcome';
import { NoteBoxComponent } from './notes/note-box.component';
import { injectReloadAfterLoad } from './reload-after-load';
import { PartCaseNoteBody, PartCasesReply, PartCatalogueReply, PartTheme } from './part-cases.types';
import { PageViewComponent } from './page-view.component';
import { productSdkProblem } from './product-sdk';
import { PartMatrixComponent } from './part-matrix.component';
import { DirectionSteps, directionStepOf } from './progress/direction-steps';
import { ProgressLineComponent } from './progress/progress-line.component';
import { ScopeGridComponent } from './scope-grid.component';
import { ShellMainComponent } from './shell/shell-main.component';
import { DiscardDialogComponent } from './sketch/discard-dialog.component';
import { CellLinksComponent, LinkPage } from './cell-links.component';
import { cellPartOf } from './cell-links.mjs';
import { RADIUS_PART } from './foundations.mjs';
import { isPagePart } from '@ethlete/studio/page-paths';
import { SdkCheckoutsComponent } from './sdk/sdk-checkouts.component';
import { NewProductComponent } from './shell/new-product.component';
import {
  HeaderState,
  combinedRoundBlockOf,
  headerReasonsOf,
  mergeBlockOf,
  roundBlockOf,
} from './progress/blocked-reason.mjs';
import { DesignSummary, DirectionSummary, NotePoint, PartSummary, SketchSummary } from './sketch.types';
import { SketchTreeComponent, SketchTreeGroup } from './tree/sketch-tree.component';
import { TreeRowStatus } from './tree/tree-row-item.component';

const TREE_STATUS: Partial<Record<string, TreeRowStatus>> = {
  'in progress': 'in-progress',
  ready: 'ready',
  checking: 'checking',
};

const NO_WIDTHS: AxisWidth[] = [];
const keyOf = (sketch: SketchSummary) => sketch.product + '/' + sketch.id;

const isOldFormat = (sketch: SketchSummary) =>
  sketch.directions.length > 0 && sketch.directions.every((direction) => !direction.entry);

const treeLabelOf = (sketch: SketchSummary, sketches: SketchSummary[]) => {
  if (sketch.change?.title) return sketch.change.title;
  if (!sketch.target) return sketch.id;

  const shared = sketches.filter((other) => other.product === sketch.product && other.target === sketch.target);

  return shared.length > 1 ? sketch.id + ' · ' + sketch.target : sketch.target;
};

type TreeEntry = { sketch: SketchSummary; depth: number } | { part: PartSummary; depth: number };

const partNameOf = (target: string | null | undefined) => target?.split('@')[0] ?? null;

const changeSketchesOf = (sketches: SketchSummary[], parts: PartSummary[]) => {
  const merged = new Set(parts.map((part) => part.part));

  return new Map(
    sketches.flatMap((sketch) =>
      sketch.change && merged.has(sketch.change.part) ? [[sketch.change.part, sketch]] : [],
    ),
  );
};

const nestedOf = (sketches: SketchSummary[], parts: PartSummary[]): TreeEntry[] => {
  const merged = new Set(parts.map((part) => part.part));
  const changes = changeSketchesOf(sketches, parts);
  const shown = sketches.filter((sketch) => !sketch.change || changes.get(sketch.change.part) !== sketch);
  const ids = new Set(shown.map((sketch) => sketch.id));
  const partKeyOfChange = new Map([...changes].map(([part, sketch]) => [sketch.id, 'part:' + part]));
  const openOfPart = new Map(
    shown.flatMap((sketch) => {
      const name = partNameOf(sketch.target);

      return name && !merged.has(name) ? [[name, sketch.id]] : [];
    }),
  );
  const sketchParentOf = ({ parent }: SketchSummary) => {
    if (!parent) return null;
    if (parent.ofOpenSketch && ids.has(parent.sketch)) return parent.sketch;
    if (parent.ofOpenSketch && partKeyOfChange.has(parent.sketch)) return partKeyOfChange.get(parent.sketch) ?? null;

    return parent.target && merged.has(parent.target) ? 'part:' + parent.target : null;
  };
  const partParentOf = ({ part, parent }: PartSummary) => {
    if (!parent || parent === part) return null;
    if (merged.has(parent)) return 'part:' + parent;

    return openOfPart.get(parent) ?? null;
  };
  const childrenOf = (parent: string | null, depth: number): TreeEntry[] => [
    ...shown
      .filter((sketch) => sketchParentOf(sketch) === parent)
      .flatMap((sketch) => [{ sketch, depth }, ...childrenOf(sketch.id, depth + 1)]),
    ...parts
      .filter((part) => partParentOf(part) === parent)
      .flatMap((part) => [{ part, depth }, ...childrenOf('part:' + part.part, depth + 1)]),
  ];

  return childrenOf(null, 0);
};

const partKeyOf = (part: Pick<PartSummary, 'product' | 'part'>) => part.product + ':' + part.part;
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const isPage = (part: Pick<PartSummary, 'part'>) => part.part.startsWith('pages/');
const isElement = (part: Pick<PartSummary, 'part'>) => part.part.startsWith('elements/');
const isFoundation = (part: Pick<PartSummary, 'part'>) => part.part.startsWith('foundations/');
const widestOf = (widths: PartSummary['widths']) =>
  widths.length ? [widths.reduce((widest, width) => (width.width > widest.width ? width : widest))] : [];

/** The picked direction and each direction it was copied from, back to the first round. */
const pickedLineOf = (sketch: SketchSummary) => {
  const line: DirectionSummary[] = [];
  let key = sketch.picked;

  while (key && !line.some((direction) => direction.key === key)) {
    const direction = sketch.directions.find((entry) => entry.key === key);

    if (!direction) break;
    line.push(direction);
    key = direction.from ?? null;
  }

  return line;
};

const partDirectionOf = (part: PartSummary): DirectionSummary => ({
  key: part.variant ?? part.part,
  round: null,
  note: null,
  description: null,
  cost: null,
  entry: part.entry,
  revision: 0,
  themes: part.themes,
  themeUse: part.themeUse,
  scale: part.scale,
  iconOverrides: part.iconOverrides,
  changedAt: part.changedAt,
});

type ActionReply = { ok: boolean; reason?: string; hints?: string[] };

const EMPTY_PRODUCT_KEY = 'empty:';

const ASSETS_KEY = 'assets:';

type StudioDesign = Omit<DesignSummary, 'sketches'> & { sketches: StudioSketch[] };

type StudioSketch = SketchSummary & { rebuildUsers?: UserChangePair[] };

type NoteBody = { text: string; round?: string; direction?: string; point?: NotePoint | null; width?: string | null };

type PartUsersReply = Pick<PartSummary, 'product' | 'part'> & { users: string[]; uses?: string[] };

@Component({
  selector: 'et-studio-v2-root',
  template: `
    <et-shell-main
      [product]="product()"
      [products]="products()"
      [base]="baseOfProduct()"
      (productChange)="pickProduct($event)"
    >
      <et-studio-logo [busy]="design.isLoading()" shellMainStudio />
      <et-new-product (add)="productAdd($event)" shellMainRailEnd />
      <et-sdk-checkouts shellMainRailEnd />
      <et-sketch-tree [groups]="tree()" (activate)="select($event)" shellMainSide />
      <div
        #scroller
        class="@container box-border h-full w-[calc(100%-var(--st-shell-inset-left,0px))] ml-(--st-shell-inset-left) overflow-auto p-space-5"
      >
        <div #content class="w-max min-w-full">
          @if (PRODUCT_SDK_PROBLEM; as problem) {
            <p
              class="m-0 mb-space-4 max-w-prose text-ui-sm wrap-anywhere text-et-surface-text"
              role="alert"
              data-product-sdk-problem
            >
              {{ problem }}
            </p>
          }
          @if (selectedSketch(); as sketch) {
            <header
              #header
              [class.-mt-space-5]="!PRODUCT_SDK_PROBLEM"
              class="sticky -top-space-5 left-0 z-1 mb-space-4 flex w-[100cqw] flex-col gap-space-2 border-b border-et-surface-border bg-et-surface-background pt-space-5 pb-space-3"
            >
              <div class="flex flex-wrap items-center gap-x-space-3 gap-y-space-2">
                <h2
                  class="m-0 max-w-full font-ui-strong text-ui-lg wrap-anywhere text-et-surface-text"
                  data-sketch-title
                >
                  {{ sketch.change?.title ?? sketch.target ?? sketch.id }}
                </h2>
                @let widthPicks = widthPicksOf(sketch);
                @let reasons = headerReasons(sketch);
                @if (!sketch.change?.parts.length) {
                  <button
                    [disabled]="!!roundBlock(sketch)"
                    [attr.aria-describedby]="reasons.round ? 'round-reason' : null"
                    (click)="startRound(sketch)"
                    et-button
                    type="button"
                    size="sm"
                    variant="outline"
                    color="surface"
                  >
                    {{ widthPicks.length ? 'Aus den Wahlen eine Richtung' : 'Neue Runde' }}
                  </button>
                  @if (reasons.round; as reason) {
                    <p
                      [attr.data-reason]="reason.kind"
                      id="round-reason"
                      class="m-0 max-w-full text-ui-sm text-et-surface-text-muted"
                    >
                      {{ reason.text }}
                    </p>
                  }
                }
                @if (widthPicks.length) {
                  <p class="m-0 max-w-full text-ui-sm text-et-surface-text-muted" data-width-picks>
                    Wahl je Breite:
                    @for (entry of widthPicks; track entry.width) {
                      {{ entry.width }} {{ entry.key ?? '-' }}{{ $last ? '' : ',' }}
                    }
                  </p>
                }
                <button
                  [disabled]="!!mergeBlock(sketch)"
                  [attr.aria-describedby]="reasons.merge ? 'merge-reason' : null"
                  (click)="merge(sketch)"
                  et-button
                  type="button"
                  size="sm"
                >
                  Mergen
                </button>
                @if (reasons.merge; as reason) {
                  <p
                    [attr.data-reason]="reason.kind"
                    id="merge-reason"
                    class="m-0 max-w-full text-ui-sm text-et-surface-text-muted"
                  >
                    {{ reason.text }}
                  </p>
                }
                <et-discard-dialog
                  [name]="sketch.change?.title ?? sketch.target?.split('@')?.[0] ?? sketch.id"
                  [lastNote]="openRoundNotes()[sketch.product + '/' + sketch.id]?.trim() || sketch.lastNote"
                  (discard)="discard(sketch, $event)"
                />
                @if (reasons.info; as reason) {
                  <p [attr.data-reason]="reason.kind" class="m-0 max-w-full text-ui-sm text-et-surface-text-muted">
                    {{ reason.text }}
                  </p>
                }
                @if (sketch.adapted) {
                  <button (click)="markAdaptationSeen(sketch)" et-button type="button" size="sm" data-adaptation-seen>
                    Gesehen, wieder bereit
                  </button>
                }
              </div>
              @if (sketch.combined && !sketch.mode) {
                <div class="flex flex-wrap items-center gap-x-space-3 gap-y-space-2" data-combined>
                  <p class="m-0 text-ui-sm text-et-surface-text-muted">Kombiniert in {{ sketch.combined }}</p>
                  <button
                    (click)="chooseMode(sketch, 'work-out')"
                    et-button
                    type="button"
                    size="sm"
                    variant="outline"
                    color="surface"
                  >
                    So ausarbeiten
                  </button>
                  @let combinedBlock = combinedRoundBlock(sketch);
                  <button
                    [disabled]="!!combinedBlock"
                    [attr.aria-describedby]="combinedBlock ? 'combined-round-reason' : null"
                    (click)="startRound(sketch)"
                    et-button
                    type="button"
                    size="sm"
                    variant="outline"
                    color="surface"
                  >
                    Noch eine Runde
                  </button>
                  @if (combinedBlock; as reason) {
                    <p
                      [attr.data-reason]="reason.kind"
                      id="combined-round-reason"
                      class="m-0 max-w-full text-ui-sm text-et-surface-text-muted"
                    >
                      {{ reason.text }}
                    </p>
                  }
                </div>
              }
              @if (sketch.parent; as parent) {
                <div class="flex flex-wrap items-center gap-x-space-3 gap-y-space-2" data-parent>
                  <p class="m-0 text-ui-sm text-et-surface-text-muted">Teil von {{ parent.target ?? parent.sketch }}</p>
                  @if (!sketch.mode) {
                    @if (sketch.status !== 'ready') {
                      <button
                        (click)="chooseMode(sketch, 'work-out')"
                        et-button
                        type="button"
                        size="sm"
                        variant="outline"
                        color="surface"
                      >
                        So ausarbeiten
                      </button>
                    }
                    <button
                      (click)="chooseMode(sketch, 'three-directions')"
                      et-button
                      type="button"
                      size="sm"
                      variant="outline"
                      color="surface"
                    >
                      Erst 3 Richtungen
                    </button>
                  }
                </div>
              }
              @for (entry of sketch.discarded; track $index) {
                <p class="m-0 max-w-120 text-ui-xs text-et-surface-text-muted" data-discarded>
                  {{ entry.name }} verworfen: {{ entry.reason }}
                </p>
              }
              @if (sketch.change; as change) {
                <div class="flex flex-col gap-space-2" data-change>
                  @if (!change.title) {
                    <p class="m-0 text-ui-sm text-et-surface-text-muted">Änderung von {{ change.part }}</p>
                  }
                  @for (text of change.notes; track $index) {
                    <p class="m-0 max-w-120 text-ui-sm text-et-surface-text" data-change-note>{{ text }}</p>
                  }
                  @if (sketch.waitsFor; as waitsFor) {
                    <p class="m-0 flex items-center gap-space-2 text-ui-sm text-et-surface-text" data-waits-for>
                      Erst SDK:
                      <a
                        [href]="'#' + waitsFor.product + '/' + waitsFor.sketch"
                        (click)="$event.preventDefault(); select(waitsFor.product + '/' + waitsFor.sketch)"
                        class="text-et-surface-text underline"
                        data-waits-for-link
                      >
                        {{ sdkTagOf(waitsFor.sketch) }}
                      </a>
                    </p>
                  }
                  @if (!sketch.mode || sketch.wayOpen) {
                    <div class="flex flex-wrap items-center gap-x-space-3 gap-y-space-2" data-change-way>
                      @if (!sketch.wayOpen && sketch.status !== 'ready') {
                        <button
                          [disabled]="!!sketch.waitsFor"
                          (click)="chooseMode(sketch, 'work-out')"
                          et-button
                          type="button"
                          size="sm"
                          variant="outline"
                          color="surface"
                        >
                          So ausarbeiten
                        </button>
                      }
                      <button
                        (click)="chooseMode(sketch, 'three-directions')"
                        et-button
                        type="button"
                        size="sm"
                        variant="outline"
                        color="surface"
                      >
                        Erst 3 Richtungen
                      </button>
                    </div>
                  }
                </div>
              }
              @if (sketch.scope; as scope) {
                <p class="m-0 text-ui-sm text-et-surface-text-muted" data-scope>Fall {{ scope.caseId }}</p>
              }
              <et-progress-line [steps]="progressOf(sketch, reasons.merge?.kind === 'drawing')" />
              @if (refusal()) {
                <p class="m-0 text-ui-sm text-et-surface-text-muted" role="status" data-refusal>{{ refusal() }}</p>
              }
              @if (actionHint()) {
                <p class="m-0 text-ui-sm text-et-surface-text-muted" role="status" data-action-hint>
                  {{ actionHint() }}
                </p>
              }
            </header>
            @if (caseKeeperOf(sketch); as kept) {
              <et-case-keeper
                [product]="sketch.product"
                [sketch]="sketch.id"
                [status]="kept.status"
                [direction]="kept.direction"
                [widths]="kept.widths"
              />
            }
            @if (sketch.change) {
              <et-drawing-sort-list
                [product]="sketch.product"
                [sketch]="sketch.id"
                [merging]="sketch.status === 'ready'"
                class="mb-space-5"
              />
            }
            @let before = changeBefore(sketch);
            @let after = changeAfter(sketch);
            @let pairs = readyUserPairs();
            @if (sketch.status === 'ready' && (pairs.length || (before && after))) {
              <section class="mb-space-5 flex flex-col gap-space-5" data-change-ready>
                @if (before && after) {
                  <et-change-cases
                    [before]="before"
                    [after]="after"
                    [foundationPart]="sketch.mode === 'three-directions' ? null : sketch.target"
                    [sketchKey]="sketch.product + '/' + sketch.id"
                    [notes]="directionNotes(sketch, after.key)"
                    [drawings]="drawingSort()?.drawings()"
                    [widths]="containerWidthsOf(sketch)"
                    [productWidth]="widestProductWidthOf(sketch)"
                    [hugCases]="hugsCases(sketch)"
                    (note)="writeNote(sketch, { direction: after.key, text: $event.text, point: $event.point })"
                    (settle)="comparedKey.set($event)"
                  />
                  @let readyFan = axisFanOf(sketch);
                  @if (readyFan && !readyFan.scope) {
                    <et-axis-grid
                      [direction]="after"
                      [sketchKey]="sketch.product + '/' + sketch.id"
                      [widths]="readyFan.widths"
                      [axes]="sketch.axes"
                      (axesChange)="pickAxes(sketch, $event)"
                      data-ready-fan
                    />
                  }
                }
                @if (pairs.length) {
                  <et-user-change-pairs
                    [pairs]="pairs"
                    [product]="sketch.scope?.consumer?.product ?? sketch.product"
                    [sketchKey]="sketch.product + '/' + sketch.id"
                    [unchanged]="sketch.unchangedUsers"
                    [foundation]="!!sketch.target?.startsWith('foundations/')"
                  />
                }
              </section>
            }
            @let adapted = adaptedPairOf(sketch);
            @if (adapted) {
              <section #adaptedElement class="mb-space-5 flex flex-col gap-space-2" data-adapted>
                <div class="flex items-center gap-space-3">
                  <h3 class="m-0 text-ui-sm text-et-surface-text-muted">Basis geändert: vorher / nachher</h3>
                </div>
                <et-change-cases
                  [before]="adapted.before"
                  [after]="adapted.after"
                  [sketchKey]="sketch.product + '/' + sketch.id"
                  [drawings]="sketch.change ? drawingSort()?.drawings() : null"
                  [widths]="containerWidthsOf(sketch)"
                  [productWidth]="widestProductWidthOf(sketch)"
                  [hugCases]="hugsCases(sketch)"
                />
              </section>
            }
            @let review = pageReviewOf(sketch);
            @if (review) {
              <section class="mb-space-5 flex flex-col gap-space-2" data-page-review>
                <h3 class="m-0 text-ui-sm text-et-surface-text-muted">
                  Vor dem Merge: Richtung {{ review.key }} in jeder Breite
                </h3>
                <et-direction-grid
                  [directions]="[review]"
                  [columns]="reviewColumnsOf(sketch)"
                  [sketchKey]="sketch.product + '/' + sketch.id"
                  [notes]="sketchNotes(sketch)"
                  [picked]="review.key"
                  [freeDirection]="review.key"
                  (note)="
                    writeNote(sketch, {
                      direction: $event.key,
                      text: $event.note.text,
                      point: $event.note.point,
                      width: $event.width,
                    })
                  "
                />
              </section>
            }
            @for (round of sketch.rounds; track round.key; let last = $last) {
              @if (
                !(
                  last &&
                  (review || (before && after && sketch.status === 'ready' && sketch.mode !== 'three-directions'))
                )
              ) {
                <section #roundElement [attr.data-round]="round.key" class="mb-space-5 flex flex-col gap-space-2">
                  <div class="sticky left-0 flex w-fit max-w-[100cqw] flex-col gap-space-2">
                    <h3 class="m-0 text-ui-sm text-et-surface-text-muted">{{ round.title ?? round.key }}</h3>
                    <et-note-box
                      [notes]="roundNotes(sketch, round.key)"
                      (save)="writeNote(sketch, { round: round.key, text: $event })"
                      (draftChange)="openRoundNote(sketch, $event)"
                      class="max-w-120"
                      label="Notiz zur Runde"
                    />
                  </div>
                  @let skipped = unchosenDirections(sketch, round.key);
                  @let grid = roundGridOf(sketch, round.key);
                  @let fan = axisFanOf(sketch);
                  @if (fan) {
                    @for (direction of keptDirections(sketch, round.key); track direction.key) {
                      <et-axis-grid
                        [direction]="direction"
                        [sketchKey]="sketch.product + '/' + sketch.id"
                        [scope]="fan.scope"
                        [widths]="fan.widths"
                        [axes]="sketch.axes"
                        (axesChange)="pickAxes(sketch, $event)"
                      />
                    }
                  } @else if (sketch.scope; as scope) {
                    <et-scope-grid
                      [scope]="scope"
                      [directions]="roundDirections(sketch, round.key)"
                      [sketchKey]="sketch.product + '/' + sketch.id"
                      [picked]="sketch.picks[round.key] ?? null"
                      [pickable]="last"
                      (choose)="pick(sketch, $event)"
                    />
                  } @else if (grid) {
                    <et-direction-grid
                      [directions]="grid.directions"
                      [columns]="grid.columns"
                      [sketchKey]="sketch.product + '/' + sketch.id"
                      [notes]="sketchNotes(sketch)"
                      [picked]="sketch.picks[round.key] ?? null"
                      [widthPicks]="sketch.widthPicks"
                      [widthPickable]="
                        !sketch.change &&
                        !(sketch.mode === 'work-out' && sketch.picked) &&
                        !!sketch.target?.startsWith('pages/')
                      "
                      [freeDirection]="grid.free"
                      [productWidths]="sketch.productWidths"
                      [discarded]="sketch.discarded"
                      [pickable]="
                        last &&
                        (!sketch.change || sketch.mode === 'three-directions') &&
                        !(skipped.length && round.key === sketch.rounds[0]?.key)
                      "
                      (choose)="pick(sketch, $event)"
                      (chooseWidth)="pickWidth(sketch, $event)"
                      (note)="
                        writeNote(sketch, {
                          direction: $event.key,
                          text: $event.note.text,
                          point: $event.note.point,
                          width: $event.width,
                        })
                      "
                    />
                  } @else if (!(sketch.status === 'ready' && sketch.change?.parts.length && pairs.length)) {
                    @for (width of cellWidthsOf(sketch); track width?.name ?? '') {
                      <div
                        [class.max-w-[100cqw]]="width"
                        [class.mb-space-4]="width && !$last"
                        class="flex items-start gap-space-2"
                      >
                        @if (before && last) {
                          <et-direction-cell
                            [direction]="before"
                            [foundationPart]="sketch.target"
                            [sketchKey]="sketch.product + ':' + sketch.change?.part"
                            [frameWidth]="width?.width ?? null"
                            [fluidMinWidth]="leastFreeWidthOf(sketch)"
                            [attr.data-width]="width?.name ?? null"
                            [fitToRow]="!!width"
                            [rowShare]="
                              changeRowShareOf(sketch, { round: round.key, skipped, withBefore: !!(before && last) })
                            "
                            [label]="width ? 'vorher ' + width.name : 'vorher'"
                            data-change-before
                          />
                        }
                        @for (direction of sketch.directions; track direction.key) {
                          @if (direction.round === round.key && !skipped.includes(direction.key)) {
                            <div
                              [class.contents]="!containerViewOf(sketch, direction.key)"
                              class="flex min-w-0 flex-col gap-space-4"
                            >
                              <et-direction-cell
                                [direction]="direction"
                                [foundationPart]="sketch.target"
                                [frameWidth]="width?.width ?? ownFrameWidthOf(sketch)"
                                [fluidMinWidth]="leastFreeWidthOf(sketch)"
                                [attr.data-width]="width?.name ?? null"
                                [fitToRow]="!!width"
                                [rowShare]="
                                  changeRowShareOf(sketch, {
                                    round: round.key,
                                    skipped,
                                    withBefore: !!(before && last),
                                  })
                                "
                                [label]="
                                  before
                                    ? 'nachher ' + direction.key + (width ? ' ' + width.name : '')
                                    : changedPartOf(sketch, direction.key)
                                "
                                [sketchKey]="sketch.product + '/' + sketch.id"
                                [pickable]="
                                  last &&
                                  (!sketch.change || sketch.mode === 'three-directions') &&
                                  !(skipped.length && round.key === sketch.rounds[0]?.key)
                                "
                                [picked]="sketch.picks[round.key] === direction.key"
                                [notes]="directionNotes(sketch, direction.key)"
                                [discarded]="sketch.discarded"
                                (choose)="pick(sketch, direction.key)"
                                (note)="
                                  writeNote(sketch, {
                                    direction: direction.key,
                                    text: $event.text,
                                    point: $event.point,
                                    width: width?.name ?? null,
                                  })
                                "
                                (containerQuery)="
                                  recordContainerQuery(sketch, { direction: direction.key, set: $event })
                                "
                                notable
                              />
                              @if (!width && standsAlone(sketch)) {
                                @for (checkWidth of CHECK_WIDTHS_OF(sketch.productWidths); track checkWidth) {
                                  <et-direction-cell
                                    [direction]="direction"
                                    [foundationPart]="sketch.target"
                                    [frameWidth]="checkWidth"
                                    [attr.data-width]="'w' + checkWidth"
                                    [sketchKey]="sketch.product + '/' + sketch.id"
                                    [discarded]="sketch.discarded"
                                    [class]="
                                      containerViewOf(sketch, direction.key)
                                        ? 'block min-w-0'
                                        : 'pointer-events-none fixed top-0 left-0 opacity-0'
                                    "
                                    [label]="'Container ' + checkWidth + ' px'"
                                    [fixedValues]="containerViewOf(sketch, direction.key) ? {} : null"
                                    [headless]="!containerViewOf(sketch, direction.key)"
                                    [fitToStage]="containerViewOf(sketch, direction.key)"
                                    [attr.data-container-view]="containerViewOf(sketch, direction.key) ? '' : null"
                                    data-width-check
                                  />
                                }
                              }
                            </div>
                          }
                        }
                      </div>
                    }
                  }
                  @if (skipped.length) {
                    <details
                      #disclosure
                      [open]="skippedOpen().has(sketch.product + '/' + sketch.id + '/' + round.key)"
                      (toggle)="toggleSkipped(sketch.product + '/' + sketch.id + '/' + round.key, disclosure.open)"
                      class="text-ui-sm text-et-surface-text-muted"
                      data-unchosen
                    >
                      <summary>{{ skipped.join(', ') }} nicht gewählt</summary>
                      @if (skippedOpen().has(sketch.product + '/' + sketch.id + '/' + round.key)) {
                        <div class="flex items-start gap-space-2 pt-space-2">
                          @for (direction of sketch.directions; track direction.key) {
                            @if (direction.round === round.key && skipped.includes(direction.key)) {
                              <et-direction-cell
                                [direction]="direction"
                                [foundationPart]="sketch.target"
                                [sketchKey]="sketch.product + '/' + sketch.id"
                              />
                            }
                          }
                        </div>
                      }
                    </details>
                  }
                </section>
              }
            }
          } @else if (selectedPart(); as part) {
            <h2 class="m-0 mb-space-4 font-ui-strong text-ui-lg text-et-surface-text">{{ part.part }}</h2>
            <p class="m-0 mb-space-4 text-ui-sm text-et-surface-text-muted" data-merged>
              @if (part.inherited) {
                Geerbt vom SDK
              } @else {
                {{ MERGED_FROM_OF(part) }}
              }
            </p>
            @if (part.override; as override) {
              <section class="mb-space-4 flex max-w-2xl flex-col gap-space-2" data-sdk-diff>
                <p class="m-0 text-ui-sm text-et-surface-text-muted">
                  Überschreibt {{ override.className }} aus dem SDK: {{ override.reason }}
                </p>
                @if (override.diff === null) {
                  <p class="m-0 text-ui-xs text-et-surface-text-muted">Der Unterschied zum SDK ist nicht lesbar.</p>
                } @else if (override.diff.length) {
                  <pre
                    class="m-0 overflow-x-auto rounded-sm border border-et-surface-border p-space-3 font-mono text-ui-xs text-et-surface-text"
                  ><code>{{ override.diff.join('
') }}</code></pre>
                } @else {
                  <p class="m-0 text-ui-xs text-et-surface-text-muted">Kein Unterschied zum SDK.</p>
                }
              </section>
            }
            @if (part.deviations; as deviations) {
              <section class="mb-space-4 flex max-w-2xl flex-col gap-space-2" data-sdk-deviations>
                <p class="m-0 text-ui-sm text-et-surface-text-muted">Abweichung vom SDK</p>
                @for (deviation of deviations; track $index) {
                  <p class="m-0 text-ui-xs text-et-surface-text" data-sdk-deviation>
                    @if (deviation.kind === 'rule') {
                      <code>{{ deviation.selector }}</code
                      >: {{ deviation.properties.join(', ') }} ({{ deviation.file }})
                    } @else {
                      <code>{{ deviation.className }}</code> überschrieben in {{ deviation.part }}:
                      {{ deviation.reason }}
                    }
                  </p>
                }
              </section>
            }
            @if (part.sdk; as sdk) {
              <section class="mb-space-4 flex max-w-2xl flex-col gap-space-2" data-sdk-users>
                <p class="m-0 text-ui-sm text-et-surface-text-muted">
                  {{ sdk.className }} kommt vor in {{ sdk.users.length }}
                  {{ sdk.users.length === 1 ? 'Teil' : 'Teilen' }}:
                </p>
                <div class="flex flex-wrap gap-space-2">
                  @for (user of sdk.users; track user) {
                    <button
                      (click)="select(part.product + ':' + user)"
                      et-button
                      type="button"
                      size="sm"
                      variant="outline"
                      color="surface"
                      data-sdk-user
                    >
                      {{ user }}
                    </button>
                  }
                </div>
                <p class="m-0 text-ui-xs text-et-surface-text-muted" data-sdk-runtime>
                  Zur Laufzeit erzeugte Komponenten (Overlays, Benachrichtigungen) zählen hier nicht mit.
                </p>
              </section>
            }
            @for (entry of part.discarded; track $index) {
              <p class="m-0 mb-space-4 max-w-120 text-ui-xs text-et-surface-text-muted" data-discarded>
                {{ entry.name }} verworfen: {{ entry.reason }}
              </p>
            }
            @if (elementView(); as element) {
              <et-element-cells
                [cases]="element.cases"
                [direction]="element.direction"
                [cellKey]="element.part.product + ':' + element.part.part"
                (save)="element.cases && writeCaseNote(element.cases, $event)"
              />
            }
            @if (iconBoardPart(); as board) {
              <et-icon-board [part]="board" />
            }
            @if (partGridDirection(); as direction) {
              <et-axis-grid
                [direction]="direction"
                [sketchKey]="part.product + ':' + part.part"
                [widths]="partGridWidths()"
                [frame]="partGridFrame()"
                class="mb-space-4"
                data-part-grid
                partView
              />
            }
            @if (foundationBoardPart(); as board) {
              <et-foundation-board [part]="board" [hideRadius]="radiusIsOwned(board)" />
            }
            @if (foundationExamplePart(); as foundation) {
              <et-foundation-example [part]="foundation" />
            }
            @if (foundationBoardBelowExample(); as board) {
              <et-foundation-board [part]="board" [hideRadius]="radiusIsOwned(board)" />
            }
            @if (refusal()) {
              <p class="m-0 mb-space-4 text-ui-sm text-et-surface-text-muted" role="status" data-refusal>
                {{ refusal() }}
              </p>
            }
            @if (actionHint()) {
              <p class="m-0 mb-space-4 text-ui-sm text-et-surface-text-muted" role="status" data-action-hint>
                {{ actionHint() }}
              </p>
            }
            @if (pageView(); as view) {
              <et-page-view
                [page]="view.part.part"
                [direction]="view.direction"
                [cases]="view.cases"
                [productWidths]="view.part.widths"
                [uses]="view.uses"
                [pendingUses]="view.pending"
                (openSketch)="select($event)"
                (save)="view.cases && writeCaseNote(view.cases, $event)"
                (openPart)="select(view.part.product + ':' + $event)"
              />
            }
            @if (matrix(); as view) {
              <et-part-matrix
                [matrix]="view.data"
                [direction]="view.direction"
                [theme]="matrixTheme()"
                [productWidths]="partGridWidths()"
                (themeChange)="matrixTheme.set($event)"
                (save)="writeCaseNote(view.data, $event)"
              />
            }
            @if (partNotes(); as notes) {
              <div class="mb-space-4 flex max-w-120 flex-col gap-space-2" data-part-note>
                @if (changeOf(part); as change) {
                  <button
                    (click)="select(keyOf(change))"
                    class="self-start"
                    et-button
                    type="button"
                    size="sm"
                    variant="outline"
                    color="surface"
                    data-open-change
                  >
                    Änderung öffnen
                  </button>
                }
                <et-note-box
                  [notes]="notes"
                  [hint]="overrideHintOf(part)"
                  [emptyAllowed]="!!overrideHintOf(part)"
                  (save)="writePartNote(part, $event)"
                  label="Notiz zum Part"
                />
              </div>
            }
            @if (partUserList(); as users) {
              @if (users.length) {
                <section class="mb-space-4 flex flex-col gap-space-3" data-part-users>
                  <p class="m-0 text-ui-sm text-et-surface-text-muted">
                    Kommt vor in {{ users.length }} {{ users.length === 1 ? 'Teil' : 'Teilen' }}:
                  </p>
                  <div class="flex max-w-2xl flex-wrap gap-space-2">
                    @for (user of users; track user.key) {
                      <button
                        [attr.aria-pressed]="openedPartUser() === user.key"
                        (click)="openedPartUser.set(openedPartUser() === user.key ? null : user.key)"
                        et-button
                        type="button"
                        size="sm"
                        variant="outline"
                        color="surface"
                        data-part-user-open
                      >
                        {{ user.label }}
                      </button>
                    }
                  </div>
                  @for (user of users; track user.key) {
                    @if (openedPartUser() === user.key) {
                      @let column = user.columns[0];
                      <et-direction-cell
                        [attr.data-width]="column?.key ?? null"
                        [direction]="user.direction"
                        [sketchKey]="user.key"
                        [label]="column?.label ?? null"
                        [headless]="!column"
                        [frameWidth]="column?.width ?? null"
                        [frameHeight]="column?.height ?? null"
                        (partHidden)="hiddenPartUser.set(user.key)"
                        data-part-user
                        crop
                      />
                      @if (hiddenPartUser() === user.key) {
                        <p class="m-0 text-ui-sm text-et-surface-text-muted" role="status" data-part-user-hidden>
                          {{ user.label }} zeigt {{ part.part }} in seiner Grundform nicht, etwa hinter einem
                          ausgeschalteten &#64;if.
                        </p>
                      }
                    }
                  }
                </section>
              }
            }
          } @else if (assetsProduct(); as product) {
            <h2 class="m-0 mb-space-4 font-ui-strong text-ui-lg text-et-surface-text">assets</h2>
            <et-asset-board [product]="product" />
          } @else if (emptyProduct(); as product) {
            <section class="flex max-w-2xl flex-col gap-space-2" data-empty-product>
              <h2 class="m-0 font-ui-strong text-ui-lg text-et-surface-text">{{ product }} hat noch nichts</h2>
              <p class="m-0 text-ui-sm text-et-surface-text-muted">
                Erster Schritt: Sag dem Design-Agenten im Terminal, was du für {{ product }} bauen willst. Er beginnt
                mit der Typografie (foundations/typography); die Skizze erscheint dann hier links.
              </p>
            </section>
          } @else if (design.hasValue() && !products().length) {
            <section class="flex max-w-2xl flex-col gap-space-2" data-no-products>
              <h2 class="m-0 font-ui-strong text-ui-lg text-et-surface-text">Noch kein Produkt</h2>
              <p class="m-0 text-ui-sm text-et-surface-text-muted">
                Erster Schritt: Leg links mit + ein Produkt an (Name und Base). Danach sagst du dem Design-Agenten im
                Terminal, was er bauen soll; die Skizze erscheint dann hier links.
              </p>
            </section>
          } @else if (design.error()) {
            <p class="m-0 text-ui-sm text-et-surface-text-muted" role="alert" data-design-error>
              Studio kann die Entwürfe nicht laden. Läuft der Studio-Server noch?
            </p>
          }
        </div>
      </div>
      @for (checking of backgroundChecks(); track checking.key) {
        <et-case-keeper
          [product]="checking.sketch.product"
          [sketch]="checking.sketch.id"
          [status]="checking.kept.status"
          [direction]="checking.kept.direction"
          [widths]="checking.kept.widths"
        />
      }
    </et-shell-main>
    <et-cell-links [pages]="linkPages()" [cellPageOf]="cellPageOf" (open)="select($event)" />
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    FoundationBoardComponent,
    IconBoardComponent,
    AssetBoardComponent,
    FoundationExampleComponent,
    BUTTON_IMPORTS,
    CaseKeeperComponent,
    CellLinksComponent,
    ChangeCasesComponent,
    DrawingSortListComponent,
    UserChangePairsComponent,
    DirectionGridComponent,
    DirectionCellComponent,
    DiscardDialogComponent,
    ElementCellsComponent,
    SdkCheckoutsComponent,
    NewProductComponent,
    NoteBoxComponent,
    PageViewComponent,
    PartMatrixComponent,
    ProgressLineComponent,
    ScopeGridComponent,
    AxisGridComponent,
    ShellMainComponent,
    SketchTreeComponent,
    StudioLogoComponent,
  ],
  providers: [{ provide: DirectionSteps, useExisting: forwardRef(() => AppComponent) }],
  host: { class: 'flex h-dvh overflow-hidden' },
})
export class AppComponent implements DirectionSteps {
  private http = inject(HttpClient);
  private noteOutcome = inject(NoteOutcome);
  private destroyRef = inject(DestroyRef);

  private location = inject(PlatformLocation);
  protected drawingSort = viewChild(DrawingSortListComponent);
  private scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private header = viewChild<ElementRef<HTMLElement>>('header');
  private roundSections = viewChildren<ElementRef<HTMLElement>>('roundElement');
  private adaptedSection = viewChild<ElementRef<HTMLElement>>('adaptedElement');
  private content = viewChild<ElementRef<HTMLElement>>('content');
  protected readonly PRODUCT_SDK_PROBLEM = productSdkProblem;
  protected readonly MERGED_FROM_OF = mergedFromOf;
  protected readonly CHECK_WIDTHS_OF = checkWidthsOf;
  private contentSize = signalElementDimensions(this.content);
  private pendingRoundScroll = signal<{ key: string | null; minRounds: number } | null>({ key: null, minRounds: 0 });
  private followingRound = signal<'opened' | 'new-round' | null>(null);
  private containerQueries = signal<Record<string, boolean>>({});
  private initialQuery = new URLSearchParams(this.location.search);
  private sdkConsumer = signal(this.initialQuery.get('consumer'));
  protected matrixTheme = signal<Partial<PartTheme>>({
    surface: this.initialQuery.has('surface') ? this.initialQuery.get('surface') || null : undefined,
    color: this.initialQuery.has('color') ? this.initialQuery.get('color') || null : undefined,
  });
  private partCatalogue = httpResource<PartCatalogueReply>(() => '/api/part-catalogue');
  protected design = httpResource<StudioDesign>(() => '/api/design');
  private productBases = httpResource<{ bases: Record<string, 'sdk' | null> }>(() => '/api/product');
  private selectedKey = signal<string | null>(decodeURIComponent(this.location.hash.slice(1)) || null);
  private readonly gate = createActionGate();

  protected refusal = signal<string | null>(null);
  protected actionHint = signal<string | null>(null);
  protected comparedKey = signal<string | null>(null);
  protected skippedOpen = signal<ReadonlySet<string>>(new Set());
  protected openRoundNotes = signal<Readonly<Record<string, string>>>({});

  private sketches = computed(() => (this.design.value()?.sketches ?? []).filter((sketch) => !isOldFormat(sketch)));
  private designParts = computed(() => this.design.value()?.parts ?? []);
  private parts = computed(() => [...this.designParts(), ...(this.partCatalogue.value()?.parts ?? [])]);
  private consumers = computed(() => this.partCatalogue.value()?.consumers ?? []);

  protected products = computed(() => [
    ...new Set([
      ...(this.design.value()?.products ?? []),
      ...[...this.sketches(), ...this.parts()].map((entry) => entry.product),
    ]),
  ]);

  private shownKey = computed(() => {
    const key = this.selectedKey();
    if (
      key === null ||
      key.startsWith(EMPTY_PRODUCT_KEY) ||
      key.startsWith(ASSETS_KEY) ||
      !this.design.hasValue() ||
      this.partCatalogue.isLoading()
    )
      return key;

    const sketches = this.sketches();
    const parts = this.parts();
    if (sketches.some((sketch) => keyOf(sketch) === key) || parts.some((part) => partKeyOf(part) === key)) return key;

    const [product = ''] = key.split(/[/:]/);
    const id = key.slice(product.length + 1);
    const merged = parts.find((part) => part.product === product && part.part.replace('/', '-') === id);
    const next =
      merged ??
      sketches.find((sketch) => sketch.product === product) ??
      parts.find((part) => part.product === product) ??
      sketches[0] ??
      parts[0];

    if (!next) return key;

    return 'id' in next ? keyOf(next) : partKeyOf(next);
  });

  public selectedSketch = computed(() => {
    const key = this.shownKey();
    const sketches = this.sketches();

    if (key === null) return sketches[0] ?? null;

    return sketches.find((sketch) => keyOf(sketch) === key) ?? null;
  });

  protected backgroundChecks = computed(() => {
    const selected = this.selectedSketch();

    return this.sketches().flatMap((sketch) => {
      const kept = sketch !== selected && sketch.status === 'checking' ? this.caseKeeperOf(sketch) : null;

      return kept ? [{ key: keyOf(sketch), sketch, kept }] : [];
    });
  });

  protected readyUserPairs = computed(() => {
    const sketch = this.selectedSketch();
    if (sketch?.status !== 'ready') return [];
    if (sketch.scope) return sketch.rebuildUsers ?? [];
    if (sketch.change?.parts.length) return this.changedPartPairs(sketch);

    const after = this.changeAfter(sketch);

    return after && this.changeBefore(sketch) ? this.userChangePairs(sketch, after) : [];
  });

  protected linkPages = computed<LinkPage[]>(() => {
    const merged = this.parts()
      .filter((part) => isPagePart(part.part))
      .map((part) => ({ product: part.product, part: part.part, key: partKeyOf(part) }));
    const drawn = this.sketches().flatMap((sketch) => {
      const part = sketch.target ?? sketch.change?.part ?? null;
      const known = merged.some((entry) => entry.product === sketch.product && entry.part === part);

      return part && isPagePart(part) && !known ? [{ product: sketch.product, part, key: keyOf(sketch) }] : [];
    });

    return [...merged, ...drawn];
  });

  protected cellPageOf = (cellKey: string) => {
    const sketch = this.sketches().find((entry) => keyOf(entry) === cellKey);
    if (sketch) return isPagePart(sketch.target ?? sketch.change?.part ?? null) ? sketch.product : null;

    const product = this.products().find((name) => cellKey.startsWith(name + ':'));
    if (!product) return null;
    const known = this.parts()
      .filter((part) => part.product === product)
      .map((part) => part.part);

    return isPagePart(cellPartOf(cellKey, product, known)) ? product : null;
  };

  protected selectedPart = computed(() => this.parts().find((part) => partKeyOf(part) === this.shownKey()) ?? null, {
    equal: sameJson,
  });

  protected assetsProduct = computed(() => {
    const key = this.selectedKey();

    return key?.startsWith(ASSETS_KEY) ? key.slice(ASSETS_KEY.length) : null;
  });

  protected emptyProduct = computed(() => {
    if (this.selectedSketch() || this.selectedPart() || this.assetsProduct()) return null;
    const key = this.selectedKey();

    const product = key?.startsWith(EMPTY_PRODUCT_KEY) ? key.slice(EMPTY_PRODUCT_KEY.length) : this.products()[0];
    const hasWork =
      this.sketches().some((sketch) => sketch.product === product) ||
      this.parts().some((part) => part.product === product);

    return product && !hasWork ? product : null;
  });

  private partCasesUrl = computed(() => {
    const part = this.selectedPart();
    if (!part) return undefined;

    const consumers = this.consumers();
    const saved = this.sdkConsumer();
    const consumer =
      part.product === 'sdk' && consumers.length
        ? saved && consumers.includes(saved)
          ? saved
          : (consumers[0] ?? part.product)
        : part.product;
    const query = new URLSearchParams({ product: part.product, part: part.part, consumer });

    return `/api/part-cases?${query}`;
  });

  private partCases = httpResource<PartCasesReply | null>(() => this.partCasesUrl(), { equal: sameJson });

  private selectedPartCases = computed(() => {
    const part = this.selectedPart();
    const data = this.partCases.hasValue() ? this.partCases.value() : undefined;

    return data === null || (part && data && data.product === part.product && data.part === part.part)
      ? data
      : undefined;
  });

  protected matrix = computed(() => {
    const part = this.selectedPart();
    const data = this.selectedPartCases();

    return part && !isPage(part) && !isElement(part) && data?.cases.length
      ? { data, direction: partDirectionOf(part) }
      : null;
  });

  private casesKnown = computed(() => this.selectedPartCases() !== undefined || this.partCases.status() === 'error');

  protected partNotes = computed(() => {
    const part = this.selectedPart();
    if (!part || !this.designParts().some((row) => partKeyOf(row) === partKeyOf(part))) return null;

    const cellNotes = new Set(this.selectedPartCases()?.notes.map(({ note }) => note.id));

    return part.notes.filter(({ id }) => !cellNotes.has(id));
  });

  private partUsersUrl = computed(() => {
    const part = this.selectedPart();

    return part
      ? `/api/merged-part-users?product=${encodeURIComponent(part.product)}&part=${encodeURIComponent(part.part)}`
      : undefined;
  });

  private partUsers = httpResource<PartUsersReply>(() => this.partUsersUrl(), { equal: sameJson });

  private pageUses = computed(
    () => {
      const part = this.selectedPart();
      const reply = this.partUsers.hasValue() ? this.partUsers.value() : null;

      return part && reply?.product === part.product && reply.part === part.part ? (reply.uses ?? []) : [];
    },
    { equal: sameJson },
  );

  private pagePending = computed(
    () => {
      const part = this.selectedPart();

      return part ? pendingUsesOf(this.pageUses(), this.sketches(), part.product) : [];
    },
    { equal: sameJson },
  );

  protected pageView = computed(() => {
    const part = this.selectedPart();
    if (!part || !isPage(part) || !this.casesKnown()) return null;

    return {
      part,
      direction: partDirectionOf(part),
      cases: this.selectedPartCases() ?? null,
      uses: this.pageUses(),
      pending: this.pagePending(),
    };
  });

  private selectedPartUsers = computed(() => {
    const part = this.selectedPart();
    const reply = this.partUsers.hasValue() ? this.partUsers.value() : null;

    return reply && part && reply.product === part.product && reply.part === part.part ? reply.users : null;
  });

  protected elementView = computed(() => {
    const part = this.selectedPart();
    if (!part || !isElement(part) || !this.casesKnown()) return null;

    return { part, direction: partDirectionOf(part), cases: this.selectedPartCases() ?? null };
  });

  protected partUserList = computed(
    () => {
      const part = this.selectedPart();

      return part && !isPage(part) ? this.userPreviewsOf(part, this.selectedPartUsers() ?? []) : null;
    },
    { equal: sameJson },
  );

  protected openedPartUser = linkedSignal<string | null, string | null>({
    source: () => this.shownKey(),
    computation: () => null,
  });

  protected hiddenPartUser = linkedSignal<string | null, string | null>({
    source: () => this.openedPartUser(),
    computation: () => null,
  });

  private productWidths = computed(
    () => {
      const part = this.selectedPart();
      if (!part || part.widths.length) return part?.widths ?? [];

      return this.parts().find((row) => row.product === part.product && row.widths.length)?.widths ?? [];
    },
    { equal: sameJson },
  );

  protected partGridWidths = computed(() => {
    const part = this.selectedPart();

    return part && !isFoundation(part) ? this.productWidths() : [];
  });

  protected partGridFrame = computed(() => {
    const part = this.selectedPart();

    if (!part || !isFoundation(part)) return null;

    const widest = widestOf(this.productWidths())[0];
    if (widest) return widest;

    const width = Math.max(
      0,
      ...this.sketches()
        .filter((sketch) => sketch.product === part.product)
        .flatMap((sketch) => sketch.productWidths),
    );

    return width ? { name: 'w' + width, width } : null;
  });

  protected partGridDirection = computed(() => {
    const part = this.selectedPart();

    return part &&
      (!part.inherited || part.sdk) &&
      !isPage(part) &&
      !isElement(part) &&
      this.casesKnown() &&
      !this.matrix()
      ? partDirectionOf(part)
      : null;
  });

  private foundationBoardOf = computed(() => {
    const part = this.selectedPart();

    return part && hasFoundationBoard(part) ? part : null;
  });

  protected foundationBoardPart = computed(() => {
    const part = this.foundationBoardOf();

    return part && !foundationExampleKindsOf(part).includes('type') ? part : null;
  });

  protected foundationBoardBelowExample = computed(() => {
    const part = this.foundationBoardOf();

    return part && foundationExampleKindsOf(part).includes('type') ? part : null;
  });

  protected iconBoardPart = computed(() => {
    const part = this.selectedPart();

    return part && isIconFoundation(part) ? part : null;
  });

  protected foundationExamplePart = computed(() => {
    const part = this.selectedPart();

    return part && foundationExampleKindsOf(part).length ? part : null;
  });

  protected product = computed(
    () => (this.selectedSketch() ?? this.selectedPart())?.product ?? this.assetsProduct() ?? this.emptyProduct() ?? '',
  );

  protected tree = computed<SketchTreeGroup[]>(() =>
    this.products().map((product) => {
      const sketches = this.sketches().filter((sketch) => sketch.product === product);
      const parts = this.parts().filter((part) => part.product === product);
      const changes = changeSketchesOf(sketches, parts);

      return {
        label: product,
        items: [
          ...nestedOf(sketches, parts).map((entry) => {
            if ('sketch' in entry)
              return {
                key: keyOf(entry.sketch),
                label: treeLabelOf(entry.sketch, this.sketches()),
                status: TREE_STATUS[entry.sketch.status ?? ''],
                selected: entry.sketch === this.selectedSketch(),
                depth: entry.depth,
              };

            const change = changes.get(entry.part.part);

            return {
              key: change ? keyOf(change) : partKeyOf(entry.part),
              label: entry.part.part,
              tag: entry.part.inherited ? 'geerbt' : entry.part.override ? 'überschrieben' : 'gemergt',
              status: TREE_STATUS[change?.status ?? ''],
              selected: partKeyOf(entry.part) === this.shownKey() || (!!change && change === this.selectedSketch()),
              depth: entry.depth,
            };
          }),
          { key: ASSETS_KEY + product, label: 'assets', selected: this.assetsProduct() === product, depth: 0 },
        ],
      };
    }),
  );

  protected keyOf = keyOf;

  constructor() {
    const injector = inject(Injector);

    effect(() => {
      const sketch = this.selectedSketch();
      const pending = this.pendingRoundScroll();

      if (
        !sketch ||
        !pending ||
        (pending.key !== null && pending.key !== keyOf(sketch)) ||
        sketch.rounds.length < pending.minRounds
      )
        return;

      this.pendingRoundScroll.set(null);
      afterNextRender(() => this.followRound(pending.minRounds ? 'new-round' : 'opened'), { injector });
    });

    effect(() => {
      this.contentSize();
      if (this.followingRound()) this.alignActiveRound();
    });

    effect(() => {
      const key = this.selectedKey();

      if (!key) return;

      const query = new URLSearchParams(this.initialQuery);
      const consumer = this.sdkConsumer();
      if (consumer) query.set('consumer', consumer);
      const theme = this.matrixTheme();
      for (const kind of ['surface', 'color'] as const) {
        const name = theme[kind];
        if (name === undefined) query.delete(kind);
        else query.set(kind, name ?? '');
      }
      const search = query.size ? '?' + query.toString() : '';
      this.location.replaceState(null, '', search + '#' + encodeURIComponent(key));
    });

    const stopHashChanges = this.location.onHashChange(() => {
      const key = decodeURIComponent(this.location.hash.slice(1));
      if (key && key !== this.selectedKey()) this.select(key);
    });
    inject(DestroyRef).onDestroy(stopHashChanges);

    const events = new EventSource('/api/events');

    const reload = injectReloadAfterLoad();

    events.onmessage = () => {
      reload(this.design);
      reload(this.partUsers);
      reload(this.partCatalogue);
      reload(this.partCases);
      reload(this.drawingSort()?.reply);
    };
    inject(DestroyRef).onDestroy(() => events.close());
  }

  protected radiusIsOwned(part: PartSummary) {
    return (
      part.part !== RADIUS_PART &&
      this.parts().some((other) => other.product === part.product && other.part === RADIUS_PART)
    );
  }

  protected sdkTagOf(sketch: string) {
    return 'et-' + sketch.replace(/^components-/u, '');
  }

  protected select(key: string) {
    this.refusal.set(null);
    this.actionHint.set(null);
    const product =
      this.sketches().find((sketch) => keyOf(sketch) === key)?.product ??
      this.parts().find((part) => partKeyOf(part) === key)?.product;
    if (product && this.consumers().includes(product)) this.sdkConsumer.set(product);
    this.selectedKey.set(key);
    this.pendingRoundScroll.set({ key, minRounds: 0 });
  }

  protected baseOfProduct() {
    return this.productBases.value()?.bases[this.product()];
  }

  protected productAdd(name: string) {
    this.productBases.reload();
    this.design.reload();
    this.select(`${EMPTY_PRODUCT_KEY}${name}`);
  }

  protected pickProduct(product: string) {
    const first =
      this.sketches().find((sketch) => sketch.product === product) ??
      this.parts().find((part) => part.product === product);

    this.select(first ? ('id' in first ? keyOf(first) : partKeyOf(first)) : `${EMPTY_PRODUCT_KEY}${product}`);
  }

  protected changeOf(part: PartSummary) {
    return (
      this.sketches().find((sketch) => sketch.product === part.product && sketch.change?.part === part.part) ?? null
    );
  }

  protected changeBefore(sketch: SketchSummary) {
    const part =
      sketch.change &&
      this.parts().find((entry) => entry.product === sketch.product && entry.part === sketch.change?.part);

    return part ? partDirectionOf(part) : null;
  }

  protected changeAfter(sketch: SketchSummary) {
    return sketch.directions.find((direction) => direction.key === sketch.merges) ?? null;
  }

  protected adaptedPairOf(sketch: SketchSummary) {
    const after = sketch.adapted && this.changeAfter(sketch);

    return sketch.adapted && after
      ? { before: { ...after, key: 'vorher', entry: sketch.adapted.before, host: null, users: undefined }, after }
      : null;
  }

  protected writeCaseNote(
    address: Pick<PartCaseNoteBody, 'product' | 'part' | 'consumer'>,
    note: Omit<PartCaseNoteBody, 'product' | 'part' | 'consumer'>,
  ) {
    const { product, part, consumer } = address;
    this.refusal.set(null);
    this.http
      .post<ActionReply>('/api/part-case-note', { product, part, consumer, ...note })
      .pipe(
        tap(() => {
          this.noteOutcome.report(null);
          this.partCases.reload();
          this.design.reload();
        }),
        catchError((error: HttpErrorResponse) => {
          const reason = (error.error as ActionReply | null)?.reason ?? 'Die Notiz ist fehlgeschlagen.';

          this.refusal.set(reason);
          this.noteOutcome.report(reason);

          return EMPTY;
        }),
      )
      .subscribe();
  }

  protected overrideHintOf(part: PartSummary) {
    if (!part.inherited || !part.sdk || this.changeOf(part)) return null;

    const foundations = part.sdk.foundations.length
      ? `${part.sdk.className} liest ${part.sdk.foundations.join(' und ')}. Reicht eine Änderung dort, ändere zuerst die Foundation. `
      : '';

    return `${foundations}Eine Notiz zum Part überschreibt ${part.sdk.className}; ihr Text ist der Grund.`;
  }

  protected writePartNote(part: PartSummary, text: string) {
    this.http
      .post<ActionReply>('/api/part-note', { product: part.product, part: part.part, text })
      .pipe(
        tap(() => {
          this.noteOutcome.report(null);
          this.design.reload();
        }),
        catchError((error: HttpErrorResponse) => {
          const reason = (error.error as ActionReply | null)?.reason ?? 'Die Notiz ist fehlgeschlagen.';

          this.noteOutcome.report(reason);

          return EMPTY;
        }),
      )
      .subscribe();
  }

  protected mergeBlock(sketch: SketchSummary) {
    return mergeBlockOf(this.headerStateOf(sketch));
  }

  protected roundBlock(sketch: SketchSummary) {
    return roundBlockOf(this.headerStateOf(sketch));
  }

  protected combinedRoundBlock(sketch: SketchSummary) {
    return combinedRoundBlockOf(this.headerStateOf(sketch));
  }

  protected headerReasons(sketch: SketchSummary) {
    return headerReasonsOf(this.headerStateOf(sketch));
  }

  public headerStateOf(sketch: SketchSummary): HeaderState {
    const lastRound = sketch.rounds.at(-1)?.key;
    const picked = sketch.merges;
    const widthPicks = this.widthPicksOf(sketch);

    return {
      isChange: !!sketch.change?.parts.length,
      roundOpen: sketch.roundOpen,
      hasNotes: sketch.notes.length > 0,
      widthPicksMissing: widthPicks.length > 0 && !widthPicks.every((entry) => entry.key),
      status: sketch.status,
      awaits: sketch.awaits,
      openChildren: this.openChildren(sketch),
      checkingFor: sketch.checkingFor,
      adapted: !!sketch.adapted,
      workingOut: this.workingOut(sketch),
      comparing:
        !!this.changeBefore(sketch) &&
        !!this.changeAfter(sketch) &&
        sketch.status === 'ready' &&
        this.comparedKey() !== `${sketch.product}/${sketch.id}:${picked}`,
      pickedInLastRound: sketch.directions.some(
        (direction) => direction.key === picked && direction.round === lastRound && direction.entry,
      ),
      changePairsComplete: this.changedPartPairs(sketch).length === (sketch.change?.parts.length ?? 0),
      drawing: sketch.drawing,
    };
  }

  protected unchosenDirections(sketch: SketchSummary, round: string) {
    const picked = sketch.directions.find((direction) => direction.key === sketch.picked);
    const keptIn = pickedLineOf(sketch).find((direction) => direction.round === round);

    if (sketch.change && sketch.mode === 'work-out' && keptIn)
      return sketch.directions
        .filter((direction) => direction.round === round && direction.key !== keptIn.key)
        .map((direction) => direction.key);
    if (!sketch.parent || sketch.mode !== 'work-out' || round !== sketch.rounds[0]?.key) return [];

    const kept = picked?.round === round ? picked.key : 'a';

    return sketch.directions
      .filter((direction) => direction.round === round && direction.key !== kept)
      .map((direction) => direction.key);
  }

  public productHasPart(sketchKey: string, part: string) {
    const product = sketchKey.split('/')[0];

    return this.parts().some((other) => other.product === product && other.part === part);
  }

  public stepOf(sketchKey: string, direction: string) {
    const sketch = this.sketches().find((entry) => keyOf(entry) === sketchKey);

    return sketch ? directionStepOf(sketch.progress, direction) : null;
  }

  protected progressOf(sketch: SketchSummary, drawingShown: boolean) {
    const first = sketch.rounds[0]?.key;
    const folded = first ? this.unchosenDirections(sketch, first) : [];

    return sketch.progress.filter(
      (step) => !(drawingShown && step.startsWith('zeichnet ')) && !folded.some((key) => step.endsWith(` ${key}`)),
    );
  }

  protected toggleSkipped(key: string, open: boolean) {
    this.skippedOpen.update((keys) => {
      const next = new Set(keys);

      if (open) next.add(key);
      else next.delete(key);

      return next;
    });
  }

  public workingOut(sketch: SketchSummary) {
    return sketch.mode === 'work-out' && sketch.status !== 'ready' && sketch.status !== 'checking';
  }

  public openChildren(sketch: SketchSummary) {
    return this.sketches()
      .filter(
        (child) => child.product === sketch.product && child.parent?.sketch === sketch.id && child.parent.ofOpenSketch,
      )
      .map((child) => child.target?.split('@')[0] ?? child.id);
  }

  protected openRoundNote(sketch: SketchSummary, text: string) {
    this.openRoundNotes.update((open) => ({ ...open, [keyOf(sketch)]: text }));
  }

  protected sketchNotes(sketch: SketchSummary) {
    return [...sketch.addressedNotes, ...sketch.notes];
  }

  protected roundNotes(sketch: SketchSummary, round: string) {
    return [...sketch.addressedNotes, ...sketch.notes].filter((note) => note.round === round);
  }

  protected keptDirections(sketch: SketchSummary, round: string) {
    const skipped = this.unchosenDirections(sketch, round);

    return sketch.directions.filter((direction) => direction.round === round && !skipped.includes(direction.key));
  }

  protected pickAxes(sketch: SketchSummary, axes: AxisPick | null) {
    if (axes) this.act({ url: '/api/axes', sketch, body: axes });
  }

  protected axisFanOf(sketch: SketchSummary) {
    if (sketch.mode !== 'work-out') return null;
    if (sketch.scope) return { scope: sketch.scope, widths: NO_WIDTHS };

    return sketch.change && sketch.widths.length > 1 ? { scope: null, widths: sketch.widths } : null;
  }

  protected changeRowShareOf(
    sketch: SketchSummary,
    { round, skipped, withBefore }: { round: string; skipped: string[]; withBefore: boolean },
  ) {
    const after = sketch.directions.filter(
      (direction) => direction.round === round && !skipped.includes(direction.key),
    );

    return after.length + (withBefore ? 1 : 0);
  }

  protected standsAlone(sketch: SketchSummary) {
    return !sketch.change && !sketch.parent && /^(components|elements)\//u.test(sketch.target ?? '');
  }

  protected hugsCases(sketch: SketchSummary) {
    return /^(components|elements)\//u.test(sketch.target ?? '');
  }

  protected ownFrameWidthOf(sketch: SketchSummary) {
    return this.standsAlone(sketch) ? caseFrameWidthOf(sketch.productWidths) : null;
  }

  protected leastFreeWidthOf(sketch: SketchSummary) {
    return caseFrameWidthOf(sketch.productWidths);
  }

  protected recordContainerQuery(sketch: SketchSummary, { direction, set }: { direction: string; set: boolean }) {
    const key = `${sketch.product}/${sketch.id}/${direction}`;
    this.containerQueries.update((all) => ({ ...all, [key]: set }));
  }

  protected containerViewOf(sketch: SketchSummary, direction: string) {
    return this.standsAlone(sketch) && !!this.containerQueries()[`${sketch.product}/${sketch.id}/${direction}`];
  }

  protected cellWidthsOf(sketch: SketchSummary): (SketchSummary['widths'][number] | null)[] {
    return sketch.change && sketch.widths.length ? sketch.widths : [null];
  }

  protected roundGridOf(sketch: SketchSummary, round: string) {
    if (this.axisFanOf(sketch)) return null;

    const directions = this.keptDirections(sketch, round);
    const users = sketch.change ? directions.find((direction) => direction.users?.length)?.users : undefined;

    if (users)
      return {
        directions: directions.filter((direction) => direction.users?.length),
        columns: userRoundColumnsOf(
          sketch,
          users,
          (user) => this.parts().find((entry) => entry.product === sketch.product && entry.part === user)?.widths ?? [],
        ),
        free: null,
      };

    if (sketch.widths.length < 2 || this.changeBefore(sketch)) return null;

    const free = sketch.mode === 'work-out' ? directions.find((direction) => direction.key === sketch.picked) : null;

    return {
      directions,
      columns: [
        ...widthColumnsOf(sketch.widths),
        ...narrowCheckColumnsOf(sketch.widths),
        ...(free ? [FREE_COLUMN] : []),
      ],
      free: free?.key ?? null,
    };
  }

  protected caseKeeperOf(sketch: SketchSummary) {
    if (sketch.status !== 'ready' && sketch.status !== 'checking') return null;

    const direction = sketch.directions.find((item) => item.key === sketch.merges && item.entry);

    return direction ? { status: sketch.status, direction, widths: sketch.widths.map(({ width }) => width) } : null;
  }

  protected pageReviewOf(sketch: SketchSummary) {
    if (sketch.status !== 'ready' || sketch.mode !== 'work-out' || sketch.change || sketch.parent) return null;
    if (sketch.widths.length < 2) return null;

    return sketch.directions.find((direction) => direction.key === sketch.merges && direction.entry) ?? null;
  }

  protected reviewColumnsOf(sketch: SketchSummary) {
    return [...widthColumnsOf(sketch.widths), ...narrowCheckColumnsOf(sketch.widths), FREE_COLUMN];
  }

  protected roundDirections(sketch: SketchSummary, round: string) {
    return sketch.directions.filter((direction) => direction.round === round);
  }

  protected directionNotes(sketch: SketchSummary, direction: string) {
    return this.sketchNotes(sketch).filter((note) => note.direction === direction);
  }

  protected writeNote(sketch: SketchSummary, note: NoteBody) {
    const { point, width, ...rest } = note;

    this.act({ url: '/api/note', sketch, body: { ...rest, ...(point ? { point } : {}), ...(width ? { width } : {}) } });
  }

  protected startRound(sketch: SketchSummary) {
    this.act({
      url: '/api/round',
      sketch,
      done: () => this.pendingRoundScroll.set({ key: keyOf(sketch), minRounds: sketch.rounds.length + 1 }),
    });
  }

  protected pick(sketch: SketchSummary, direction: string) {
    this.act({ url: '/api/pick', sketch, body: { direction } });
  }

  protected pickWidth(sketch: SketchSummary, pick: { key: string; width: string }) {
    this.act({ url: '/api/pick', sketch, body: { direction: pick.key, width: pick.width } });
  }

  protected widthPicksOf(sketch: SketchSummary) {
    return Object.keys(sketch.widthPicks).length
      ? sketch.widths.map(({ name }) => ({ width: name, key: sketch.widthPicks[name] ?? null }))
      : [];
  }

  protected chooseMode(sketch: SketchSummary, mode: NonNullable<SketchSummary['mode']>) {
    this.act({ url: '/api/sub-sketch-mode', sketch, body: { mode } });
  }

  protected merge(sketch: SketchSummary) {
    const part = sketch.change?.parts[0]?.part ?? (sketch.target ?? '').split('@')[0] ?? '';
    const waiting = this.sketches().find(
      (entry) => entry.waitsFor?.product === sketch.product && entry.waitsFor.sketch === sketch.id,
    );

    this.act({
      url: '/api/merge',
      sketch,
      done: () => this.selectedKey.set(waiting ? keyOf(waiting) : partKeyOf({ product: sketch.product, part })),
    });
  }

  protected markAdaptationSeen(sketch: SketchSummary) {
    this.act({ url: '/api/adaptation-seen', sketch });
  }

  protected discard(sketch: SketchSummary, reason: string) {
    const parent = sketch.parent?.sketch;

    this.act({
      url: '/api/discard',
      sketch,
      body: { reason },
      done: () => parent && this.selectedKey.set(sketch.product + '/' + parent),
    });
  }

  protected widestProductWidthOf(sketch: SketchSummary) {
    return sketch.productWidths.length ? Math.max(...sketch.productWidths) : null;
  }

  protected containerWidthsOf(sketch: SketchSummary) {
    return sketch.containers.flatMap(({ width }) => (width === null ? [] : [width]));
  }

  protected changedPartOf(sketch: SketchSummary, key: string) {
    return sketch.change?.parts.find(({ direction }) => direction === key)?.part ?? null;
  }

  private userPreviewsOf(part: PartSummary, users: string[]) {
    const rows = new Map(
      this.parts()
        .filter((row) => row.product === part.product)
        .map((row) => [row.part, row]),
    );

    const widest = widestOf(this.productWidths());

    return users.flatMap((id) => {
      const user = rows.get(id);

      return user
        ? [
            {
              key: partKeyOf(user),
              label: user.part,
              direction: {
                ...partDirectionOf(part),
                host: { entry: user.entry, query: `part=${encodeURIComponent(part.part)}&lang.ts` },
              },
              columns: widthColumnsOf(user.widths.length ? user.widths : widest),
            },
          ]
        : [];
    });
  }

  private changedPartPairs(sketch: SketchSummary): UserChangePair[] {
    return (sketch.change?.parts ?? []).flatMap(({ part, direction }) => {
      const after = sketch.directions.find((entry) => entry.key === direction && entry.entry);
      const merged = this.parts().find((entry) => entry.product === sketch.product && entry.part === part);

      return after
        ? [
            {
              part,
              widths: sketch.productWidths,
              before: merged ? partDirectionOf(merged) : null,
              after,
              ownPart: true,
            },
          ]
        : [];
    });
  }

  private userChangePairs(sketch: SketchSummary, after: DirectionSummary): UserChangePair[] {
    const changed = sketch.change?.part ?? '';
    const merged = this.changeBefore(sketch);

    return (after.users ?? []).map(({ part, host }) => {
      const user = this.parts().find((entry) => entry.product === sketch.product && entry.part === part);

      return {
        part,
        widths: userWidthsOf(sketch, part),
        before:
          user && merged
            ? { ...merged, host: { entry: user.entry, query: `part=${encodeURIComponent(changed)}&lang.ts` } }
            : null,
        after: { ...after, host, description: null, cost: null },
        crop: true,
      };
    });
  }

  private act(action: { url: string; sketch: SketchSummary; body?: object; done?: () => void }) {
    const { url, sketch, body, done } = action;

    const selectedAtStart = this.selectedKey();

    if (this.gate.running()) {
      this.noteOutcome.report('Eine andere Aktion läuft noch.');

      return;
    }

    this.refusal.set(null);
    this.actionHint.set(null);
    this.gate
      .run(() => this.http.post<ActionReply>(url, { product: sketch.product, sketch: sketch.id, ...body }))
      .pipe(
        tap((reply) => {
          if (reply.hints?.length) this.actionHint.set(reply.hints.join(' '));
          if (this.selectedKey() === selectedAtStart) done?.();
          this.noteOutcome.report(null);
          this.design.reload();
        }),
        catchError((error: HttpErrorResponse) => {
          const reason = (error.error as ActionReply | null)?.reason ?? 'Die Aktion ist fehlgeschlagen.';

          this.refusal.set(reason);
          this.noteOutcome.report(reason);

          return EMPTY;
        }),
      )
      .subscribe();
  }

  private followRound(reason: 'opened' | 'new-round') {
    const scroller = this.scroller()?.nativeElement;
    if (!scroller) return;

    this.followingRound.set(reason);
    this.alignActiveRound();
    merge(timer(2500), ...['wheel', 'pointerdown', 'keydown', 'touchstart'].map((type) => fromEvent(scroller, type)))
      .pipe(
        take(1),
        tap(() => this.followingRound.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  private alignActiveRound() {
    const scroller = this.scroller()?.nativeElement;
    const round =
      (this.followingRound() === 'opened' ? this.adaptedSection()?.nativeElement : null) ??
      this.roundSections().at(-1)?.nativeElement;
    if (!scroller || !round) return;

    const header = this.header()?.nativeElement.offsetHeight ?? 0;

    scroller.scrollTop += round.getBoundingClientRect().top - scroller.getBoundingClientRect().top - header;
  }
}
