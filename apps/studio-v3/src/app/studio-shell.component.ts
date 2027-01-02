import {
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  inputBinding,
  linkedSignal,
  outputBinding,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, concatMap, EMPTY, filter, fromEvent, of, Subject, switchMap, tap } from 'rxjs';
import {
  BUTTON_IMPORTS,
  FORM_FIELD_IMPORTS,
  INPUT_IMPORTS,
  MENU_IMPORTS,
  MenuDirective,
  RADIO_GROUP_IMPORTS,
  SEGMENTED_BUTTON_IMPORTS,
  ICON_IMPORTS,
  KBD_PLATFORM,
  kbdKeyLabel,
  parseKbdKeys,
  provideIcons,
  REDO_ICON,
  SELECT_IMPORTS,
  TOOLTIP_IMPORTS,
  UNDO_ICON,
  SpinnerComponent,
  TREE_IMPORTS,
  TreeDirective,
  TreeNode,
} from '@ethlete/components';
import { pickLineOf } from './chat-items';
import { productThemesOf } from './direction-theme';
import { ChatDesign, isSameDesign } from './chat-design';
import { AutoSurfaceDirective, signalElementDimensions } from '@ethlete/core';
import { AloneInputs } from './canvas-messages';
import {
  changedInputValues,
  componentInputsOf,
  errorsBesideTrial,
  InputTrial,
  InputValue,
  inputValuesChanged,
  sdkInputsOf,
  setInputValue,
  ShownEntries,
  ShownInputs,
  besideEntry,
  triedInputsOf,
  withEntries,
  triedFieldsOf,
  triedWith,
} from './component-inputs';
import { ComponentInputsPanelComponent } from './component-inputs-panel.component';
import { SectionActionsDirective, SectionBodyDirective, SectionStackComponent } from './section-stack.component';
import { SectionView } from './section-stack';
import { explorerSourcesOf } from './explorer-sources';
import { alonePageWidthKeyOf, CanvasFrame, CanvasLayout } from './canvas-layout';
import { AskedPlace, canMovePlace, canvasOf, drawingsLeftOf, layoutAtOf, returnedRoundRowOf } from './shell-canvas';
import { MarkEvent, MarkPicks, markReduce, NOTHING_PICKED } from './shell-mark';
import { ImageSwap, PartBoardComponent } from './part-board.component';
import { ChatPanelComponent, ChatReplies } from './chat-panel.component';
import { prototypeSourceOf, ScreenSize, windowFramesOf } from './prototype-screen';
import { injectPrototypeWindow } from './prototype-window';
import { CommentEvent, CanvasComponent, MenuAsk, OpenedPrototype, ViewTarget } from './canvas.component';
import { ComponentPlace, PieceMark } from './canvas-messages';
import { isMenuKey, Jump, jumpsAfter, jumpsWithStart } from './component-jump';
import { FaultBagComponent } from './fault-bag.component';
import { FreeSectionMeta } from '../canvas/free-page-frame';
import {
  FrameOutline,
  isOutlineValue,
  alikeUseSelectorOf,
  outlineNodeValueOf,
  OutlineRow,
  outlineRowIn,
  outlineTwinOf,
  outlineWayTo,
  outlineRowsOf,
  hasAlikeOnWay,
  outlineSelectionWayOf,
  PageOutlines,
  placesOnWay,
  sectionDecorativeImagesOf,
  sectionOutlineOf,
  stoodRowOf,
  wayLineOf,
  withDrawingsOf,
  withFrameOutline,
  componentOutlineNodeValueOf,
  componentOutlineOf,
  isComponentOutlined,
  withUndrawnImages,
} from './page-outline';
import { MarkedUse, SoughtPlaces, usedIndexOf, usedTargetOf, markedUseLabelOf } from './used-places';
import { elementRowAt, markedPathOf } from './component-outline';
import { looseSetOf, setsOfRows, usedRowsOfSet } from './data-set-way';
import { isVariantsValue, openRoundIn, RoundElsewhere, roundsElsewhereOf, withVariantRowsOf } from './open-variants';
import { foldOpenRows, markOpenRows, nextOpenRows, OpenRowsSource, OpenRowsState, openValuesOf } from './open-rows';
import {
  chooseNewProductBase,
  closedNewProductForm,
  NEW_PRODUCT_LABEL,
  NewProductForm,
  newProductFormAfterSwitch,
  openNewProductForm,
  productEntriesOf,
  rememberedStepOf,
} from './new-product-form';
import {
  adoptTargetOf,
  DroppedRound,
  drawingFrameOf,
  roundKeyOf,
  roundRowIdOf,
  CanvasSelection,
  openPinsOf,
  pinsOffCanvasOf,
  commentNameOf,
  pinLabelOf,
  RoundRef,
  selectionHeldBy,
  openRoundsTextOf,
  shownRoundsOf,
} from './canvas-layout';
import {
  heightsOfPage,
  PageHeights,
  pageHeightsWith,
  RevealRequest,
  RoundReveal,
  SectionReveal,
} from './canvas-reveal';
import {
  CanvasMark,
  changeRepliesOf,
  BoardSelection,
  boardItemNameOf,
  boardTargetOf,
  boardViewNameOf,
  boardValueOf,
  explorerOf,
  markedSectionOf,
  markForRounds,
  MarkSource,
  PageRoundHistory,
  pickedComponentOf,
  nodeStepOf,
  NoteChip,
  noteSendOf,
  sectionLabelOf,
  changeComponentRepliesOf,
  isRoundsOf,
  roundKindOf,
  selectedNodeOf,
  waitingNodeOf,
  nodeTargetOf,
  drawingNodeValueOf,
  drawingTargetOf,
  nodeValueOf,
  pageEventOf,
  pageNameOf,
  pageRepliesOf,
  withPageChipsOf,
  pageNodeValueOf,
  pagePartsOf,
  sectionNodeValueOf,
  sectionOfPart,
  sectionPartIdOf,
  componentNodeValueOf,
  componentTargetOf,
  ELEMENTS_VALUE_PREFIX,
  START_PAGE_ID,
  withRenderedSectionsOf,
} from './explorer-tree';
import { handledCommentsOf, heldCommentIdsOf, openRoundKeysOf, openRoundsKeyOf } from './chat-reduce';
import { StateListComponent } from './state-list.component';
import { STEP_CHORDS, stepOfKeys } from './step-keys';
import { PageAsk, pageWishOf } from './missing-page';
import { orderWishOf, PieceMove } from './piece-move';
import { visitStepOfKeys } from '../canvas/screen-links';
import { injectStudioBridge } from './studio-bridge';
import {
  AgentSettings,
  AgentSettingsView,
  Chat,
  GUIDE_STEPS,
  GuideStep,
  LeavingDrawings,
  Product,
  ViewZoom,
  Answers,
  DataRowEdit,
  DrawingPlace,
  StartPage,
} from './studio-state';
import { canvasScopeOf, zoomKeyOf } from './view-key';
import {
  componentTreeOf,
  flatComponentRowsOf,
  isComponentTreeValue,
  isSdkRowValue,
  sdkPartIdOf,
  usedRowsOf,
  UsedRow,
} from './component-tree';
import { PAGE_PHONE_W } from './design-devices';
import { ClosedButtonDirective } from './closed-button.directive';
import { RevealRowDirective } from './reveal-row.directive';
import { ComponentMarkComponent } from './component-mark.component';
import { sameTreeGroups, treeSourceKeeper } from './tree-sources.ts';
import { drawnFrameOf, drawnFrameOfComponent, isUseDrawing, RepeatedErrors, repeatedErrorsOf } from './sdk-layout';
import { SdkMarkComponent } from './sdk-mark.component';
import { labelWidthMeterOf } from './label-width';
import {
  areFramesAnswered,
  componentFramesOf,
  drawnUsesWith,
  measureFrameOf,
  placelessFrameOf,
  SdkDrawn,
  sdkFramesOf,
} from './sdk-screen';

const STEP_WORDS: Partial<Record<GuideStep, { adopted: string; option: string }>> = {
  farben: { adopted: 'Farben', option: 'Palette' },
  schrift: { adopted: 'Schrift', option: 'Schriftpaar' },
  abstaende: { adopted: 'Abstände', option: 'Abstandsskala' },
  icons: { adopted: 'Icons', option: 'Iconset' },
  logo: { adopted: 'Logo', option: 'Logo' },
  startseite: { adopted: 'Startseite', option: 'Startseite' },
};

const sectionNameOf = (chat: Chat | null, id: string | null) => {
  const page = chat?.page;
  const section = page?.sections.find((candidate) => candidate.id === id);

  return page && section ? sectionLabelOf(page, section) : null;
};

/** The room a fit of the canvas leaves at each side: `FIT_PADDING` of canvas.component.ts. */
const CANVAS_PADDING = 72;
/** An edit may move the place between measuring and drawing; after these the pages stand as if none showed the component. */
const MEASURE_ATTEMPTS = 3;
const NO_HEIGHTS: PageHeights = { scope: '', heights: {} };

/** A key in an open menu belongs to the menu, not to the canvas behind it. */
const isTakenByMenu = ({ target }: KeyboardEvent) =>
  target instanceof HTMLElement && target.matches('[role^="menu"], [aria-haspopup="menu"][aria-expanded="true"]');

/** The key of the rows of a section; those outside every section stand on the page itself. */
const rowsValueOf = (pageId: string | null | undefined, section: string) =>
  section ? sectionNodeValueOf(pageId, section) : outlineNodeValueOf(pageId ?? START_PAGE_ID);

type ToldLeaving = { leaving: LeavingDrawings; isWaiting: boolean; choices?: number };
type DrawingFile = { file: string; device: 'desktop' | 'phone' };

/** Stands in the context line and in what the agent gets, after the section that opens it. */
const OPEN_WORDS = 'das Geöffnete';

@Component({
  selector: 'et-studio-shell',
  template: `
    <aside
      [class.-ml-80]="canvas()?.prototype()"
      [inert]="!!canvas()?.prototype()"
      class="flex min-h-0 w-80 shrink-0 flex-col overflow-y-auto border-r border-et-surface-border bg-et-surface-background"
      etAutoSurface
    >
      <div class="flex flex-col gap-2 border-b border-et-surface-border px-4 py-3">
        @if (project(); as current) {
          <div class="flex items-center gap-2">
            <span [title]="current.path" class="min-w-0 flex-1 truncate text-xs text-et-surface-text-muted">{{
              current.name
            }}</span>
            <button
              (click)="openInEditor()"
              et-button
              type="button"
              size="xs"
              variant="transparent"
              color="surface"
              aria-label="In VS Code öffnen"
            >
              In VS Code
            </button>
            <button
              (click)="bridge.openProject()"
              et-button
              type="button"
              size="xs"
              variant="transparent"
              color="surface"
            >
              Wechseln
            </button>
          </div>
          @if (editorError(); as failure) {
            <span class="text-xs wrap-anywhere text-et-surface-text-muted" role="alert">{{ failure }}</span>
          }
          @if (entries().length) {
            <et-form-field size="sm">
              <et-select [value]="selected()" (valueChange)="select($event)" clearable="false" aria-label="Produkt">
                @for (entry of entries(); track entry.key) {
                  <et-select-option [value]="entry.key" [label]="entry.name">{{ entry.name }}</et-select-option>
                }
              </et-select>
            </et-form-field>
          }
          @if (newProduct().choosing) {
            <et-radio-group
              [value]="newProduct().base ?? 'own'"
              (valueChange)="newProduct.set(chooseBase(newProduct(), $event === 'sdk' ? 'sdk' : null))"
              aria-label="Basis"
              size="sm"
            >
              <et-radio value="sdk">Erbt vom SDK</et-radio>
              <et-radio value="own">Eigenständig</et-radio>
            </et-radio-group>
            <button (click)="startProduct()" et-button type="button" size="sm">Anlegen</button>
          } @else {
            <button (click)="newProduct.set(openForm())" et-button type="button" size="sm" variant="outline">
              Neues Produkt
            </button>
          }
        } @else if (bridge.loaded()) {
          <button [disabled]="!bridge.available" (click)="bridge.openProject()" et-button type="button" size="sm">
            Projekt öffnen
          </button>
          @if (!bridge.available) {
            <span class="text-xs text-et-surface-text-muted">Projekte öffnen geht nur in der Studio-App.</span>
          }
        }
        @if (bridge.loaded()) {
          <button
            [attr.aria-expanded]="agentOpen()"
            [disabled]="!bridge.available"
            (click)="toggleAgentSettings()"
            et-button
            type="button"
            size="xs"
            variant="transparent"
            color="surface"
          >
            Agent-Einstellungen
          </button>
          @if (bridge.available && !chat()) {
            <et-fault-bag [where]="faultPlace()" class="self-center" size="xs" />
          }
          @if (agentOpen()) {
            <et-radio-group [value]="agentCli()" (valueChange)="setAgentCli($event)" aria-label="Agent" size="sm">
              <et-radio value="claude">Claude Code</et-radio>
              <et-radio value="codex">Codex</et-radio>
            </et-radio-group>
            @if (agentCli() === 'claude') {
              <et-form-field size="sm">
                <et-label>Konfigurationsordner</et-label>
                <et-input [(value)]="agentConfigDir" (change)="refreshAgentFolder()" />
              </et-form-field>
            }
            @if (agentOptions(); as options) {
              <et-form-field size="sm">
                <et-label>Modell</et-label>
                <et-select
                  [value]="agentOverrides().model ?? ''"
                  [disabled]="agentCli() === 'claude' && agentFolderLoading()"
                  (valueChange)="setAgentChoice('model', $event)"
                  clearable="false"
                >
                  <et-select-option [label]="options.model ?? 'CLI-Standard'" value="">CLI-Standard</et-select-option>
                  @for (model of options.models; track model.name) {
                    <et-select-option [value]="model.name" [label]="model.name">{{ model.name }}</et-select-option>
                  }
                </et-select>
              </et-form-field>
              <et-form-field size="sm">
                <et-label>Aufwand</et-label>
                <et-select
                  [value]="agentOverrides().effort ?? ''"
                  [disabled]="agentCli() === 'claude' && agentFolderLoading()"
                  (valueChange)="setAgentChoice('effort', $event)"
                  clearable="false"
                >
                  <et-select-option [label]="agentDefaultEffort() ?? 'CLI-Standard'" value="">
                    CLI-Standard
                  </et-select-option>
                  @for (effort of options.efforts; track effort) {
                    <et-select-option [value]="effort" [label]="effort">{{ effort }}</et-select-option>
                  }
                </et-select>
              </et-form-field>
            }
            <button (click)="saveAgentSettings()" et-button type="button" size="sm">Speichern</button>
          }
          @if (agentError(); as failure) {
            <span class="text-xs text-et-surface-text-muted" role="alert">{{ failure }}</span>
          }
        }
      </div>
      @if (guided() && chat()?.stateRead) {
        <nav class="flex min-h-0 flex-1 flex-col" aria-label="Explorer">
          <et-section-stack
            [sections]="explorerSections()"
            [views]="sectionViews()"
            (viewsChange)="keepSections($event)"
          >
            <ng-template let-section etSectionActions>
              @if (section.id === INPUTS_SECTION) {
                @if (hasTriedInputs()) {
                  <button (click)="resetInputs()" et-button type="button" size="xs" variant="transparent">
                    Zurücksetzen
                  </button>
                }
              } @else if (section.id === 'aufbau') {
                <et-segmented-button-group
                  [value]="drawnOn() ?? outlineDevice()"
                  (valueChange)="showDevice($event)"
                  class="shrink-0"
                  aria-label="Gerät"
                  size="sm"
                >
                  <et-segmented-button [disabled]="drawnOn() === 'phone'" value="desktop">Desktop</et-segmented-button>
                  <et-segmented-button [disabled]="drawnOn() === 'desktop'" value="phone">Mobil</et-segmented-button>
                </et-segmented-button-group>
              } @else if (boardGroupOf(section.id); as view) {
                <button
                  [attr.aria-label]="section.name + ': alle zeigen'"
                  [attr.data-board-group]="view"
                  (click)="pickNode(boardHeadOf(view))"
                  et-button
                  type="button"
                  size="xs"
                  variant="transparent"
                  color="surface"
                >
                  Alle
                </button>
              }
            </ng-template>
            <ng-template let-section etSectionBody>
              @if (section.id === INPUTS_SECTION && inputTrial(); as trial) {
                <et-component-inputs-panel
                  [trial]="trial"
                  [images]="chat()?.images ?? []"
                  (valueChange)="tryInput($event)"
                  (entryChange)="tryEntry($event)"
                />
              } @else if (explorerGroupOf(section.id); as group) {
                <et-tree
                  #tree="etTree"
                  [dataSource]="group.source"
                  [value]="group.value"
                  [expandedValues]="group.id === 'aufbau' ? openOutlineRows() : group.expanded"
                  [rowActivatesOnly]="group.id === 'aufbau' || group.id === 'komponenten'"
                  [attr.aria-label]="group.name"
                  (valueChange)="pickRow({ tree, group: group.id, value: $event })"
                  (nodeActivate)="group.value === $event.value && pickMarkedRow({ tree, node: $event })"
                  (expandedValuesChange)="foldRows(group, $event)"
                  class="relative"
                  markerExpandsOnly
                >
                  <ng-template let-node etTreeNodeDef>
                    <span
                      [etRevealRow]="
                        group.value === node.value &&
                        (group.id === 'komponenten' ||
                          markedPlace()?.value === node.value ||
                          rowSets().has(node.value) ||
                          elementRowValue() === node.value)
                      "
                      class="flex w-full min-w-0 items-baseline gap-x-2"
                    >
                      @if (canvas()?.isDrawingNext() && group.value === node.value) {
                        <et-spinner
                          class="pointer-events-none absolute -ms-[calc(var(--et-tree-node-gap)+var(--et-tree-marker-size)/2+9px)] self-center transition-[opacity,visibility] delay-300 duration-150 starting:invisible starting:opacity-0"
                          diameter="18"
                        />
                      }
                      @if (componentValues().has(node.value)) {
                        <et-component-mark class="text-et-surface-text-muted" />
                      } @else if (isSdkRow(node.value)) {
                        <et-sdk-mark class="text-et-surface-text-muted" />
                      }
                      <span
                        [class.shrink-0]="!!resultOfValue(node.value) && !isElementRow(node.value)"
                        [title]="node.label"
                        class="min-w-0 truncate"
                        >{{ node.label }}</span
                      >
                      @if (resultOfValue(node.value); as result) {
                        <span
                          [class.truncate]="!isElementRow(node.value)"
                          [class.shrink-0]="isElementRow(node.value)"
                          class="text-xs opacity-70"
                          >{{ result }}</span
                        >
                      }
                      @if (group.id === 'aufbau' && rowSets().get(node.value); as set) {
                        <button
                          [title]="set.name"
                          [attr.aria-label]="'Daten: ' + set.name"
                          [attr.data-row-set]="set.id"
                          (click)="openDataSet($event, set.id)"
                          (keydown)="$event.stopPropagation()"
                          class="ml-auto min-w-0 shrink-[9999] text-xs opacity-70"
                          et-text-button
                          type="button"
                        >
                          <span class="block min-w-0 truncate">{{ set.name }}</span>
                        </button>
                      }
                    </span>
                  </ng-template>
                </et-tree>
              }
            </ng-template>
          </et-section-stack>
        </nav>
      }
    </aside>

    <section class="flex min-w-0 flex-1 flex-col">
      @if (chat(); as current) {
        <div
          class="flex h-12 shrink-0 items-center justify-center gap-1.5 overflow-hidden border-b border-et-surface-border bg-et-surface-background px-3 text-sm whitespace-nowrap"
          etAutoSurface
          data-canvas-header
        >
          <div class="flex flex-1 items-center gap-1">
            @for (one of steps; track one.direction) {
              <button
                [etTooltip]="current.steps.offSteps?.[one.direction] ?? one.tooltip"
                [etClosedButton]="!!current.steps.offSteps?.[one.direction]"
                [attr.aria-label]="one.name"
                [disabled]="
                  !current.steps.offSteps?.[one.direction] && (current.stepping || !current.steps[one.direction])
                "
                (click)="bridge.step(current, one.direction)"
                et-icon-button
                type="button"
                size="sm"
                variant="transparent"
                color="surface"
                placement="bottom"
              >
                <i [etIcon]="one.icon"></i>
              </button>
            }
            <et-state-list [chat]="current" (goToState)="bridge.goToState(current, $event)" />
            @if (jumpBackName(); as name) {
              <button
                (click)="jumpBack()"
                et-button
                type="button"
                size="sm"
                variant="transparent"
                color="surface"
                data-jump-back
              >
                <span class="block max-w-48 truncate">Zurück zu „{{ name }}“</span>
              </button>
            }
          </div>
          <span class="truncate text-et-surface-text-muted">{{ productName() }} /</span>
          @if (shownBoard()) {
            <span class="truncate font-semibold">{{ boardViewName() }}</span>
            @if (boardItemName(); as item) {
              <span class="truncate text-et-surface-text-muted">/ {{ item }}</span>
            }
          } @else {
            <span class="truncate font-semibold">{{
              canvas()?.linkedPageLabel() ?? (guided() ? stepName() : 'Übersicht')
            }}</span>
            @if (!canvas()?.linkedPageLabel() && selection()?.label; as shown) {
              <span class="truncate text-et-surface-text-muted">/ {{ shown }}</span>
            }
            @if (aloneComponent(); as alone) {
              <span class="truncate text-et-surface-text-muted">/ {{ alone.name }}</span>
            }
            @if (aloneSdkRow(); as alone) {
              <span class="truncate text-et-surface-text-muted">/ {{ alone.label }}</span>
            }
          }
          <div class="flex flex-1 justify-end">
            @if (bridge.prototypeWindow && canvas()?.prototype()) {
              <button
                (click)="openPrototypeWindow()"
                et-button
                type="button"
                size="sm"
                variant="transparent"
                color="surface"
              >
                In eigenem Fenster
              </button>
            }
            @if (hasPrototype()) {
              <button
                [pressed]="!!canvas()?.prototype() || !!canvas()?.prototypeAsked()"
                (click)="canvas()?.togglePrototype()"
                et-button
                type="button"
                size="sm"
                variant="transparent"
                color="surface"
              >
                Prototyp
              </button>
            }
            @if (bridge.available) {
              <et-fault-bag [where]="faultPlace()" />
            }
          </div>
        </div>
        <div class="relative flex min-h-0 flex-1">
          @if (shownBoard(); as shown) {
            <et-part-board
              [view]="shown.view"
              [selected]="shown.id"
              [images]="chat()?.images ?? []"
              [imageUrls]="chat()?.imageUrls ?? {}"
              [dataSets]="chat()?.dataSets ?? []"
              [principles]="chat()?.principles ?? []"
              (swap)="swapImage($event)"
              (rowEdit)="setDataRow($event)"
              (principleRemove)="removePrinciple($event)"
              class="absolute inset-0 z-10"
            />
          }
          <div #menu="etMenu" class="contents" etMenu>
            <et-canvas
              [(tool)]="tool"
              [(expanded)]="expanded"
              [layoutAt]="layoutAt()"
              [step]="step()"
              [fitKey]="fitKey()"
              [viewKey]="viewKey()"
              [isAwaited]="isPageAwaited()"
              [isMeasuring]="isMeasuring()"
              [focusRow]="focusRow()"
              [newRound]="newRound()"
              [reveal]="reveal()"
              [viewTarget]="viewTarget()"
              [savedView]="savedView()"
              [selection]="selection()"
              [pins]="openComments()"
              [designImageUrls]="current.designImageUrls"
              [dataSets]="current.dataSets"
              [sdkBase]="current.base === 'sdk'"
              [pages]="current.pages"
              [busy]="current.busy"
              [begun]="current.begun"
              [changing]="chat()?.changing ?? []"
              [changeMode]="changeMode()"
              [markedComponent]="markedComponent()"
              [markedElement]="markedElement()"
              [soughtPlaces]="soughtPlaces()"
              [adoptRefusal]="adoptRefusal()"
              (viewChange)="rememberZoom($event)"
              (choose)="choose($event)"
              (pickName)="pickFrameName($event)"
              (pickSection)="pickSection($event)"
              (pickElement)="pickElement($event)"
              (drawnUses)="usesDrawn($event)"
              (designChange)="designChanged($event)"
              (variantsAsk)="openRoundOf($event)"
              (pageAsk)="askForPage(current, $event)"
              (commentAdd)="addComment(current, $event)"
              (commentEdit)="bridge.updateComment(current, $event)"
              (commentDelete)="bridge.deleteComment(current, $event)"
              (adopt)="adopt(current)"
              (dropRound)="dropRound(current, $event)"
              (heights)="measured($event)"
              (renderedSections)="rendered($event)"
              (outlineChange)="outlined($event)"
              (inputsShown)="showInputs($event)"
              (frameDevice)="showDevice($event)"
              (stateStep)="bridge.stepByKey(current, $event)"
              (pieceMark)="followPiece($event)"
              (pieceMove)="pieceMoves$.next({ chat: current, move: $event })"
              (menuAsk)="askMenu(menu, $event)"
            >
            </et-canvas>
            <ng-template etMenuSurface>
              <et-menu aria-label="Komponente">
                <button (activate)="jumpToAsked()" et-menu-item type="button">Zur Komponente</button>
              </et-menu>
            </ng-template>
          </div>
        </div>
      }
    </section>

    @if (chat(); as current) {
      <aside
        class="flex w-96 shrink-0 flex-col border-l border-et-surface-border bg-et-surface-background"
        etAutoSurface
      >
        <et-chat-panel
          [chat]="current"
          [replies]="replies()"
          [context]="chatContext()"
          [roundsElsewhere]="roundsElsewhere()"
          [drafts]="drafts().length"
          [draftsOffCanvas]="draftsOffCanvas()"
          (send)="send(current, $event)"
          (draftDelete)="bridge.deleteComment(current, $event)"
          (reply)="reply(current, $event)"
          (noteSend)="sendNote(current, $event)"
          (answer)="answer(current, $event)"
          (roundOpen)="openRoundOf($event)"
          (goToState)="bridge.goToState(current, $event)"
          (picturesPick)="bridge.pickPictures(current)"
          (picturesDrop)="bridge.dropPictures(current, $event)"
          (picturesClear)="bridge.clearPictures(current)"
        />
      </aside>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    ICON_IMPORTS,
    TOOLTIP_IMPORTS,
    ComponentInputsPanelComponent,
    FaultBagComponent,
    FORM_FIELD_IMPORTS,
    INPUT_IMPORTS,
    MENU_IMPORTS,
    RADIO_GROUP_IMPORTS,
    PartBoardComponent,
    SEGMENTED_BUTTON_IMPORTS,
    SELECT_IMPORTS,
    SpinnerComponent,
    TREE_IMPORTS,
    AutoSurfaceDirective,
    ChatPanelComponent,
    CanvasComponent,
    ComponentMarkComponent,
    SdkMarkComponent,
    RevealRowDirective,
    ClosedButtonDirective,
    SectionStackComponent,
    SectionBodyDirective,
    SectionActionsDirective,
    StateListComponent,
  ],
  providers: [provideIcons(UNDO_ICON, REDO_ICON)],
  host: {
    class: 'flex h-full',
    '(document:keydown)': 'handleKey($event)',
    '(document:contextmenu)': 'handleMenuKey($event)',
  },
})
export class StudioShellComponent {
  protected bridge = injectStudioBridge();
  private platform = inject(KBD_PLATFORM);
  private document = inject(DOCUMENT);
  private prototypeWindow = injectPrototypeWindow();
  protected canvas = viewChild(CanvasComponent);
  private canvasElement = viewChild<unknown, ElementRef<HTMLElement>>(CanvasComponent, { read: ElementRef });
  private partBoard = viewChild(PartBoardComponent);
  protected steps = (
    [
      { direction: 'undo', name: 'Rückgängig', icon: UNDO_ICON.name },
      { direction: 'redo', name: 'Wiederholen', icon: REDO_ICON.name },
    ] as const
  ).map((step) => {
    const keys = parseKbdKeys(STEP_CHORDS[step.direction]).map((key) => kbdKeyLabel(key, this.platform));

    return { ...step, tooltip: `${step.name} (${keys.join(this.platform === 'apple' ? '' : '+')})` };
  });
  private canvasSize = signalElementDimensions(this.canvasElement);
  private labelWidthOf = labelWidthMeterOf(this.document);

  protected project = computed(() => this.bridge.project());
  protected selected = signal<string | null>(null);
  protected tool = signal<'move' | 'comment'>('move');
  private markPicks = signal<MarkPicks>(NOTHING_PICKED);
  private board = computed(() => this.markPicks().board);
  protected newProduct = signal<NewProductForm>(closedNewProductForm);
  protected agentOpen = signal(false);
  private agentDraft = signal<AgentSettings>({ cli: 'claude' });
  private agentSettingsView = signal<AgentSettingsView | null>(null);
  private agentFolderRequest: Promise<boolean> | null = null;
  protected agentFolderLoading = signal(false);
  protected agentCli = computed(() => this.agentDraft().cli);
  protected agentOptions = computed(() => this.agentSettingsView()?.[this.agentCli()]);
  protected agentOverrides = computed(() => {
    const draft = this.agentDraft();

    return draft.cli === 'claude'
      ? { model: draft.model, effort: draft.claudeEffort }
      : { model: draft.codexModel, effort: draft.codexEffort };
  });
  protected agentDefaultEffort = computed(() => {
    const view = this.agentSettingsView();
    const model = this.agentOverrides().model ?? this.agentOptions()?.model;

    return this.agentCli() === 'claude'
      ? view?.claude.models.find(({ name }) => name === model)?.effort
      : view?.codex.effort;
  });
  protected agentConfigDir = signal('');
  protected agentError = signal<string | null>(null);
  protected editorError = linkedSignal<string | undefined, string | null>({
    source: () => this.project()?.path,
    computation: () => null,
  });
  protected chooseBase = chooseNewProductBase;
  protected openForm = openNewProductForm;
  protected expanded = signal<ReadonlySet<number>>(new Set());
  private measuredHeights = signal(NO_HEIGHTS, { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  private renderedSections = signal<Record<string, FreeSectionMeta[]>>(
    {},
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private outlines = signal<PageOutlines>({});
  /** The rows of „Komponenten“ a person opened or folded, by tree value: a new state of the tree keeps them. */
  private foldedByHand = signal<ReadonlyMap<string, boolean>>(new Map());
  private outlinePick = computed(() => this.markPicks().outlinePick);
  protected entries = computed(() => {
    return productEntriesOf(this.project()?.products ?? [], Object.values(this.bridge.chats()));
  });
  private storedChat = computed<Chat | null>(() => {
    const key = this.selected();

    return key ? (this.bridge.chats()[key] ?? null) : null;
  });
  private storedDesign = computed<ChatDesign | null>(() => this.storedChat(), { equal: isSameDesign });
  private design = computed(() => {
    const design = this.storedDesign();

    return design && withRenderedSectionsOf(design, this.renderedSections());
  });

  protected chat = computed<Chat | null>(() => {
    const chat = this.storedChat();
    const design = this.design();

    return chat && design && { ...chat, page: design.page, pages: design.pages };
  });
  // Not inline as the source below: Angular reruns the computation for an equal key too, so each step the agent tells would end the wait.
  private chatPlace = computed(() => `${this.chat()?.key}:${this.chat()?.pageId}`);
  /** The page asked for that is not shown yet; whatever page comes ends the wait. */
  private askedPage = linkedSignal<string, { pageId: string } | null>({
    source: this.chatPlace,
    computation: () => null,
  });
  protected isPageAwaited = computed(() => this.askedPage() !== null);
  private product = computed<Product | null>(() => {
    const id = this.chat()?.productId;

    return this.project()?.products.find((product) => product.id === id) ?? null;
  });
  protected productName = computed(() => this.product()?.name ?? NEW_PRODUCT_LABEL);
  protected guided = computed(() => !!this.chat() && (!this.product() || this.product()?.step !== null));
  private reached = computed<GuideStep>(() => this.chat()?.step ?? 'start');
  private nodePick = computed(() => this.markPicks().nodePick);
  private explorer = computed(() => {
    const chat = this.chat();

    return chat ? explorerOf(chat.step, chat) : [];
  });
  private waitingNode = computed(() => {
    const chat = this.chat();

    return chat ? waitingNodeOf(chat) : null;
  });
  private selectedNode = computed(() => {
    const picked = this.nodePick();
    const requested = picked?.key === this.chat()?.key && picked?.current === this.reached() ? picked.step : null;

    return selectedNodeOf(this.explorer(), requested ?? this.waitingNode());
  });
  protected step = computed<GuideStep>(() =>
    nodeStepOf(this.reached()) === this.selectedNode() && !this.waitingNode() ? this.reached() : this.selectedNode(),
  );
  private shownPageName = computed(() => {
    const chat = this.chat();

    return chat?.pages.find((entry) => entry.id === chat.pageId)?.name ?? pageNameOf(chat?.page);
  });
  protected stepName = computed(() =>
    this.step() === 'startseite'
      ? this.shownPageName()
      : (GUIDE_STEPS.find((item) => item.id === this.step())?.name ?? ''),
  );
  private pendingReveal = signal<(RevealRequest & { key: string; pageId: string }) | null>(null);
  protected reveal = computed(() => {
    const request = this.pendingReveal();
    const chat = this.chat();

    return request && chat?.key === request.key && (chat.pageId ?? START_PAGE_ID) === request.pageId ? request : null;
  });
  private adoptReveal: {
    key: string;
    after?: boolean;
    targetId: string;
    number: number;
    id: string;
    section: string;
  } | null = null;
  private pickedPageRound: { key: string; pageId?: string | null; number: number } | null = null;
  protected adoptRefusal = signal<string | null>(null);
  private marks = 0;
  protected changeMode = computed(() => this.step() === 'startseite' && !!this.chat()?.page);
  private readonly seenRoundsByPage: PageRoundHistory = new Map();
  private markSource = computed<MarkSource>(() => {
    const chat = this.design();
    const scope = chat ? { key: chat.key, pageId: chat.pageId ?? START_PAGE_ID } : null;
    const rounds: MarkSource['rounds'] =
      chat?.page && scope
        ? [
            ...shownRoundsOf(chat.layoutRounds, chat.adoptedUpTo.startseite ?? null).map(({ number }) => ({
              kind: 'page' as const,
              targetId: scope.pageId,
              number,
            })),
            ...(chat.page?.split ? chat.sectionRounds : []).map((round) => ({
              kind: roundKindOf(round),
              targetId: round.section,
              number: round.number,
            })),
          ]
        : null;

    return { scope, step: this.step(), rounds, renamesBefore: chat?.renames.length ?? 0 };
  });
  private canvasMark = linkedSignal<MarkSource, CanvasMark>({
    source: this.markSource,
    computation: (source, previous) => markForRounds({ ...source, seenByPage: this.seenRoundsByPage }, previous),
  });
  private selectedDrawing = computed(() => this.drawingOf(this.canvasMark().selection));
  protected selection = computed(() => {
    const { selection } = this.canvasMark();
    const isGone = !!selection && selection.id.startsWith(drawingFrameOf('')) && !this.selectedDrawing();

    return isGone ? null : selection;
  });
  private sectionPick = computed(() => {
    const place = this.canvasMark().place;

    return place && 'section' in place ? place : null;
  });
  private componentPick = computed(() => {
    const place = this.canvasMark().place;

    return place && 'id' in place ? place : null;
  });
  public markedSection = computed(() => {
    const chat = this.design();
    const picked = this.sectionPick();

    return markedSectionOf({
      page: chat?.page,
      picked: this.changeMode() && picked?.pageId === (chat?.pageId ?? START_PAGE_ID) ? picked.section : null,
    });
  });
  private shownSection = computed(() => {
    const chat = this.design();
    const { shownSection } = this.canvasMark();

    return markedSectionOf({
      page: chat?.page,
      picked:
        this.changeMode() && shownSection?.pageId === (chat?.pageId ?? START_PAGE_ID) ? shownSection.section : null,
    });
  });
  public aloneComponent = computed(() => {
    const chat = this.design();
    const picked = this.componentPick();
    if (!chat || !picked || picked.key !== chat.key || !this.changeMode()) return null;
    if (picked.pageId !== (chat.pageId ?? START_PAGE_ID)) return null;
    const part = pickedComponentOf(pagePartsOf(chat.page), {
      id: picked.id,
      renames: chat.renames.slice(picked.renamesBefore),
    });
    const shown = part?.alone;

    return part && shown && (shown.desktop || shown.phone) && chat.page?.split
      ? { id: part.id, pickedId: picked.id, name: part.name, alone: shown }
      : null;
  });
  /** The section opened alone. */
  private aloneSection = computed(() => sectionOfPart(this.aloneComponent()?.id));
  protected readonly INPUTS_SECTION = 'eingaben';
  private shownInputs = signal<Record<string, ShownInputs>>({});
  private shownEntries = signal<Record<string, ShownEntries | null>>({});
  private triedKey = computed(() => {
    const { place } = this.canvasMark();
    const opened = this.aloneComponent()?.pickedId ?? (place && 'sdkRow' in place ? place.sdkRow : null);

    return opened && `${this.chat()?.key}:${this.chat()?.pageId}:${opened}`;
  });
  private openOwnKey = computed(() => {
    const alone = this.aloneComponent();

    return alone && `${this.selected()}:${alone.pickedId}`;
  });
  /** What leaves the drawings of the open component, as it was known when it was opened. */
  private ownLeaving = linkedSignal<string | null, LeavingDrawings>({
    source: this.openOwnKey,
    computation: () =>
      untracked(() => {
        const alone = this.aloneComponent();
        const productId = this.design()?.productId;

        return (alone && productId && this.bridge.sdkLeaving()[productId]?.parts[`own:${alone.id}`]) || {};
      }),
  });
  private firstDrawingId = computed(() => {
    const id = this.aloneComponent()?.id;

    return drawingsLeftOf(
      pagePartsOf(this.design()?.page).find((part) => part.id === id)?.drawings,
      this.ownLeaving(),
    )?.[0]?.id;
  });
  private markedPageSection = computed(
    () => this.chat()?.page?.sections.find((section) => section.id === this.markedSection()) ?? null,
  );
  /** The device whose drawing the page tree lists. */
  protected outlineDevice = signal<FrameOutline['device']>('desktop');
  private elementPick = signal<{ value: string; image?: string; drawing?: DrawingFile } | null>(null);
  /** The jumps to a component the person can take back, the last one at the end. */
  private jumps = signal<readonly Jump<ReturnType<typeof this.elementPick>>[]>([]);
  private jumpsBack = computed(() => {
    const chat = this.design();
    if (!chat) return [];

    return jumpsWithStart(this.jumps(), {
      page: (pageId) => !chat.pages.length || chat.pages.some(({ id }) => id === pageId),
      component: (id, renamesBefore) =>
        !!pickedComponentOf(pagePartsOf(chat.page), { id, renames: chat.renames.slice(renamesBefore) }),
    });
  });
  protected jumpBackName = computed(() => {
    const jump = this.jumpsBack().at(-1);
    const chat = this.design();
    if (!jump || !chat) return null;
    const { place } = jump.mark.canvas;
    const part =
      place && 'id' in place
        ? pickedComponentOf(pagePartsOf(chat.page), { id: place.id, renames: chat.renames.slice(place.renamesBefore) })
        : null;

    return part?.name ?? chat.pages.find(({ id }) => id === jump.pageId)?.name ?? this.shownPageName();
  });
  private askedComponent: string | null = null;
  /** The click on „Verwendet“ whose place is not in view yet. */
  private soughtKey = signal<string | null>(null);
  private soughtSet = computed(() => {
    const key = this.soughtKey();
    const picked = this.outlinePick();
    const chat = this.design();
    const file = chat?.page?.component?.file;
    const section = this.markedSection();
    if (!key || !picked?.set || !file || !section || this.step() !== 'startseite') return null;

    return picked.section === sectionNodeValueOf(chat.pageId, section)
      ? { key, file, section, paths: [], set: picked.set }
      : null;
  });
  protected soughtPlaces = computed<SoughtPlaces | null>(() => {
    const soughtSet = this.soughtSet();
    if (soughtSet) return soughtSet;
    const picked = this.sectionPick();
    const used = picked?.used;
    const chat = this.design();
    const file = chat?.page?.component?.file;
    if (!used || !file || picked.key !== chat.key || picked.pageId !== (chat.pageId ?? START_PAGE_ID)) return null;
    if (this.markedSection() !== picked.section || this.step() !== 'startseite' || this.selection()?.variant)
      return null;
    const row = usedRowsOf(chat.pages, used).find(
      ({ pageId, section }) => pageId === picked.pageId && section === picked.section,
    );

    return row ? { key: used.key, file, section: row.section, paths: row.places.map(({ path }) => path) } : null;
  });
  /** The uses that carry the mark on the shown device. */
  private markedUse = computed(() => {
    const sought = this.soughtPlaces();
    const used = this.sectionPick()?.used;
    const found = sought && this.outlines()[sought.file]?.[this.outlineDevice()]?.found;

    return used && found?.key === used.key && found.place ? { ...used, count: found.place.count } : null;
  });
  /** The section of the mark; empty when a component outside every section carries it. */
  private markedIn = computed(() => {
    const picked = this.sectionPick();
    const isBeside =
      this.changeMode() && picked?.section === '' && picked.pageId === (this.design()?.pageId ?? START_PAGE_ID);

    return isBeside ? '' : this.markedSection();
  });
  /** The inspected element while its section carries the mark: the component around it unfolds. */
  private inspectedPick = computed(
    () => {
      const picked = this.outlinePick();
      const at = picked?.inspected?.[0];
      const section = this.markedIn();

      return picked && at && section !== null && picked.section === rowsValueOf(this.design()?.pageId, section)
        ? { section: picked.section, at, value: picked.stood?.values.at(-1) }
        : null;
    },
    { equal: (a, b) => a?.section === b?.section && a?.at === b?.at && a?.value === b?.value },
  );
  /** What each drawn section holds, by the tree value of the section, and the pictures in no section, by that of „Aufbau“. */
  private outlineRows = computed(() => {
    const outlines = this.outlines();
    const inspected = this.inspectedPick();
    const device = this.outlineDevice();
    const images = this.design()?.images ?? [];

    return new Map(
      (this.design()?.pages ?? []).flatMap(({ id: pageId, page }) => {
        const names = new Map((page?.components ?? []).map((component) => [component.id, component.name]));

        const file = page?.component?.file;
        const isDrawn = file !== undefined && !!outlines[file];
        const drawings = new Set(page?.drawings?.map(({ id }) => drawingFrameOf(id)));
        const sections = (page?.sections ?? []).map(({ id }) => ({
          id,
          entries: withDrawingsOf(sectionOutlineOf(outlines, { file, id, device }), drawings),
          drawn: [
            ...sectionOutlineOf(outlines, { file, id, device: 'desktop' }),
            ...sectionOutlineOf(outlines, { file, id, device: 'phone' }),
          ],
          decorativeImages: sectionDecorativeImagesOf(outlines, { file, id }),
        }));
        const imagesAt = (isAt: (sectionId: string) => boolean) =>
          isDrawn ? images.filter(({ uses }) => uses.some((use) => use.pageId === pageId && isAt(use.sectionId))) : [];
        const besideSections = withUndrawnImages(
          withDrawingsOf(sectionOutlineOf(outlines, { file, id: '', device }), drawings),
          {
            images: imagesAt((sectionId) => !sections.some(({ id }) => id === sectionId)),
            drawn: sections.flatMap(({ drawn }) => drawn),
            decorativeImages: sectionDecorativeImagesOf(outlines, { file, id: '' }),
          },
        );
        const pageRow = outlineNodeValueOf(pageId);

        return [
          ...sections.map(({ id, entries, drawn, decorativeImages }): [string, OutlineRow[]] => {
            const parent = sectionNodeValueOf(pageId, id);
            const shown = withUndrawnImages(entries, {
              images: imagesAt((sectionId) => sectionId === id),
              drawn,
              decorativeImages,
            });

            const unfolded = inspected?.section === parent ? inspected : undefined;

            return [parent, outlineRowsOf(shown, { parent, names, unfolded })];
          }),
          [pageRow, outlineRowsOf(besideSections, { parent: pageRow, names })] satisfies [string, OutlineRow[]],
        ];
      }),
    );
  });
  private markedPlaces = computed(() => {
    const section = this.markedIn();
    const rows = this.outlineRows().get(rowsValueOf(this.design()?.pageId, section ?? '')) ?? [];
    const found = (section !== null ? (this.sectionPick()?.components ?? []) : []).map((place) => ({
      place,
      way: outlineWayTo(rows, place).filter(({ component }) => component),
    }));
    const lost = found.findIndex(({ way }) => !way.length);

    return lost < 0 ? found : found.slice(0, lost);
  });
  /** The component place marked in the page, with its row under „Aufbau“. */
  protected markedPlace = computed(() => {
    const { place, way = [] } = this.markedPlaces().at(-1) ?? {};
    const rows = this.outlineRows().get(rowsValueOf(this.design()?.pageId, this.markedIn() ?? '')) ?? [];
    const row = way.at(-1);
    if (!place || !row || this.step() !== 'startseite' || this.selection()?.variant) return null;

    const label = wayLineOf(way.map((above) => above.label));

    return {
      id: place.id,
      at: place.at,
      value: row.value,
      label,
      selector: alikeUseSelectorOf(rows, way),
      places: row.places ?? [],
      ...(place.opened && { opened: [place.opened, ...(row.opened ?? [])] }),
    };
  });
  /** The rows down to the marked element of the page; empty when a component or a section carries the mark. */
  private inspectedWay = computed(() => {
    const picked = this.outlinePick();
    const section = this.markedIn();
    if (!picked?.inspected || section === null || this.step() !== 'startseite' || this.selection()?.variant) return [];
    if (picked.section !== rowsValueOf(this.design()?.pageId, section)) return [];
    const way = outlineSelectionWayOf(this.outlineRows().get(picked.section) ?? [], picked);

    return way.at(-1)?.component ? [] : way;
  });
  /** The component a wish about the mark goes to. */
  private markedComponentId = computed(() => {
    const use = this.markedUse();

    return use?.kind === 'product' ? use.id : (this.markedPlace()?.id ?? null);
  });
  private markedNames = computed(() => {
    const use = this.markedUse();
    const place = this.markedPlace();
    const inspected = this.inspectedWay();
    const open = this.sectionPick()?.open ? [OPEN_WORDS] : [];
    if (inspected.length) return inspected.map(({ label }) => label);

    return [use ? markedUseLabelOf(use, place) : place?.label, ...open];
  });
  protected markedComponent = computed(() => {
    const marked = this.markedPlace();

    return (
      marked && {
        id: marked.id,
        places: [marked.at, ...marked.places],
        ...(marked.opened && { opened: marked.opened }),
      }
    );
  });
  private componentTree = computed(() => componentTreeOf(this.design()?.pages ?? []));
  private componentRows = computed(() => flatComponentRowsOf(this.componentTree()));
  protected aloneSdkRow = computed(() => {
    const { place } = this.canvasMark();
    const chat = this.design();
    if (!chat || !place || !('sdkRow' in place) || !this.changeMode()) return null;
    if (place.key !== chat.key || place.pageId !== (chat.pageId ?? START_PAGE_ID)) return null;

    return this.componentRows().find(({ value }) => value === place.sdkRow) ?? null;
  });
  private usedRows = computed(() => {
    const pages = this.chat()?.pages ?? [];
    const shown = this.board();
    if (shown) return shown.view === 'daten' && shown.id ? usedRowsOfSet(this.chat()?.dataSets ?? [], shown.id) : [];
    const alone = this.aloneComponent();
    if (alone) return usedRowsOf(pages, { kind: 'product', id: alone.id });
    const sdkRow = this.aloneSdkRow();

    return sdkRow ? usedRowsOf(pages, { kind: 'sdk', id: sdkPartIdOf(sdkRow.value) }) : [];
  });
  private aloneSdkValue = computed(() => this.aloneSdkRow()?.value ?? null);
  private alonePart = computed(() => {
    const id = this.aloneComponent()?.id;

    return id ? pagePartsOf(this.design()?.page).find((part) => part.id === id) : undefined;
  });
  /** Whether main has no place to draw the open component from, or none that still stands. */
  private isPlaceMissing = computed(() => {
    const part = this.alonePart();

    return !!part && (!part.drawings || !!part.drawings[0]?.isPlaceGone);
  });
  private isSizedByPlace = computed(() => !!this.alonePart()?.drawings?.some((one) => one.isSizedByPlace));
  private timesDesignChanged = signal(0);
  private placeSizes = signal<Readonly<Record<string, DrawingPlace & { designChange: number }>>>({});
  private placeSize = computed(() => {
    const id = this.aloneComponent()?.id;

    return (id && this.placeSizes()[`${this.design()?.productId}:${id}`]) || null;
  });
  /** Whether the place of the open component has to be measured: it is missing, or older than the design. */
  private isPlaceWanted = computed(() => {
    const part = this.alonePart();
    const size = this.placeSize();
    // Order: the canvas draws a changed design before main tells its new stand, so the stand alone would pass an old size.
    const isSizeOld =
      this.isSizedByPlace() && (size?.stand !== part?.placeStand || size?.designChange !== this.timesDesignChanged());

    return this.isPlaceMissing() || !!part?.drawings?.[0]?.isPlaceOld || isSizeOld;
  });
  private drawnUses = linkedSignal<string | null, Record<string, SdkDrawn>>({
    source: () => this.aloneSdkValue() ?? (this.triedKey() && `${this.triedKey()}:${this.isPlaceMissing()}`),
    computation: () => ({}),
  });
  /** The page each device shows the open component from. */
  private aloneFrames = computed(() => {
    const alone = this.aloneComponent();
    const chat = this.design();

    return alone && chat
      ? componentFramesOf(chat.pages, {
          id: alone.id,
          pickedId: alone.pickedId,
          openPageId: chat.pageId ?? START_PAGE_ID,
        })
      : null;
  });
  /** What the place of the open component is sought for: after an edit of the design, its data or its places the pages are measured anew. */
  private placeSoughtFor = computed(() => {
    const isWanted = this.isPlaceWanted();
    const id = this.aloneComponent()?.id;
    const design = this.design();
    const places =
      isWanted &&
      design?.pages.map(({ page }) => [
        pagePartsOf(page).find((part) => part.id === id)?.places,
        page?.component?.error,
      ]);

    return JSON.stringify([
      this.triedKey(),
      isWanted,
      isWanted && [this.timesDesignChanged(), this.alonePart()?.placeStand, design?.dataSets],
      places,
    ]);
  });
  private measureAttempt = linkedSignal<string, number>({
    source: this.placeSoughtFor,
    computation: () => 0,
  });
  private measuredPages = linkedSignal<string, Record<string, SdkDrawn>>({
    source: () => `${this.placeSoughtFor()}:${this.measureAttempt()}`,
    computation: () => ({}),
  });
  /** The page measured now for the place the open component is drawn from; null once it is known or no page shows it. */
  private measureFrame = computed(() => {
    const alone = this.aloneComponent();
    const chat = this.design();
    if (!alone || !chat || !this.isPlaceWanted() || this.measureAttempt() >= MEASURE_ATTEMPTS) return null;

    return measureFrameOf(chat.pages, {
      id: alone.id,
      pickedId: alone.pickedId,
      stand: this.alonePart()?.placeStand,
      attempt: this.measureAttempt(),
      drawn: this.measuredPages(),
    });
  });
  private repeatedErrors = linkedSignal<ReturnType<CanvasComponent['viewErrors']>, RepeatedErrors | null>({
    source: () => (this.aloneComponent() ? (this.canvas()?.viewErrors() ?? {}) : {}),
    computation: (errors, before) => repeatedErrorsOf(errors, before?.value ?? null),
  });
  /** The frame that says why the open component has no place, once every page is measured. */
  private placelessFrame = computed(() => {
    const alone = this.aloneComponent();
    const chat = this.design();
    if (!alone || !chat || !this.isPlaceMissing() || this.measureFrame()) return null;

    return placelessFrameOf(chat.pages, {
      id: alone.id,
      pickedId: alone.pickedId,
      stand: this.alonePart()?.placeStand,
      attempt: this.measureAttempt(),
      openPageId: chat.pageId ?? START_PAGE_ID,
      drawn: this.measuredPages(),
    });
  });
  protected isMeasuring = computed(() => !!this.measureFrame());
  private measuredPlace = computed<DrawingPlace | null>(
    () => {
      const frame = this.measureFrame();
      const component = this.aloneComponent()?.id;
      const place = frame && this.measuredPages()[frame.id]?.place;

      return place && component
        ? { component, page: frame.pageId, device: frame.device, stand: this.alonePart()?.placeStand, ...place }
        : null;
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private askedAt = signal<AskedPlace | null>(null);
  private canvasState = computed(() =>
    canvasOf(this.design(), {
      step: this.step(),
      roundSection: this.aloneSection() ?? this.shownSection(),
      roundComponent: this.aloneComponent()?.id ?? null,
      ownView: this.componentPick()?.from === undefined ? this.aloneFrames() : null,
      askedAt: this.askedAt(),
    }),
  );
  // Not inline as the source below: Angular reruns the computation for an equal key too, so each state would change the open view.
  private openSdkKey = computed(() => {
    const value = this.aloneSdkValue();

    return value && `${this.selected()}:${value}`;
  });
  private toldSdkLeaving = computed<ToldLeaving>(
    () => {
      const value = this.aloneSdkValue();
      const told = this.bridge.sdkLeaving()[this.design()?.productId ?? ''];
      const id = value && sdkPartIdOf(value);
      const waiting = id ? told?.waiting[id] : undefined;
      const answer = id ? told?.parts[id] : undefined;

      return {
        leaving: waiting ?? answer ?? {},
        isWaiting: !!waiting,
        choices: id && !waiting && answer ? told?.choices[id] : undefined,
      };
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  /** What leaves the drawings of the open SDK component: the first answer since it was opened and the one after Studio chose another use, until then all but its use at rest. */
  private sdkLeaving = linkedSignal<{ key: string | null; told: ToldLeaving }, ToldLeaving>({
    source: () => ({ key: this.openSdkKey(), told: this.toldSdkLeaving() }),
    computation: ({ key, told }, previous) => {
      const isHeld = previous && previous.source.key === key && !previous.value.isWaiting;
      const isChosenAnew = told.choices !== undefined && told.choices !== (previous?.value.choices ?? 0);

      return isHeld && !isChosenAnew ? previous.value : told;
    },
  });
  private sdkDrawn = computed(() => {
    const row = this.aloneSdkRow();
    const id = row && sdkPartIdOf(row.value);
    const { leaving } = this.sdkLeaving();

    return (
      (this.design()?.pages ?? []).flatMap(({ page }) => {
        const part = page?.component && page.sdkParts?.find((one) => one.id === id && one.drawings);

        if (!page || !part) return [];
        const drawings = drawingsLeftOf(part.drawings, leaving);

        return [{ part: { ...part, drawings }, page, leaving }];
      })[0] ?? null
    );
  });
  private pickedSdkName = linkedSignal<string | null, string | null>({
    source: this.triedKey,
    computation: () => null,
  });
  private markedSdkDrawing = computed(() => {
    const part = this.sdkDrawn()?.part;

    return (
      part?.drawings?.find(({ id }) => `${drawnFrameOf(`sdk-${part.id}`, id)}:desktop` === this.pickedSdkName()) ?? null
    );
  });
  /** What the tried values belong to: of a component with drawings the first one, of an SDK component the one its name was clicked of. */
  private triedOn = computed(
    () =>
      this.triedKey() &&
      [
        this.triedKey(),
        this.firstDrawingId() ?? (this.markedSdkDrawing() ?? this.sdkDrawn()?.part.drawings?.[0])?.id,
      ].join(':'),
  );
  /** The values tried out on the component opened alone; another component, another first drawing or leaving it drops them. */
  public triedValues = linkedSignal<string | null, Record<string, InputValue>>({
    source: this.triedOn,
    computation: () => ({}),
  });
  private triedEntry = linkedSignal<string | null, number | null>({
    source: this.triedOn,
    computation: () => null,
  });
  private sdkFrames = computed(() => {
    const row = this.aloneSdkRow();
    if (this.sdkDrawn()) return [];

    return row && sdkFramesOf(row.uses ?? [], { part: sdkPartIdOf(row.value), drawn: this.drawnUses() });
  });
  private answeredSdkInputs = computed(() => {
    const row = this.aloneSdkRow();
    const chat = this.design();
    const current = this.canvasState().current;
    if (!row || !chat) return null;
    const id = sdkPartIdOf(row.value);
    const parts = chat.pages.flatMap(({ page }) => page?.sdkParts?.find((part) => part.id === id) ?? []);
    const frames = this.sdkFrames() ?? [];
    const drawn = this.sdkDrawn()?.part;
    const marked = this.markedSdkDrawing();
    const drawnKind = (marked ?? drawn?.drawings?.[0])?.kind;
    if (!areFramesAnswered(frames, this.drawnUses()) && !this.canvas()?.frameErrors().length) return null;
    const kinds = new Set([
      ...(drawnKind ? [drawnKind] : []),
      ...frames.flatMap(({ places }) => places.map(({ kind }) => kind)),
    ]);
    const definitions = new Map(
      [...kinds].flatMap((kind) =>
        (parts.find(({ inputFields }) => inputFields?.[kind])?.inputFields?.[kind] ?? []).map(
          (definition) => [definition.key, definition] as const,
        ),
      ),
    );

    return sdkInputsOf([...definitions.values()], {
      shown: drawn
        ? marked
          ? [marked.inputs]
          : [drawn.inputStarts?.[drawnKind ?? ''] ?? {}]
        : frames.flatMap(({ device, key }) => {
            const inputs = this.shownInputs()[`${device}:${key}`];

            return inputs ? [inputs] : [];
          }),
      themes: current
        ? productThemesOf(current.direction, current.palette ?? null).colorThemes.map(({ name }) => name)
        : [],
    });
  });
  /** The inputs of the open SDK component with the values all its shown uses share; the last ones while a use is still being drawn. */
  private sdkInputs = linkedSignal<{ key: string | null; inputs: InputTrial | null }, InputTrial | null>({
    source: () => ({ key: this.aloneSdkRow() && this.triedKey(), inputs: this.answeredSdkInputs() }),
    computation: ({ key, inputs }, previous) => inputs ?? (key && previous?.source.key === key ? previous.value : null),
  });
  private sdkEntries = computed(() => {
    const entriesAt = this.shownEntries();

    return (this.sdkFrames() ?? []).flatMap(({ device, key }) => {
      const entries = entriesAt[`${device}:${key}`];

      return entries && entries.rows.length > 1 ? [{ key, entries }] : [];
    })[0];
  });
  protected inputTrial = computed(() => {
    const tried = this.triedValues();
    const sdkTrial = this.sdkInputs();
    const chosen = this.triedEntry();
    const entriesAt = this.shownEntries();
    if (sdkTrial) return triedWith(withEntries(sdkTrial, { entries: this.sdkEntries()?.entries, chosen }), tried);
    const alone = this.aloneComponent();
    if (!alone) return null;
    const { desktop, phone } = this.aloneFrames() ?? {};
    const shown = this.shownInputs();
    const given = shown[`desktop:${desktop?.alone}`] ?? shown[`phone:${phone?.alone}`];
    const part = pagePartsOf((desktop ?? phone)?.page).find(({ id }) => id === alone.id);

    const entries = entriesAt[`desktop:${desktop?.alone}`] ?? entriesAt[`phone:${phone?.alone}`];

    return triedWith(withEntries(componentInputsOf(part, given), { entries, chosen }), tried);
  });
  private sdkTried = computed(
    () => {
      const trial = this.aloneSdkRow() && this.inputTrial();

      if (!trial) return { values: {} };
      const { values, entry } = triedInputsOf(trial);
      const key = this.sdkEntries()?.key;

      return { values, ...(entry !== undefined && key && { entry: { key, at: entry } }) };
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  protected hasTriedInputs = computed(() => {
    const trial = this.inputTrial();

    return !!trial && inputValuesChanged(trial);
  });
  private pageTrial = computed(
    () => {
      const trial = this.inputTrial();

      const frames = this.aloneFrames();
      if (!trial?.fields.length || !frames) return {};
      const tried = triedInputsOf(trial);
      const id = this.aloneComponent()?.id;
      const trialOn = (device: 'desktop' | 'phone') => {
        const part = pagePartsOf(frames[device]?.page).find((part) => part.id === id);

        return { use: componentInputsOf(part).startUse, ...tried };
      };

      return { desktop: trialOn('desktop'), phone: trialOn('phone') };
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  /** The drawing the open component stands as; null while it has none. */
  private openDrawing = computed(() => {
    const frames = this.aloneFrames();
    const page = (frames?.desktop ?? frames?.phone)?.page;

    const part = pagePartsOf(page).find(({ id }) => id === this.aloneComponent()?.id);
    const [first, ...others] = drawingsLeftOf(part?.drawings, this.ownLeaving()) ?? [];
    const drawing = first?.isTriedOnly ? (others.find(({ isRest }) => isRest) ?? others[0] ?? first) : first;

    return drawing && (!drawing.isPlaceGone || this.isMeasuring()) ? drawing : null;
  });
  /** The one device the open component, or the note that it has no place, is drawn on. */
  private drawingDevice = computed(() => {
    const drawing = this.openDrawing();

    return drawing ? (drawing.device ?? 'desktop') : (this.placelessFrame()?.device ?? null);
  });
  private shownDevice = computed(() => this.drawingDevice() ?? this.outlineDevice());
  /** What the component standing alone holds on the shown device. */
  private elementOutline = computed(() => {
    const alone = this.aloneComponent();
    const shown = this.aloneFrames();
    const drawing = this.openDrawing();
    const device = this.shownDevice();
    const frame = drawing ? (shown?.desktop ?? shown?.phone) : shown?.[device];
    const page = frame?.page ?? this.design()?.page;
    const file = drawing?.file ?? page?.component?.file;
    if (!alone || !page || !file) return null;

    return this.drawingOutlineOf({ file, device }, { id: alone.id, page, isDrawn: !!frame });
  });
  /** What the drawing holds that carries the mark: the first one, or the one that was clicked. */
  private pickedOutline = computed(() => {
    const drawing = this.elementPick()?.drawing;

    return drawing ? this.furtherOutlineOf(drawing) : this.elementOutline();
  });
  private outlinePending = computed(() => {
    const alone = this.aloneComponent();
    const outline = this.elementOutline();

    return (
      !!alone &&
      !!outline &&
      !this.placelessFrame() &&
      !!(this.aloneFrames()?.desktop ?? this.aloneFrames()?.phone) &&
      !isComponentOutlined(this.outlines(), outline)
    );
  });
  private elementWay = computed(() => {
    const picked = this.elementPick();

    return picked ? outlineSelectionWayOf(this.pickedOutline()?.rows ?? [], picked) : [];
  });
  private elementRow = computed(() => this.elementWay().at(-1) ?? null);
  /** The selector of the marked element, or of a marked component whose name others have too; only the agent gets it. */
  private markedSelector = computed(() => {
    if (this.step() !== 'startseite') return null;
    const row = this.elementRow() ?? (this.aloneComponent() ? null : this.inspectedWay().at(-1));
    if (row) return row.selector ?? null;

    return this.aloneComponent() || this.markedUse() ? null : (this.markedPlace()?.selector ?? null);
  });
  /** The row of „Aufbau“ for the marked element; null when it may be none of the rows, or more than one. */
  protected elementRowValue = computed(() => {
    const value = this.elementRow()?.value;
    const first = this.elementOutline();
    const picked = this.pickedOutline();
    if (!value || !first || !picked) return null;

    return first === picked ? value : (outlineTwinOf(value, { from: picked, to: first })?.value ?? null);
  });
  protected markedElement = computed(() => {
    const at = this.inspectedWay().at(-1)?.at;
    const open = this.sectionPick()?.open;
    const isOpenMarked = open && this.markedIn() !== null && this.step() === 'startseite' && !this.selection()?.variant;
    if (at) return { at, ...(isOpenMarked && { open: open.key }) };
    if (isOpenMarked) return { open: open.key, ...(open.isInside && { isInside: true as const }) };
    const outline = this.pickedOutline();
    const path = markedPathOf(this.elementRow());

    return outline && path ? { file: outline.file, device: outline.device, component: outline.id, path } : null;
  });
  private componentRowValue = computed(() => {
    const sdkRow = this.aloneSdkRow();
    if (sdkRow) return sdkRow.value;
    const alone = this.aloneComponent();
    const outlinePick = this.outlinePick();
    if (alone) return this.componentRows().find((row) => row.component === alone.id)?.value ?? null;

    return outlinePick &&
      isComponentTreeValue(outlinePick.value) &&
      outlinePick.section === sectionNodeValueOf(this.chat()?.pageId, this.markedSection() ?? '')
      ? outlinePick.value
      : null;
  });
  private flatOutlineRows = computed(() => {
    const flat = (rows: OutlineRow[]): OutlineRow[] => rows.flatMap((row) => [row, ...flat(row.children)]);

    return flat([...[...this.outlineRows().values()].flat(), ...(this.elementOutline()?.rows ?? [])]);
  });
  /** The tree values of the rows that lead to a component. */
  protected componentValues = computed(() => {
    const rows = [...this.componentRows(), ...this.flatOutlineRows()];

    return new Set<unknown>(rows.flatMap((row) => (row.component ? [row.value] : [])));
  });
  private useCounts = computed(
    () =>
      new Map<unknown, number>(this.flatOutlineRows().flatMap(({ value, count }) => (count ? [[value, count]] : []))),
  );
  private shownPage = computed(() =>
    this.explorer()
      .flatMap((group) => group.nodes)
      .find(
        (item) =>
          this.selectedNode() === 'startseite' && nodeValueOf(item) === pageNodeValueOf(this.chat()?.pageId ?? null),
      ),
  );
  private variantPages = computed(
    () =>
      new Set<unknown>(
        this.chat()?.pages.flatMap(({ id, openRounds }) => (openRounds?.length ? [pageNodeValueOf(id)] : [])),
      ),
  );
  private openRounds = computed(() => {
    const chat = this.chat();

    return chat?.pages.find(({ id }) => id === (chat.pageId ?? START_PAGE_ID))?.openRounds ?? [];
  });
  protected roundsElsewhere = computed(() => {
    const chat = this.chat();

    return chat ? roundsElsewhereOf(chat.pages, chat.pageId ?? START_PAGE_ID) : [];
  });
  private partRows = computed(() => {
    const elements = this.elementOutline();
    if (elements) return elements.rows.map((row) => ({ ...row, disabled: false }));
    if (this.aloneSdkRow()) return [];
    const page = this.shownPage();
    if (!page) return [];
    const rows = this.outlineRows();
    const device = this.outlineDevice();
    const sections = [...page.sections, ...page.elements].filter(({ only }) => !only || only === device);

    return [
      ...sections.map(({ id, name, state }) => {
        const value = sectionNodeValueOf(page.pageId, id);

        const children = rows.get(value) ?? [];

        return { value, label: name, disabled: state === 'open', set: looseSetOf(children), children };
      }),
      ...(rows.get(outlineNodeValueOf(page.pageId ?? START_PAGE_ID)) ?? []).map((row) => ({ ...row, disabled: false })),
    ];
  });
  /** The rows of „Aufbau“ on its device: what the open component holds, or the page's sections and the pictures beside them. */
  private outlineTree = computed(() =>
    withVariantRowsOf(this.partRows(), {
      rounds: this.aloneSdkRow() ? [] : this.openRounds(),
      alone: this.elementOutline()?.id ?? null,
      nameOf: ({ kind, targetId }) =>
        kind === 'component'
          ? this.chat()?.page?.components?.find(({ id }) => id === targetId)?.name
          : (sectionNameOf(this.chat(), targetId) ?? undefined),
      sectionValueOf: (id) => sectionNodeValueOf(this.chat()?.pageId, id),
    }),
  );
  /** The data set of each repeat in „Aufbau“, by the tree value of its row. */
  protected rowSets = computed(() => {
    const chat = this.chat();

    return setsOfRows(this.outlineTree(), {
      dataSets: chat?.dataSets ?? [],
      pageId: chat?.pageId ?? START_PAGE_ID,
    });
  });
  /** The marked row of „Aufbau“; a mark without a row of its own stands on the nearest one above it. */
  private outlineValue = computed(() => {
    if (this.elementOutline()) return this.elementRowValue();
    const picked = this.outlinePick();
    const rows = picked ? (this.outlineRows().get(picked.section) ?? []) : [];
    const pickedValue = (picked && outlineSelectionWayOf(rows, picked).at(-1)?.value) ?? null;
    if (this.board()) return pickedValue;
    const marked = this.selectedNode() === 'startseite' ? this.markedSection() : null;
    if (this.componentRowValue()) return null;
    if (!marked) {
      const beside = this.markedPlace();
      if (beside && this.selectedNode() === 'startseite') return beside.value;
      const drawing = picked && outlineRowIn(rows, picked.value)?.drawing;
      const isShown =
        !!drawing &&
        drawing === this.selection()?.id &&
        picked.section === outlineNodeValueOf(this.chat()?.pageId ?? START_PAGE_ID);

      return isShown ? pickedValue : null;
    }
    const section = sectionNodeValueOf(this.chat()?.pageId ?? null, marked);

    return (picked?.section === section ? pickedValue : null) ?? this.markedPlace()?.value ?? section;
  });
  private openRows = linkedSignal<OpenRowsSource, OpenRowsState>({
    source: () => ({
      scope: JSON.stringify([this.chat()?.key, this.chat()?.pageId]),
      component: this.elementOutline()?.id ?? null,
      rows: this.outlineTree(),
      value: this.outlineValue(),
    }),
    computation: nextOpenRows,
  });
  protected openOutlineRows = computed(() => openValuesOf(this.openRows(), this.outlineTree()), {
    equal: (a, b) => a.join('\n') === b.join('\n'),
  });
  private keepTreeSource = treeSourceKeeper();
  private explorerSources = computed(
    () =>
      explorerSourcesOf({
        selectedNode: this.selectedNode,
        chat: this.chat,
        board: this.board,
        componentRowValue: this.componentRowValue,
        foldedByHand: () => untracked(this.foldedByHand),
        markedSection: this.markedSection,
        selectedId: () => this.selection()?.id ?? null,
        explorer: this.explorer,
        shownPage: this.shownPage,
        outlineTree: this.outlineTree,
        outlineValue: this.outlineValue,
        aloneSdkRow: this.aloneSdkRow,
        componentTree: this.componentTree,
        componentRows: this.componentRows,
        usedRows: this.usedRows,
      }).map((group) => this.keepTreeSource(group)),
    { equal: sameTreeGroups },
  );
  protected explorerSections = computed(() => [
    ...this.explorerSources(),
    ...(triedFieldsOf(this.inputTrial()).length ? [{ id: this.INPUTS_SECTION, name: 'Eingaben' }] : []),
  ]);
  private sectionViewsKept = signal<Record<string, Record<string, SectionView>>>({});
  private sectionViewsKey = computed(
    () => `${this.project()?.path ?? ''}:${this.chat()?.productId ?? this.selected()}`,
  );
  /** The height and folded state of the explorer sections of the shown product. */
  protected sectionViews = computed(
    () =>
      this.sectionViewsKept()[this.sectionViewsKey()] ??
      this.project()?.view.sections[this.chat()?.productId ?? ''] ??
      {},
  );
  private adoptedUpTo = computed(() => {
    const { adoptedRound } = this.canvasState();
    if (adoptedRound === null && this.canvasState().current) return null;

    return this.design()?.adoptedUpTo[this.step()] ?? adoptedRound;
  });
  private shownRounds = computed(() => shownRoundsOf(this.canvasState().rounds, this.adoptedUpTo()));
  protected viewTarget = computed<ViewTarget | null>(() => {
    const productId = this.design()?.productId;

    return productId ? { productId, step: this.step(), pageId: this.design()?.pageId ?? null } : null;
  });
  private heights = computed<Readonly<Record<string, number>>>(() =>
    heightsOfPage(this.measuredHeights(), canvasScopeOf(this.viewTarget(), this.step())),
  );
  private usePageWidth = computed(() => {
    const alone = this.aloneComponent();
    const drawing = this.openDrawing();
    if (!alone || !drawing || (drawing.name && !isUseDrawing(alone.id, drawing.id))) return undefined;

    return this.heights()[alonePageWidthKeyOf(`${drawnFrameOfComponent(alone, drawing.id)}:desktop`)];
  });
  protected drawnOn = linkedSignal<
    { device: FrameOutline['device'] | null; pageWidth: number | undefined; isPreparing: boolean },
    FrameOutline['device'] | null
  >({
    source: () => ({
      device: this.drawingDevice(),
      pageWidth: this.usePageWidth(),
      isPreparing: this.canvas()?.isPreparing() ?? false,
    }),
    computation: ({ device, pageWidth, isPreparing }, previous) => {
      if (pageWidth === PAGE_PHONE_W) return 'phone';

      return device && isPreparing ? (previous?.value ?? null) : device;
    },
  });
  private sdkRoom = computed(() => {
    const width = this.canvasSize().client?.width;

    return width ? width - CANVAS_PADDING * 2 : null;
  });
  private openSdkView = computed(() => {
    const value = this.aloneSdkValue();

    return value && `${value}${this.sdkLeaving().isWaiting ? ':rest' : ''}`;
  });
  protected fitKey = computed(
    () =>
      `${this.selected()}:${this.step()}:${this.chat()?.pageId ?? ''}:${this.changeMode() ? '' : this.shownRounds().length}:${this.canvasState().current?.id ?? ''}:${this.canvasState().adoptedRound ?? ''}:${this.changeMode() ? '' : (this.markedSection() ?? '')}:${this.aloneComponent()?.pickedId ?? this.openSdkView() ?? ''}`,
  );
  private restViewKey = computed(() => {
    const alone = this.aloneComponent();
    const drawing = alone && [alone.pickedId, alone.id, this.firstDrawingId()].join(':');

    return `${this.selected()}:${this.step()}:${this.chat()?.pageId ?? ''}:${drawing ?? this.openSdkView() ?? ''}`;
  });
  /** Not for drawings that are shown already: the measured page would be seen beside them. */
  private isMeasuredBeside = computed(
    () => this.isMeasuring() && this.isSizedByPlace() && !this.canvas()?.shows(this.restViewKey()),
  );
  protected layoutAt = computed(() =>
    layoutAtOf({
      canvasState: this.canvasState,
      aloneSdkRow: this.aloneSdkRow,
      sdkFrames: this.sdkFrames,
      sdkDrawn: this.sdkDrawn,
      ownLeaving: this.ownLeaving,
      markedSdkDrawing: this.markedSdkDrawing,
      sdkTried: this.sdkTried,
      design: this.design,
      heights: this.heights,
      sdkRoom: this.sdkRoom,
      labelWidthOf: this.labelWidthOf,
      aloneComponent: this.aloneComponent,
      aloneFrames: this.aloneFrames,
      placeSize: this.placeSize,
      measureFrame: this.measureFrame,
      isMeasuredBeside: this.isMeasuredBeside,
      placelessFrame: this.placelessFrame,
      repeatedErrors: this.repeatedErrors,
      pageTrial: this.pageTrial,
      expanded: this.expanded,
      markedSection: this.markedIn,
      step: this.step,
      adoptedUpTo: this.adoptedUpTo,
    }),
  );
  protected hasPrototype = computed(
    () => !this.board() && !!prototypeSourceOf(this.layoutAt()(1), this.selection()?.id ?? null),
  );
  protected viewKey = computed(
    () => `${this.restViewKey()}${this.isMeasuring() && !this.isMeasuredBeside() ? ':measured' : ''}`,
  );
  /** A board stays until the view that follows it stands on the canvas. */
  protected shownBoard = linkedSignal<
    { board: MarkPicks['board']; isViewReady: boolean; product: string | null },
    MarkPicks['board']
  >({
    source: () => ({
      board: this.board(),
      isViewReady: !this.isPageAwaited() && (this.canvas()?.shows(this.viewKey()) ?? true),
      product: this.selected(),
    }),
    computation: ({ board, isViewReady, product }, previous) =>
      board ?? (isViewReady || previous?.source.product !== product ? null : previous.value),
  });
  protected boardViewName = computed(() => {
    const shown = this.shownBoard();

    return shown ? boardViewNameOf(shown.view) : '';
  });
  protected boardItemName = computed(() => {
    const shown = this.shownBoard();
    const chat = this.chat();

    return shown && chat ? boardItemNameOf(shown, chat) : null;
  });
  protected savedView = computed(() => {
    const target = this.viewTarget();

    return target ? (this.bridge.remembered()?.zooms[zoomKeyOf(target)] ?? null) : null;
  });
  protected focusRow = computed(() => {
    if (this.changeMode()) return null;
    const newest = this.shownRounds().at(-1);
    if (newest) return roundRowIdOf(newest);

    return this.adoptedUpTo() === null || !this.canvasState().current ? null : 'current';
  });
  protected newRound = computed(() => {
    const chat = this.chat();
    const newest = this.shownRounds().at(-1);
    const hasPageRound = this.step() === 'startseite' && !!newest;
    if (!chat || !(this.changeMode() || hasPageRound)) return null;

    return {
      count: openRoundKeysOf(chat).length,
      key: openRoundsKeyOf(chat),
      isStep: chat.isRoundStep,
      row: newest ? roundRowIdOf(newest) : null,
      device: this.outlineDevice(),
    };
  });
  protected chatContext = computed(() => this.contextOf());
  private newSectionVariant = computed(() => {
    const variant = this.selection()?.variant;

    return variant?.kind === 'new' ? variant : null;
  });
  protected replies = computed<ChatReplies | null>(() => {
    const key = this.chat()?.key;
    const page = this.canvasState().current?.page;
    const marked = page?.sections.find(({ id }) => id === (this.aloneSection() ?? this.markedSection())) ?? null;
    // The open question already offers these wishes.
    const asked = this.chat()?.items.some((item) => item.kind === 'questions' && item.next && !item.answered);
    const open = asked ? [] : (this.chat()?.openWishes ?? []);
    const turn = this.chat()?.items.length ?? 0;
    const placeId = this.markedComponentId();
    const placed = placeId && page?.components?.find(({ id }) => id === placeId);
    const isSdkUse = this.markedUse()?.kind === 'sdk';
    if (key && page && marked && placed && !isSdkUse && this.changeMode()) {
      return withPageChipsOf(
        changeComponentRepliesOf({
          key,
          page,
          component: placed,
          rounds: this.chat()?.sectionRounds ?? [],
          selected: null,
          marked: { context: this.chatContext() ?? '', section: marked.id },
        }),
        { openWishes: open, turn },
      );
    }
    if (key && page && marked && !isSdkUse && this.changeMode()) {
      return withPageChipsOf(
        changeRepliesOf({
          key,
          page,
          section: marked,
          rounds: this.chat()?.sectionRounds ?? [],
          selected: this.selection()?.variant ?? null,
        }),
        { openWishes: open, turn },
      );
    }
    const component = this.aloneComponent();
    if (key && page && component && this.changeMode()) {
      return withPageChipsOf(
        changeComponentRepliesOf({
          key,
          page,
          component,
          rounds: this.chat()?.sectionRounds ?? [],
          selected: this.selection()?.variant ?? null,
        }),
        { openWishes: open, turn },
      );
    }
    if (key && page && this.changeMode())
      return withPageChipsOf(pageRepliesOf({ key, page }), { openWishes: open, turn });
    if (key && page)
      return withPageChipsOf({ key: `${key}:${this.step()}:page`, texts: [] }, { openWishes: open, turn });
    const newest = this.shownRounds().at(-1);
    if (!key || !newest) return null;

    return { key: `${key}:${this.step()}:${newest.number}`, texts: newest.replies };
  });
  private openComponentId = computed(() => (this.aloneSection() ? null : (this.aloneComponent()?.id ?? null)));
  public chatContextSection = computed(() => {
    const step = this.step();
    if (step !== 'startseite') return null;

    return this.newSectionVariant() ? null : (this.markedSection() ?? this.aloneSection());
  });
  private roundRefs = computed<RoundRef[]>(() => {
    const chat = this.chat();
    if (this.step() !== 'startseite' || !chat) {
      return this.canvasState().rounds.map((round) => ({ kind: null, targetId: null, number: round.number }));
    }

    return [
      ...chat.layoutRounds.map((round) => ({ kind: null, targetId: null, number: round.number })),
      ...chat.sectionRounds.map((round) => ({
        kind: roundKindOf(round),
        targetId: round.section,
        number: round.number,
      })),
      ...chat.settled,
    ];
  });
  private handledComments = computed(() => handledCommentsOf(this.chat() ?? { items: [], states: [] }));
  protected openComments = computed(() =>
    openPinsOf(this.chat()?.comments ?? [], {
      step: this.step(),
      rounds: this.roundRefs(),
      handled: this.handledComments(),
      pageId: this.chat()?.pageId ?? START_PAGE_ID,
    }),
  );
  protected drafts = computed(() => {
    const held = heldCommentIdsOf(this.chat()?.items ?? []);

    return this.openComments().filter((comment) => comment.sentAt === null && !held.has(comment.id));
  });
  protected draftsOffCanvas = computed(() => pinsOffCanvasOf(this.layoutAt()(1), this.drafts()));
  private restoredProject: string | null = null;
  private openedWindow = signal<{ prototype: OpenedPrototype; product: string; step: string } | null>(null);
  private shownProduct = computed(() => `${this.project()?.path ?? ''}:${this.selected() ?? ''}`);
  private windowFrames = linkedSignal<
    { opened: OpenedPrototype | null; layout: CanvasLayout; pages: Chat['pages'] },
    readonly CanvasFrame[]
  >({
    source: () => ({
      opened: this.openedWindow()?.prototype ?? null,
      layout: this.layoutAt()(1),
      pages: this.chat()?.pages ?? [],
    }),
    computation: ({ opened, ...now }, previous) => {
      if (!opened) return [];
      const last = previous?.source.opened === opened ? previous.value : [opened.source];

      return windowFramesOf(last, now);
    },
  });

  protected pieceMoves$ = new Subject<{ chat: Chat; move: PieceMove }>();

  protected faultPlace = computed(() => () => {
    const chat = this.chat();
    const canvas = this.canvas();

    return {
      productId: chat?.productId ?? null,
      step: this.step(),
      page: chat?.pageId ?? null,
      mark: this.canvasMark(),
      board: this.shownBoard(),
      component: this.aloneComponent()?.id ?? this.aloneSdkRow()?.value ?? null,
      prototype: this.openedWindow() ? 'window' : !!canvas?.prototype(),
      view: canvas ? { scale: canvas.scale(), tx: canvas.tx(), ty: canvas.ty() } : null,
      frameErrors: canvas?.frameErrors() ?? [],
    };
  });

  constructor() {
    this.pieceMoves$
      .pipe(
        concatMap(({ chat, move }) => {
          const { answered, names, ...request } = move;

          return this.bridge.orderPieces(chat, request).pipe(
            tap(({ reason, ...answer }) => {
              answered(answer);
              if (reason) this.deliver(chat, orderWishOf({ move, reason }));
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
    this.bridge.orderStepped$
      .pipe(
        filter((key) => key === this.chat()?.key),
        tap(() => this.dropOrderMarks()),
        takeUntilDestroyed(),
      )
      .subscribe();
    this.bridge.pageShown$
      .pipe(
        filter(({ key, pageId }) => key === this.chat()?.key && pageId === this.askedPage()?.pageId),
        tap(() => this.askedPage.set(null)),
        takeUntilDestroyed(),
      )
      .subscribe();
    this.bridge.sectionsStepped$
      .pipe(
        filter(({ key }) => key === this.chat()?.key),
        tap(({ pageId, sections: [section, ...others] }) => {
          if (section) {
            this.requestReveal({ section, stepped: [section, ...others], nearest: true }, pageId);

            return;
          }
          const round = this.newRound();
          if (round?.row && round.isStep) this.requestReveal({ row: round.row, openedByStep: round.key }, pageId);
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
    this.bridge.chatAsked$
      .pipe(
        filter((key) => key !== this.selected() && this.entries().some((entry) => entry.key === key)),
        tap((key) => this.select(key)),
        takeUntilDestroyed(),
      )
      .subscribe();
    toObservable(this.measuredPlace)
      .pipe(
        switchMap((place) => {
          const chat = untracked(this.chat);
          if (!place || !chat) return EMPTY;
          const isSizeOnly = untracked(this.isSizedByPlace);
          if (isSizeOnly) {
            const size = { ...place, designChange: untracked(this.timesDesignChanged) };
            this.placeSizes.update((held) => ({ ...held, [`${chat.productId}:${place.component}`]: size }));
          }

          return this.bridge.placeDrawing(chat, { ...place, isSizeOnly }).pipe(catchError(() => of(false)));
        }),
        tap(() => {
          // Main sends the new state before it answers: a place still wanted now was not taken.
          if (this.isPlaceWanted()) this.measureAttempt.update((attempt) => attempt + 1);
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
    effect(() => {
      const productId = this.design()?.productId;
      const own = this.aloneComponent()?.id;
      const sdk = this.aloneSdkValue();
      const part = own ? `own:${own}` : sdk && sdkPartIdOf(sdk);
      if (productId) this.bridge.openComponent(productId, part || null);
    });
    effect(() => {
      const project = this.project();
      if ((project?.path ?? null) === this.restoredProject) return;

      this.restoredProject = project?.path ?? null;
      untracked(() => {
        this.selected.set(null);
        this.seenRoundsByPage.clear();
        this.mark({ type: 'projectChanged' });
        this.outlineDevice.set('desktop');
        this.expanded.set(new Set());
        this.measuredHeights.set(NO_HEIGHTS);
        if (!project) return;
        const product =
          project.products.find((candidate) => candidate.id === project.view.productId) ?? project.products[0];
        if (product) this.select(product.id);
      });
    });

    effect(() => {
      const opened = this.openedWindow();
      if (opened && opened.product !== this.shownProduct()) this.prototypeWindow.close();
    });
    effect(() => {
      if (this.board()) untracked(() => this.canvas()?.prototypeAsked.set(false));
    });
    const closeWindow = () => this.prototypeWindow.close();
    inject(DestroyRef).onDestroy(closeWindow);
    const { defaultView: studio } = this.document;
    if (studio) fromEvent(studio, 'pagehide').pipe(tap(closeWindow), takeUntilDestroyed()).subscribe();

    effect(() => {
      const chat = this.chat();
      const pending = this.adoptReveal;
      if (!pending) return;
      if (chat?.key !== pending.key) {
        this.adoptReveal = null;

        return;
      }
      const open = (chat.sectionRounds ?? []).some(
        (round) =>
          round.number === pending.number &&
          isRoundsOf(round, { section: pending.targetId, after: pending.after }) &&
          (!pending.after || round.alternatives.some(({ id }) => id === pending.id)),
      );
      if (open) return;

      this.adoptReveal = null;
      untracked(() => this.requestReveal({ section: pending.section, onlyIfHidden: true }));
    });

    effect(() => {
      const chat = this.chat();
      const picked = this.pickedPageRound;
      if (!picked) return;
      const isSamePage = chat?.key === picked.key && chat.pageId === picked.pageId;
      const open = isSamePage ? shownRoundsOf(chat.layoutRounds, chat.adoptedUpTo.startseite ?? null) : [];
      if (open.some(({ number }) => number === picked.number)) return;

      this.pickedPageRound = null;
      if (open.length) untracked(() => this.canvas()?.panToPageTop());
    });

    effect(() => {
      const selection = this.selection();
      if (selection && !selectionHeldBy(this.layoutAt()(1), { selection, step: this.step() }))
        untracked(() => {
          this.pendingReveal.set(null);
          this.mark({ type: 'selectionCleared' });
        });
    });

    effect(() => {
      const target = this.canvasMark().returnedTo;
      if (!target) return;
      untracked(() => {
        const row = returnedRoundRowOf(this.shownRounds(), target);
        this.canvasMark.update((mark) => ({ ...mark, returnedTo: null }));
        const unfolds = roundKeyOf({ ...target, kind: target.kind === 'page' ? undefined : target.kind });
        if (row) this.requestReveal({ row, unfolds });
      });
    });

    effect(() => {
      const unfolds = this.reveal()?.unfolds;
      if (unfolds !== undefined) untracked(() => this.expanded.update((expanded) => new Set([...expanded, unfolds])));
    });

    effect(() => {
      const request = this.reveal();
      if (!request || !('row' in request)) return;
      const frame = this.layoutAt()(1).frames.find(({ selectId, variant }) => !variant && selectId === request.row);
      if (!frame) return;
      untracked(() => {
        if (this.selection()?.id === frame.selectId) return;
        const selection = { id: frame.selectId, label: frame.label, step: this.step() };
        this.mark({ type: 'variantChosen', selection, changeMode: this.changeMode() });
      });
    });

    effect(() => {
      const productId = this.chat()?.productId;
      const step = this.step();
      if (productId) untracked(() => this.bridge.remember({ productId, step }));
    });
  }

  protected rememberZoom({ target, zoom }: { target: ViewTarget; zoom: ViewZoom }) {
    this.bridge.remember({ ...target, zoom });
  }

  protected toggleAgentSettings() {
    if (this.agentOpen()) {
      this.agentOpen.set(false);
      this.agentFolderRequest = null;
      this.agentFolderLoading.set(false);
      this.agentError.set(null);

      return;
    }
    this.agentError.set(null);
    void this.bridge
      .agentSettings()
      .then((view) => {
        if (!view) return;
        this.agentDraft.set(view.settings);
        this.agentSettingsView.set(view);
        this.agentConfigDir.set(view.claude.configDir);
        this.agentOpen.set(true);
      })
      .catch((error: unknown) => this.agentError.set(error instanceof Error ? error.message : String(error)));
  }

  protected setAgentCli(value: unknown) {
    this.agentDraft.update((draft) => ({ ...draft, cli: value === 'codex' ? 'codex' : 'claude' }));
  }

  protected setAgentChoice(choice: 'model' | 'effort', value: unknown) {
    const keys =
      this.agentCli() === 'claude'
        ? { model: 'model', effort: 'claudeEffort' }
        : { model: 'codexModel', effort: 'codexEffort' };
    this.agentDraft.update((draft) => ({
      ...draft,
      [keys[choice]]: typeof value === 'string' && value ? value : undefined,
    }));
  }

  protected refreshAgentFolder() {
    const folder = this.agentConfigDir().trim();
    const current = this.agentSettingsView()?.claude.configDir;
    this.agentError.set(null);
    this.agentFolderLoading.set(true);
    const request = this.bridge
      .agentSettings(folder)
      .then((view) => {
        if (!view || this.agentFolderRequest !== request) return false;
        this.agentSettingsView.set(view);
        if (this.agentConfigDir().trim() === folder) this.agentConfigDir.set(view.claude.configDir);
        this.agentDraft.update((draft) => ({
          ...draft,
          claudeConfigDir: folder ? view.claude.configDir : undefined,
          ...(current === view.claude.configDir ? {} : { model: undefined, claudeEffort: undefined }),
        }));

        return true;
      })
      .catch((error: unknown) => {
        if (this.agentFolderRequest === request) {
          this.agentError.set(error instanceof Error ? error.message : String(error));
        }

        return false;
      })
      .finally(() => {
        if (this.agentFolderRequest === request) this.agentFolderLoading.set(false);
      });
    this.agentFolderRequest = request;
  }

  protected saveAgentSettings() {
    const request = this.agentFolderRequest;
    void (request ?? Promise.resolve(true))
      .then((ready) => {
        if (this.agentFolderRequest !== request || (!ready && this.agentCli() === 'claude')) return undefined;

        return this.bridge.saveAgentSettings(this.agentDraft(), this.selected()).then(() => {
          this.agentFolderRequest = null;
          this.agentOpen.set(false);
          this.agentError.set(null);
        });
      })
      .catch((error: unknown) => this.agentError.set(error instanceof Error ? error.message : String(error)));
  }

  protected openInEditor() {
    this.editorError.set(null);
    void this.bridge
      .openInEditor()
      .catch((error: unknown) => this.editorError.set(error instanceof Error ? error.message : String(error)));
  }

  protected startProduct() {
    const base = this.newProduct().base;
    this.newProduct.set(closedNewProductForm);
    this.selected.set(this.bridge.startProduct(base));
    this.mark({ type: 'productStarted' });
    this.pendingReveal.set(null);
  }

  protected select(key: unknown) {
    if (typeof key !== 'string') return;
    this.newProduct.update(newProductFormAfterSwitch);

    const product = this.project()?.products.find((candidate) => candidate.id === key);
    if (product) this.bridge.openProduct(product);
    const chat = this.bridge.chats()[key];
    const current = chat?.step;
    const remembered = rememberedStepOf(this.bridge.remembered()?.steps, chat ?? { key, productId: null });
    const node = current && remembered ? { key, current, step: remembered } : null;
    // Before `selected`: the first read of canvasMark for the product opens its new round only on the step the person comes back to.
    this.markPicks.update((picks) => ({ ...picks, nodePick: node }));
    this.selected.set(key);
    this.pendingReveal.set(null);
    this.mark({ type: 'productSelected', node });
  }

  protected showDevice(device: unknown) {
    if ((device !== 'desktop' && device !== 'phone') || device === this.outlineDevice()) return;

    this.outlineDevice.set(device);
    const only = this.markedPageSection()?.only;
    const places = this.markedPlaces().map(({ place }) => place);
    if (!this.elementRow()) this.elementPick.set(null);
    const pick = this.sectionPick();
    const place = only && only !== device ? null : pick?.components ? { ...pick, components: places } : pick;
    const row = this.outlinePick();
    this.mark({
      type: 'deviceShown',
      place: pick ? place : undefined,
      keepsOutlinePick:
        !row ||
        !isOutlineValue(row.value) ||
        !!outlineSelectionWayOf(this.outlineRows().get(row.section) ?? [], row).length,
    });
  }

  protected isSdkRow(value: unknown) {
    return typeof value === 'string' && isSdkRowValue(value);
  }

  protected explorerGroupOf(id: string) {
    return id === 'aufbau' && this.outlinePending()
      ? undefined
      : this.explorerSources().find((group) => group.id === id);
  }

  protected boardGroupOf(id: string) {
    return boardTargetOf(`board:${id}`)?.view;
  }

  protected boardHeadOf(view: BoardSelection['view']) {
    return boardValueOf({ view, id: null });
  }

  protected keepSections(sections: Record<string, SectionView>) {
    this.sectionViewsKept.update((kept) => ({ ...kept, [this.sectionViewsKey()]: sections }));
    const productId = this.chat()?.productId;
    if (productId) this.bridge.remember({ productId, sections });
  }

  protected foldRows(group: { id: string; expanded: readonly string[] }, opened: readonly string[]) {
    if (group.id === 'aufbau') {
      const rows = this.outlineTree();
      const shown = this.openOutlineRows();
      this.openRows.update((state) => foldOpenRows(state, { rows, shown, opened }));

      return;
    }
    this.foldedByHand.update((folded) => {
      const next = new Map(folded);
      const own = [...folded.keys()].filter((row) => isComponentTreeValue(row) === (group.id === 'komponenten'));
      for (const row of [...group.expanded, ...own]) if (!opened.includes(row)) next.set(row, false);
      for (const row of opened) if (!group.expanded.includes(row) || next.has(row)) next.set(row, true);

      return next;
    });
  }

  protected pickRow({
    tree,
    group,
    value,
  }: {
    tree: TreeDirective<string, string | null>;
    group: string;
    value: unknown;
  }) {
    if (value === null) return;

    this.pickNode(value);
    const marked = this.explorerGroupOf(group)?.value ?? null;
    if (marked === null || isVariantsValue(value)) tree.value.set(marked);
  }

  /** For a click on the row that is marked already: the tree reports no new value for it. */
  protected pickMarkedRow({ tree, node }: { tree: TreeDirective<string, string | null>; node: TreeNode<string> }) {
    if (!tree.rowActivatesOnly()) tree.expand(node);
    const canvas = this.canvas();
    const section = this.openableSectionOf(node.value);
    if (!canvas || !section) return this.revealMarkedRow(node.value);
    canvas.dropClick();
    canvas
      .isSectionInView$(section)
      .pipe(
        filter(() => this.openableSectionOf(node.value) === section),
        tap((isInView) => (isInView ? this.openSection(section) : this.revealMarkedRow(node.value))),
      )
      .subscribe();
  }

  protected pickElement({
    device,
    file,
    path,
  }: Omit<DrawingFile, 'file'> & { file: string | null; path: readonly number[] | null }) {
    const further = file ? this.furtherOutlineOf({ file, device }) : null;
    const rows = this.outlineTree();
    const row = path && elementRowAt(further?.rows ?? rows, path);
    this.elementPick.set(
      row && {
        value: row.value,
        ...(row.image && { image: row.image }),
        ...(further && { drawing: { file: further.file, device } }),
      },
    );
    this.openRows.update((state) => markOpenRows(state, { rows, value: this.elementRowValue() }));
  }

  protected followPiece({ section, components, inspected }: PieceMark) {
    const place = this.sectionPick();
    if (!place) return;
    this.mark({
      type: 'sectionPicked',
      place: { ...place, section, components },
      selection: this.canvasMark().selection,
    });
    if (inspected) this.markInspected({ section: rowsValueOf(place.pageId, section), value: '', inspected });
  }

  protected pickNode(value: unknown) {
    if (isVariantsValue(value)) {
      this.pickVariants(value);

      return;
    }
    this.canvas()?.dropClick();
    const elementRow = typeof value === 'string' ? outlineRowIn(this.elementOutline()?.rows ?? [], value) : null;
    if (elementRow?.component) {
      this.openComponent(this.chat()?.pageId ?? START_PAGE_ID, elementRow.component);

      return;
    }
    if (elementRow) {
      const image = this.chat()?.images.find(({ id }) => id === elementRow.image);
      this.mark({ type: 'boardShown', board: image ? { view: 'bilder', id: image.id } : null });
      this.elementPick.set({ value: elementRow.value, ...(elementRow.image && { image: elementRow.image }) });

      return;
    }
    this.soughtKey.set(null);
    const used = usedIndexOf(value);
    if (used !== null) {
      this.pickUsedRow(this.usedRows()[used]);

      return;
    }
    this.elementPick.set(null);
    const shownRows = this.outlineRows();
    this.mark({ type: 'rowPicked' });
    if (typeof value === 'string' && isOutlineValue(value)) {
      this.pickOutlineRow(value, shownRows);

      return;
    }
    if (typeof value === 'string' && isComponentTreeValue(value)) {
      this.pickComponentRow(value);

      return;
    }
    this.pendingReveal.set(null);
    const board = typeof value === 'string' ? boardTargetOf(value) : null;
    if (board) {
      this.mark({ type: 'boardShown', board });

      return;
    }
    const component = typeof value === 'string' ? componentTargetOf(value) : null;
    if (typeof value === 'string' && value.startsWith(ELEMENTS_VALUE_PREFIX) && !component) return;
    const chat = this.chat();
    const key = chat?.key;
    if (!key || typeof value !== 'string') {
      this.mark({ type: 'boardShown', board: null });

      return;
    }
    if (component) {
      if (chat.pages.length && component.pageId !== (chat.pageId ?? START_PAGE_ID)) {
        this.showPage(chat, component.pageId);
      }
      this.mark({
        type: 'placeOpened',
        place: { key, ...component, renamesBefore: chat.renames.length },
        node: { key, current: this.reached(), step: 'startseite' },
      });

      return;
    }
    const drawing = drawingTargetOf(value);
    if (drawing) {
      const { pageId, id } = drawing;
      if (chat.pages.length && pageId !== (chat.pageId ?? START_PAGE_ID)) this.showPage(chat, pageId);
      this.mark({ type: 'pageOpened', node: { key, current: this.reached(), step: 'startseite' } });
      this.requestReveal({ row: drawingFrameOf(id) }, pageId);

      return;
    }
    const target = nodeTargetOf(value);
    const isShownPage = !target.pageId || target.pageId === (chat.pageId ?? START_PAGE_ID);
    const marked = isShownPage ? this.drawingSelectionOf(this.selection()?.id) : null;
    if (target.pageId && chat.pages.length && target.pageId !== (chat.pageId ?? START_PAGE_ID)) {
      this.showPage(chat, target.pageId);
    }
    if (target.section) {
      const page = target.pageId ? chat.pages.find(({ id }) => id === target.pageId)?.page : chat.page;
      const only = page?.sections.find(({ id }) => id === target.section)?.only;
      if (only) this.outlineDevice.set(only);
      const drawn = this.drawingSelectionOf(
        page?.component &&
          this.outlines()[page.component.file]?.[this.outlineDevice()]?.sectionDrawings?.[target.section],
      );
      const selection = drawn ?? marked;
      this.mark({
        type: 'placeOpened',
        place: { key, pageId: target.pageId ?? chat.pageId ?? START_PAGE_ID, section: target.section },
        node: { key, current: this.reached(), step: 'startseite' },
        selection,
      });
      this.requestReveal(
        selection ? { row: selection.id } : { section: target.section, onlyIfHidden: true, readable: true },
        target.pageId,
      );

      return;
    }
    const node = this.explorer()
      .flatMap((group) => group.nodes)
      .find((candidate) => nodeValueOf(candidate) === value);
    this.mark({
      type: 'pageOpened',
      node: node && node.state !== 'open' ? { key, current: this.reached(), step: node.step } : undefined,
    });
  }

  protected isElementRow(value: unknown) {
    return this.variantPages().has(value) || !!this.elementRowOf(value) || this.useCounts().has(value);
  }

  protected resultOfValue(value: unknown) {
    return (
      this.explorer()
        .flatMap((group) => group.nodes)
        .find((node) => node.step !== 'startseite' && nodeValueOf(node) === value)?.result ??
      this.elementRowOf(value)?.note ??
      (this.variantPages().has(value) ? 'Varianten' : undefined) ??
      this.useCounts().get(value)
    );
  }

  protected dropRound(chat: Chat, { round, kind, targetId }: DroppedRound) {
    const step = this.step();
    const isPlace = kind === 'section' || kind === 'component' || kind === 'new';
    const name =
      kind === 'component'
        ? chat.page?.components?.find(({ id }) => id === targetId)?.name
        : kind === 'section'
          ? sectionNameOf(chat, targetId)
          : kind === 'new'
            ? 'Neuer Abschnitt'
            : step === 'startseite'
              ? this.shownPageName()
              : (STEP_WORDS[step]?.adopted ?? 'Logo');
    const isFirst = !this.canvasState().current;
    this.bridge.adopt(chat, {
      refused: this.refusalOf(chat),
      step,
      round,
      drop: true,
      ...(isPlace && targetId ? { section: targetId, component: kind === 'component', after: kind === 'new' } : {}),
      text: `${name}: Runde ${round} verworfen.${isFirst ? ' Schreib im Chat, was du stattdessen möchtest.' : ''}`,
    });
    this.mark({ type: 'selectionCleared' });
  }

  protected adopt(chat: Chat) {
    const selection = this.selection();
    const variant = selection?.variant;
    if (!variant || selection.step !== this.step()) return;

    const step = this.step();
    const words = STEP_WORDS[step];
    if (!words) return;

    const refused = this.refusalOf(chat);
    const target = step === 'startseite' ? adoptTargetOf(variant, this.markedSection()) : null;
    const section = target?.section ?? null;
    if (section && target?.component) {
      const name = chat.page?.components?.find(({ id }) => id === section)?.name ?? '';
      this.bridge.adopt(chat, {
        refused,
        step,
        round: variant.round,
        id: variant.id,
        section,
        component: true,
        text: `Komponente „${name}“: „${variant.label}“ übernommen.`,
      });
      const from = this.componentPick()?.from;
      if (from !== undefined) this.mark({ type: 'placeMarked', place: from });
      else this.mark({ type: 'selectionCleared' });

      return;
    }
    if (section) {
      const after = target?.after === true;
      const inserted = chat.sectionRounds
        .find((round) => round.number === variant.round && isRoundsOf(round, { section, after }))
        ?.alternatives.find((alternative) => alternative.id === variant.id)?.section;
      this.bridge.adopt(chat, {
        refused,
        step,
        round: variant.round,
        id: variant.id,
        section,
        ...(after ? { after } : {}),
        text: pageEventOf(
          chat.page,
          after
            ? `„${inserted?.name ?? variant.label}“ ${inserted?.standsAfter ? `nach ${sectionNameOf(chat, inserted.standsAfter)}` : 'am Anfang der Seite'} eingefügt.`
            : `${sectionNameOf(chat, section)} „${variant.label}“ übernommen.`,
        ),
      });
      this.adoptReveal = {
        key: chat.key,
        after,
        targetId: section,
        number: variant.round,
        id: variant.id,
        section: (after && inserted?.id) || section,
      };
      this.mark({ type: 'selectionCleared' });

      return;
    }
    this.bridge.adopt(chat, {
      refused,
      step,
      round: variant.round,
      id: variant.id,
      text: pickLineOf(chat.items, {
        what: step === 'startseite' ? this.shownPageName() : words.adopted,
        name: variant.label,
      }),
    });
    if (step === 'startseite') this.pickedPageRound = { key: chat.key, pageId: chat.pageId, number: variant.round };
    this.mark({ type: 'selectionCleared' });
  }

  protected send(chat: Chat, text: string) {
    this.deliver(chat, text);
  }

  protected reply(chat: Chat, text: string) {
    if (chat.openWishes.includes(text)) this.sendWish(chat, text);
    else this.deliver(chat, text);
  }

  protected askForPage(chat: Chat, offer: PageAsk) {
    this.bridge.send(chat, {
      messageId: offer.messageId,
      ...pageWishOf(offer, chat.pages),
      ...this.sentAlong(),
    });
  }

  protected answer(chat: Chat, input: { itemId: string; answers: Answers; text: string }) {
    const item = chat.items.find((candidate) => candidate.id === input.itemId);
    if (item?.kind === 'questions' && item.set.whileDrawing && (chat.busy || this.roundsToTell().length)) {
      this.bridge.answerBeside(chat, input);

      return;
    }
    if (item?.kind !== 'questions' || !item.next) {
      this.bridge.answer(chat, input);

      return;
    }
    const [picked] = Object.values(input.answers)[0] ?? [];
    this.bridge.answerNextPage(chat, input);
    if (picked?.startsWith('wish:')) this.sendWish(chat, picked.slice('wish:'.length));
  }

  protected sendNote(chat: Chat, { chip, note }: { chip: NoteChip; note: string }) {
    const message = noteSendOf(chip, note);
    if (message) {
      this.keepAskedPlace(chat);
      this.bridge.send(chat, {
        ...message,
        step: this.waitingNode() ? this.reached() : this.step(),
        context: chip.context,
        contextSection: chip.contextSection,
        contextComponent: chip.contextComponent,
        contextElement: chip.context === this.chatContext() ? this.markedSelector() : null,
        frameErrors: this.frameErrors(),
        comments: this.drafts(),
      });
    }
  }

  protected choose(selection: CanvasSelection | null) {
    this.pendingReveal.set(null);
    this.mark({
      type: 'variantChosen',
      selection: selection && { ...selection, step: this.step() },
      changeMode: this.changeMode(),
    });
  }

  protected pickFrameName(selectId: string) {
    if (this.aloneSdkRow()) this.pickedSdkName.set(selectId);
    if (this.aloneComponent() || this.aloneSdkRow()) return;
    const pageId = this.chat()?.pageId ?? START_PAGE_ID;
    const drawing = this.drawingOf({ id: selectId, label: '' });
    const row = pageNodeValueOf(pageId);
    if (drawing) this.openComponentRows([row]);
    this.pickNode(drawing ? drawingNodeValueOf(pageId, drawing.id) : row);
  }

  protected pickSection({
    section,
    components,
    used = null,
    frame = null,
    stays,
    inspected,
    open,
  }: {
    section: string;
    stays?: readonly string[];
    components: readonly ComponentPlace[];
    used?: MarkedUse | null;
    frame?: CanvasSelection | null;
    inspected?: readonly string[];
    open?: string;
  }) {
    const key = this.chat()?.key;
    if (!key) return;
    const pageId = this.chat()?.pageId ?? START_PAGE_ID;
    const rows = this.outlineRows().get(rowsValueOf(pageId, section)) ?? [];
    const listed = components.filter((place) => outlineWayTo(rows, place).length);
    if (!section && !listed.length && !open) return;
    const isListed = !section || section === this.markedSection();
    // The rows can come after the click: `markedPlaces` finds the component once they are there.
    const places = inspected || (isListed && !listed.length) ? components : isListed ? listed : [];
    const [marked] = places.slice(-1);
    if (marked && !inspected) {
      const value = outlineWayTo(rows, marked).at(-1)?.value ?? null;
      this.openRows.update((state) => markOpenRows(state, { rows: this.outlineTree(), value }));
    }

    this.mark({
      type: 'sectionPicked',
      place: {
        key,
        pageId,
        section,
        components: places,
        used,
        ...(open && { open: { key: open, isInside: !!inspected } }),
      },
      selection: frame && this.drawingOf(frame) ? { ...frame, step: this.step() } : null,
    });
    if (inspected) {
      this.markInspected({ section: rowsValueOf(pageId, section), value: '', inspected });
      this.openRows.update((state) => markOpenRows(state, { rows: this.outlineTree(), value: this.outlineValue() }));
    }
    if (section) this.requestReveal({ section, onlyIfHidden: true, roundOnly: true, stays });
  }

  protected measured(heights: PageHeights) {
    this.measuredHeights.update((current) => pageHeightsWith(current, heights));
  }

  protected showInputs({ alone, device, values, entries }: AloneInputs) {
    this.shownEntries.update((shown) => ({ ...shown, [`${device}:${alone}`]: entries }));
    this.shownInputs.update((shown) => ({ ...shown, [`${device}:${alone}`]: values }));
  }

  protected tryInput(change: { key: string; value: InputValue }) {
    const trial = this.inputTrial();
    if (trial) this.triedValues.set(changedInputValues(setInputValue(trial, change)));
  }

  protected tryEntry(at: number) {
    const trial = this.inputTrial();
    if (!trial) return;
    this.triedValues.set(besideEntry(trial, this.triedValues()));
    this.triedEntry.set(at);
  }

  protected resetInputs() {
    this.triedValues.set({});
    this.triedEntry.set(null);
  }

  protected designChanged(paths: string[]) {
    if (canMovePlace(paths)) this.timesDesignChanged.update((times) => times + 1);
  }

  protected usesDrawn(drawn: Record<string, SdkDrawn>) {
    const measuredId = this.measureFrame()?.id;
    const ofMeasured = Object.entries(drawn).filter(([id]) => id === measuredId);
    const ofUses = Object.entries(drawn).filter(([id]) => id !== measuredId);
    if (ofMeasured.length)
      this.measuredPages.update((current) => drawnUsesWith(current, Object.fromEntries(ofMeasured)));
    if (ofUses.length) this.drawnUses.update((current) => drawnUsesWith(current, Object.fromEntries(ofUses)));
  }

  protected outlined(outline: FrameOutline) {
    this.outlines.update((outlines) => withFrameOutline(outlines, outline));
    this.markUsedPlace();
  }

  protected rendered(sections: Record<string, FreeSectionMeta[]>) {
    this.renderedSections.update((current) => ({ ...current, ...sections }));
  }

  protected addComment(
    chat: Chat,
    {
      frame,
      x,
      y,
      section,
      sdkPart,
      componentId,
      sdk,
      pageId,
      sectionId,
      sectionY,
      newSection,
      width,
      text,
    }: CommentEvent,
  ) {
    const alone = frame.component ? this.aloneComponent() : null;
    const page = pageId ?? chat.pageId;
    this.bridge.addComment(chat, {
      step: this.step(),
      round: frame.round,
      adoptedRound: frame.round === null && !sdk ? frame.adoptedRound : null,
      device: frame.device,
      option: frame.optionId,
      optionName: commentNameOf(frame),
      section:
        pinLabelOf({
          frame: '',
          section: sdk && !sdk.drawn ? null : (alone?.name ?? section),
        }) || null,
      ...(sdkPart && !sdk && !alone ? { sdkPart } : {}),
      ...(page && page !== START_PAGE_ID ? { pageId: page } : {}),
      ...(sdk ? { sdk } : {}),
      ...(componentId ? { componentId: alone?.id ?? componentId } : {}),
      ...(sectionId ? { sectionId } : {}),
      ...(sectionY !== undefined ? { sectionY } : {}),
      ...(newSection ? { newSection } : {}),
      width,
      x,
      y,
      text,
    });
  }

  protected swapImage(swap: ImageSwap) {
    const chat = this.chat();
    if (chat) this.bridge.swapImage(chat, swap);
  }

  protected removePrinciple(text: string) {
    const chat = this.chat();
    if (chat) this.bridge.removePrinciple(chat, text);
  }

  protected setDataRow(edit: DataRowEdit) {
    const chat = this.chat();
    if (chat) this.bridge.setDataRow(chat, edit);
  }

  protected openPrototypeWindow() {
    const canvas = this.canvas();
    const prototype = canvas?.openedPrototype();
    const name = this.bridge.prototypeWindow;
    if (!prototype || !name) return;
    const isOpen = !!this.openedWindow();
    this.openedWindow.set({ prototype, product: this.shownProduct(), step: this.step() });
    if (isOpen) this.prototypeWindow.focus();
    else if (!this.startPrototypeWindow(name, prototype.screen)) {
      this.openedWindow.set(null);

      return;
    }
    canvas?.closePrototype();
  }

  protected askMenu(menu: MenuDirective, asked: MenuAsk | null) {
    this.askedComponent = asked && this.openableComponentOf(asked);
    if (asked && this.askedComponent) menu.openAt({ x: asked.x, y: asked.y });
    else menu.hide();
  }

  protected handleMenuKey(event: MouseEvent) {
    const { activeElement } = this.document;
    if (
      !isMenuKey(event) ||
      event.defaultPrevented ||
      activeElement?.matches('input, textarea, [contenteditable], [role^=menu]')
    )
      return;
    event.preventDefault();
    this.canvas()?.askMenuForMarked();
  }

  protected jumpToAsked() {
    const id = this.askedComponent;
    const key = this.chat()?.key;
    if (!id || !key || !pagePartsOf(this.design()?.page).some((part) => part.id === id)) return;
    const pageId = this.chat()?.pageId ?? START_PAGE_ID;
    const jumps = this.jumpsBack();
    const jump = {
      opened: { key, pageId, id },
      pageId,
      mark: { canvas: this.canvasMark(), picks: this.markPicks() },
      device: this.outlineDevice(),
      element: this.elementPick(),
      view: this.canvas()?.viewNow() ?? null,
    };
    this.openComponent(pageId, id);
    this.jumps.set([...jumps, jump]);
  }

  protected jumpBack() {
    const jumps = this.jumpsBack();
    const jump = jumps.at(-1);
    const chat = this.chat();
    if (!jump || !chat) return;
    const canvas = this.canvas();
    canvas?.dropClick();
    if (jump.view) canvas?.returnTo(jump.view);
    this.pendingReveal.set(null);
    this.soughtKey.set(null);
    if (chat.pages.length && jump.pageId !== (chat.pageId ?? START_PAGE_ID)) this.showPage(chat, jump.pageId);
    this.outlineDevice.set(jump.device);
    this.canvasMark.set(jump.mark.canvas);
    this.markPicks.set(jump.mark.picks);
    this.elementPick.set(jump.element);
    this.marks++;
    this.adoptRefusal.set(null);
    this.jumps.set(jumps.slice(0, -1));
  }

  public handleKey(event: KeyboardEvent) {
    const visitStep = this.canvas()?.prototype() ? visitStepOfKeys(event, this.platform) : null;
    if (visitStep) {
      event.preventDefault();
      this.canvas()?.stepVisit(visitStep);

      return;
    }
    const direction = stepOfKeys(event, this.platform);
    if (direction) {
      event.preventDefault();
      const chat = this.chat();
      if (chat && !event.repeat) this.bridge.stepByKey(chat, direction);

      return;
    }
    const target = event.target;
    const typing =
      target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA'].includes(target.tagName));
    if (event.key === 'Escape' && !isTakenByMenu(event) && this.agentOpen() && !event.metaKey && !event.ctrlKey) {
      this.toggleAgentSettings();

      return;
    }
    if (event.key === 'Escape' && isTakenByMenu(event) && this.canvas()?.prototype()) this.canvas()?.focusPage();
    if (event.metaKey || event.ctrlKey || typing || isTakenByMenu(event)) return;

    if (event.key === 'Escape') {
      const closesList = target instanceof HTMLElement && target.matches('[role="combobox"][aria-expanded="true"]');
      if (closesList || this.canvas()?.closePrototype()) return;

      this.canvas()?.dropClick();

      if (this.elementRow() && !this.board()) {
        this.elementPick.set(null);

        return;
      }
      const leavesComponent = this.aloneComponent() && !this.board() && !this.selection();
      const use = this.markedUse();
      const marked = this.markedPlace();
      const isPlaceOfUse = use?.kind === 'sdk' || marked?.id !== use?.id;
      const above =
        use && isPlaceOfUse ? this.markedPlaces() : marked && !marked.opened ? this.markedPlaces().slice(0, -1) : null;
      this.pendingReveal.set(null);
      const pick = this.sectionPick();
      const placeAbove = pick && above ? { ...pick, components: above.map(({ place }) => place), used: null } : null;
      this.mark({
        type: 'escaped',
        place: this.changeMode() && (pick || leavesComponent) ? placeAbove : undefined,
      });
    } else if (this.canvas()?.prototype()) return;
    else if (event.code === 'Digit1' && event.shiftKey) this.canvas()?.fit();
    else if (event.key === '+' || event.key === '=') this.canvas()?.zoomBy(1.25);
    else if (event.key === '-') this.canvas()?.zoomBy(1 / 1.25);
    else if (event.key === 'v' || event.key === 'V') this.tool.set('move');
    else if (event.key === 'c' || event.key === 'C') this.tool.set('comment');
  }

  protected openDataSet(event: Event, id: string) {
    event.stopPropagation();
    this.pickNode(boardValueOf({ view: 'daten', id }));
    const views = this.sectionViews();
    if (views['daten']?.folded) this.keepSections({ ...views, daten: { ...views['daten'], folded: false } });
  }

  protected openRoundOf({ pageId, round }: Pick<RoundElsewhere, 'pageId' | 'round'>) {
    const unfolds = roundKeyOf({ ...round, kind: round.kind === 'page' ? undefined : round.kind });
    if (round.kind === 'section') {
      this.pickNode(sectionNodeValueOf(pageId, round.targetId));
      this.mark({ type: 'roundsOpened', section: this.sectionPick() });
      this.requestReveal({ section: round.targetId, onlyIfHidden: true, readable: true, unfolds }, pageId);

      return;
    }
    if (round.kind === 'component') this.openComponent(pageId, round.targetId);
    else {
      this.pickNode(pageNodeValueOf(pageId));
      this.mark({ type: 'roundsOpened', section: null });
    }
    this.requestReveal(
      { row: roundRowIdOf({ ...round, kind: round.kind === 'page' ? undefined : round.kind }), unfolds },
      pageId,
    );
  }

  private dropOrderMarks() {
    if (hasAlikeOnWay(this.pickedOutline()?.rows ?? [], this.elementWay())) this.elementPick.set(null);
    const place = this.sectionPick();
    if (!place) {
      this.mark({ type: 'rowPicked' });

      return;
    }
    const rows = this.outlineRows().get(rowsValueOf(place.pageId, place.section)) ?? [];
    const usesOf = (id: string, among: readonly OutlineRow[]): number =>
      among.reduce(
        (sum, row) => sum + (row.component === id ? (row.places?.length ?? 1) : 0) + usesOf(id, row.children),
        0,
      );
    this.mark({
      type: 'sectionPicked',
      place: {
        ...place,
        components: (place.components ?? []).filter(({ id, opened }) => !opened && usesOf(id, rows) === 1),
      },
      selection: this.canvasMark().selection,
    });
  }

  private startPrototypeWindow(name: string, size: ScreenSize) {
    const layoutAt = computed(() => {
      const frames = [...this.windowFrames()];

      return () => ({ rows: [], frames, bounds: { width: size.w, height: size.h } });
    });

    return this.prototypeWindow.open({
      name,
      size,
      bindings: [
        inputBinding('alone', () => this.openedWindow()?.prototype.visits ?? null),
        inputBinding('layoutAt', layoutAt),
        inputBinding('step', () => this.openedWindow()?.step ?? ''),
        inputBinding('fitKey', () => 'prototype'),
        inputBinding('viewKey', () => 'prototype'),
        inputBinding('designImageUrls', () => this.chat()?.designImageUrls ?? {}),
        inputBinding('dataSets', () => this.chat()?.dataSets ?? []),
        inputBinding('sdkBase', () => this.chat()?.base === 'sdk'),
        inputBinding('pages', () => this.chat()?.pages ?? []),
        inputBinding('busy', () => !!this.chat()?.busy),
        inputBinding('chat', () => this.chat() ?? null),
        outputBinding<PageAsk>('pageAsk', (offer) => {
          const chat = this.chat();
          if (chat) this.askForPage(chat, offer);
        }),
        outputBinding<Pick<RoundElsewhere, 'pageId' | 'round'>>('variantsAsk', (asked) => {
          this.canvas()?.closePrototype();
          this.openRoundOf(asked);
          this.bridge.showStudio();
        }),
        outputBinding('studioAsk', () => this.bridge.showStudio()),
      ],
      closed: () => this.openedWindow.set(null),
    });
  }

  // nodePick decides the step and the step is a source of canvasMark: one signal for both would be a cycle.
  private mark(event: MarkEvent) {
    const { canvas, picks } = markReduce({ canvas: this.canvasMark(), picks: this.markPicks() }, event);
    this.canvasMark.set(canvas);
    this.markPicks.set(picks);
    this.jumps.update((jumps) => jumpsAfter(jumps, { event, place: canvas.place }));
    if (['selectionCleared', 'usesMarked', 'placeMarked'].includes(event.type)) return;
    this.marks++;
    this.adoptRefusal.set(null);
  }

  /** What a refused pick of `chat` does: its sentence stands beside the button, and the variant is selected again unless the person marked something else since. */
  private refusalOf(chat: Chat) {
    const picked = this.canvasMark();
    const step = this.step();
    const marks = ++this.marks;
    this.adoptRefusal.set(null);

    return (text: string) => {
      const current = this.chat();
      if (current?.key !== chat.key || current.pageId !== chat.pageId || this.step() !== step) return false;
      this.adoptReveal = null;
      this.pickedPageRound = null;
      if (this.marks === marks) this.canvasMark.set(picked);
      this.adoptRefusal.set(text);

      return true;
    };
  }

  private showPage(chat: Chat, pageId: string) {
    const asked = { pageId };
    this.askedPage.set(asked);
    this.bridge.showPage(chat, {
      pageId,
      failed: () => this.askedPage.update((current) => (current === asked ? null : current)),
    });
  }

  private pickVariants(value: string) {
    const round = openRoundIn(this.openRounds(), value);
    if (round) this.openRoundOf({ pageId: this.chat()?.pageId ?? START_PAGE_ID, round });
  }

  private openComponent(pageId: string | null, component: string) {
    const entry = this.componentRows().find((row) => row.component === component);
    this.openComponentRows(entry?.around ?? []);
    this.pickNode(componentNodeValueOf(pageId, component));
  }

  /** The innermost component there that has a view of its own and is not the one already open. */
  private openableComponentOf(asked: MenuAsk) {
    const alone = this.aloneComponent();
    const isOpenable = (id: string | undefined) => {
      const shown = pagePartsOf(this.design()?.page).find((part) => part.id === id)?.alone;

      return id !== alone?.id && !!(shown?.desktop || shown?.phone);
    };
    if (this.board() || !this.changeMode()) return null;
    if (!alone && asked.marked) {
      const id = this.markedComponentId();

      return id && isOpenable(id) ? id : null;
    }
    if (!alone) return asked.marked ? null : (asked.components.filter(({ id }) => isOpenable(id)).at(-1)?.id ?? null);

    return (
      this.wayInAlone(asked)
        .filter(({ component }) => isOpenable(component))
        .at(-1)?.component ?? null
    );
  }

  private wayInAlone(asked: MenuAsk) {
    if (asked.marked) return this.elementWay();
    const rows = (asked.drawing && this.furtherOutlineOf(asked.drawing)?.rows) ?? this.elementOutline()?.rows ?? [];
    const row = asked.path && elementRowAt(rows, asked.path);

    return row ? outlineSelectionWayOf(rows, { value: row.value }) : [];
  }

  private revealMarkedRow(value: string) {
    this.pickNode(value);
    if (this.board()) this.partBoard()?.revealSelected();
    else if (!this.pendingReveal()) this.canvas()?.revealFrames(this.shownDevice());
  }

  /** The marked section the row `value` can open alone. */
  private openableSectionOf(value: string) {
    const section = this.markedSection();
    if (!section || this.board() || value !== sectionNodeValueOf(this.chat()?.pageId ?? START_PAGE_ID, section))
      return null;
    const id = sectionPartIdOf(section);

    return pagePartsOf(this.design()?.page).some((part) => part.id === id) ? section : null;
  }

  private openSection(section: string) {
    const chat = this.chat();
    if (!chat) return;
    this.pendingReveal.set(null);
    this.mark({
      type: 'placeOpened',
      place: {
        key: chat.key,
        pageId: chat.pageId ?? START_PAGE_ID,
        id: sectionPartIdOf(section),
        renamesBefore: chat.renames.length,
      },
      node: { key: chat.key, current: this.reached(), step: 'startseite' },
    });
  }

  private openComponentRows(rows: readonly string[]) {
    this.foldedByHand.update((folded) => new Map([...folded, ...rows.map((row) => [row, true] as const)]));
  }

  private pickUsedRow(row: UsedRow | undefined) {
    const shown = this.board();
    if (row && shown?.view === 'daten' && shown.id) {
      const section = row.section ? sectionNodeValueOf(row.pageId, row.section) : null;
      this.pickNode(section ?? pageNodeValueOf(row.pageId));
      if (section) {
        this.pendingReveal.set(null);
        this.mark({ type: 'outlineRowMarked', row: { section, value: '', set: shown.id } });
        this.soughtKey.set(crypto.randomUUID());
      }

      return;
    }
    const alone = this.aloneComponent();
    const sdkRow = this.aloneSdkRow();
    if (!row || (!alone && !sdkRow)) return;
    const key = crypto.randomUUID();
    const used: MarkedUse | null = alone
      ? { key, kind: 'product', id: alone.id, name: alone.name }
      : sdkRow && { key, kind: 'sdk', id: sdkPartIdOf(sdkRow.value), name: sdkRow.label };
    this.pickNode(sectionNodeValueOf(row.pageId, row.section));
    this.pendingReveal.set(null);
    this.mark({ type: 'usesMarked', used });
    this.soughtKey.set(key);
  }

  private markUsedPlace() {
    const sought = this.soughtPlaces();
    if (!sought || sought.key !== this.soughtKey()) return;
    const target = usedTargetOf(this.outlines()[sought.file], { key: sought.key, shown: this.outlineDevice() });
    if (target === undefined) return;
    this.soughtKey.set(null);
    const { section, set } = sought;
    const used = this.sectionPick()?.used;
    if (target) {
      this.showDevice(target.device);
      if (!set) this.pickSection({ section, components: target.components, used });
    }
    this.requestReveal({ section, span: target?.span, onlyIfHidden: true, nearest: !!target, readable: true });
  }

  private markInspected(row: { section: string; value: string; inspected: readonly string[] }) {
    this.mark({ type: 'outlineRowMarked', row });
    const rows = this.outlineRows().get(row.section) ?? [];
    this.mark({
      type: 'outlineRowMarked',
      row: { ...row, stood: stoodRowOf(rows, outlineSelectionWayOf(rows, row)) },
    });
  }

  private pickOutlineRow(value: string, shownRows: ReadonlyMap<string, OutlineRow[]>) {
    for (const [section, rows] of shownRows) {
      const row = outlineRowIn(rows, value);
      if (!row) continue;
      const { pageId, section: marked } = nodeTargetOf(section);
      if (row.component && !row.drawing) {
        this.openComponent(pageId, row.component);

        return;
      }
      const image = this.chat()?.images.find(({ id }) => id === row.image);
      if (row.drawing && !marked) this.mark({ type: 'pageOpened' });
      else this.pickNode(image && !row.drawing ? boardValueOf({ view: 'bilder', id: image.id }) : section);
      const isInspected = !row.image && !!row.at;
      const components = isInspected && marked ? placesOnWay(outlineSelectionWayOf(rows, { value })) : [];
      const place = this.sectionPick();
      if (place && components.length) this.mark({ type: 'placeMarked', place: { ...place, components } });
      this.mark({
        type: 'outlineRowMarked',
        row: { section, value, ...(row.image && { image: row.image }) },
        selection: this.drawingSelectionOf(row.drawing),
      });
      if (isInspected && row.at) this.markInspected({ section, value, inspected: [row.at] });
      if (row.drawing) this.requestReveal({ row: row.drawing }, pageId);

      return;
    }
  }

  private pickComponentRow(value: string) {
    const row = this.componentRows().find((candidate) => candidate.value === value);
    if (!row) return;
    const shownPageId = this.chat()?.pageId ?? START_PAGE_ID;
    if (row.component) {
      const pageId = row.pages.includes(shownPageId) ? shownPageId : row.pages[0];
      this.openComponentRows([...row.around, value]);
      this.pickNode(componentNodeValueOf(pageId, row.component));

      return;
    }
    const key = this.chat()?.key;
    if (!key || !row.uses?.length) return;
    this.openComponentRows([...row.around, value]);
    this.pendingReveal.set(null);
    this.mark({
      type: 'placeOpened',
      place: { key, pageId: shownPageId, sdkRow: value },
      node: { key, current: this.reached(), step: 'startseite' },
    });
  }

  private elementRowOf(value: unknown) {
    const componentRow = this.componentRows().find((row) => row.value === value);
    if (componentRow) return componentRow;
    for (const node of this.explorer().flatMap((group) => group.nodes)) {
      const row = node.elements.find((element) => sectionNodeValueOf(node.pageId, element.id) === value);
      if (row) return row;
    }

    return null;
  }

  private resultOf(step: GuideStep) {
    const shownPageId = this.chat()?.pageId ?? START_PAGE_ID;

    return this.explorer()
      .flatMap((group) => group.nodes)
      .find((node) => node.step === step && (!node.pageId || node.pageId === shownPageId))?.result;
  }

  private deliver(chat: Chat, message: string | { text: string; lead: string }) {
    this.keepAskedPlace(chat);
    this.bridge.send(chat, {
      ...(typeof message === 'string' ? { text: message } : message),
      ...this.sentAlong(),
      context: this.chatContext(),
      contextSection: this.chatContextSection(),
      contextComponent: this.step() === 'startseite' ? (this.openComponentId() ?? this.markedComponentId()) : null,
      contextElement: this.markedSelector(),
    });
  }

  private sendWish(chat: Chat, text: string) {
    this.keepAskedPlace(chat, { withMark: false });
    this.bridge.send(chat, { text, ...this.sentAlong(), context: null });
  }

  private sentAlong() {
    return {
      step: this.step(),
      openRound: openRoundsTextOf(this.roundsToTell()),
      frameErrors: this.frameErrors(),
      comments: this.drafts(),
    };
  }

  /** The rounds that wait for a pick: every one of the shown page, or the newest one of a step. */
  private roundsToTell() {
    const chat = this.design();
    if (!chat || !this.changeMode()) return this.shownRounds().slice(-1);
    const wordOf = { section: 'Abschnitt', component: 'Komponente' };

    return [
      ...shownRoundsOf(chat.layoutRounds, chat.adoptedUpTo.startseite ?? null).map(({ number, variants }) => ({
        number,
        options: variants,
      })),
      ...(chat.page?.split ? chat.sectionRounds : []).map((round) => {
        const kind = roundKindOf(round);

        return {
          number: round.number,
          of: kind === 'new' ? 'neue Abschnitte' : `${wordOf[kind]} ${round.section}`,
          options: round.alternatives.filter(({ name }) => name),
        };
      }),
    ];
  }

  private drawingOutlineOf(
    { file, device }: DrawingFile,
    { id, page, isDrawn }: { id: string; page: Pick<StartPage, 'components'>; isDrawn: boolean },
  ) {
    const parent = componentOutlineNodeValueOf(file, id);
    const names = new Map((page.components ?? []).map((component) => [component.id, component.name]));
    const entries = isDrawn ? componentOutlineOf(this.outlines(), { file, id, device }) : [];

    return { id, file, device, parent, rows: outlineRowsOf(entries, { parent, names }) };
  }

  /** What a drawing of the open component holds that „Aufbau“ does not list; null for any other file. */
  private furtherOutlineOf({ file, device }: DrawingFile) {
    const first = this.elementOutline();
    const frames = this.aloneFrames();
    const page = (frames?.desktop ?? frames?.phone)?.page;
    const part = pagePartsOf(page).find(({ id }) => id === first?.id);
    if (!first || !page || file === first.file || !part?.drawings?.some((drawing) => drawing.file === file))
      return null;

    return this.drawingOutlineOf({ file, device }, { id: first.id, page, isDrawn: true });
  }

  private keepAskedPlace({ key }: Chat, { withMark = true } = {}) {
    const pin = this.drafts()
      .filter((draft) => draft.componentId && draft.sectionId)
      .at(-1);
    const component = pin?.componentId ?? (withMark ? this.markedComponentId() : null);
    const section = pin?.sectionId ?? this.chatContextSection();
    if (component && section) this.askedAt.set({ key, component, section });
  }

  private frameErrors() {
    return this.board() ? [] : errorsBesideTrial(this.canvas()?.frameErrors() ?? [], this.inputTrial());
  }

  private drawingSelectionOf(id: string | undefined): CanvasSelection | null {
    const drawing = id ? this.drawingOf({ id, label: '' }) : null;

    return id && drawing ? { id, label: drawing.name, step: 'startseite' } : null;
  }

  private drawingOf(selection: CanvasSelection | null) {
    return this.design()?.page?.drawings?.find(({ id }) => drawingFrameOf(id) === selection?.id) ?? null;
  }

  private contextOf() {
    const context = this.shownContextOf();
    const inside = this.step() === 'startseite' ? this.elementWay().map(({ label }) => label) : [];

    return context && wayLineOf([context, ...inside]);
  }

  private shownContextOf() {
    const step = this.step();
    const stepWords = STEP_WORDS[step];
    const variant = this.selection()?.variant;
    if (!stepWords) return null;
    const words = step === 'startseite' ? { adopted: this.shownPageName(), option: this.shownPageName() } : stepWords;
    const component = step === 'startseite' && !this.aloneSection() ? this.aloneComponent() : null;
    if (component) {
      const name = `Komponente „${component.name}“`;

      return variant ? `${name} „${variant.label}“ aus Runde ${variant.round}` : name;
    }
    const sdkRow = step === 'startseite' ? this.aloneSdkRow() : null;
    if (sdkRow) return `SDK-Komponente „${sdkRow.label}“`;
    const added = this.newSectionVariant();
    if (added) return `Neuer Abschnitt „${added.label}“ aus Runde ${added.round}`;
    const section =
      step === 'startseite' ? sectionNameOf(this.chat(), this.markedSection() ?? this.aloneSection()) : null;
    if (variant && section) return `${section} „${variant.label}“ aus Runde ${variant.round}`;
    if (variant) return `${words.option} „${variant.label}“ aus Runde ${variant.round}`;
    const drawing = step === 'startseite' ? this.selectedDrawing() : null;
    const shown = drawing ? `${words.adopted} „${drawing.name}“` : words.adopted;
    if (section) return wayLineOf([shown, section, ...this.markedNames()]);
    const beside = step === 'startseite' ? wayLineOf(this.markedNames()) : null;
    if (beside) return `${shown} › ${beside}`;
    const alone = step === 'startseite' ? this.aloneComponent() : null;
    if (alone) return `${words.adopted} › ${alone.name}`;
    if (drawing) return shown;
    const result = this.resultOf(step);
    if (step === 'startseite') return result ? `${words.adopted} (${result})` : null;

    return result ? `${words.adopted} „${result}“ (übernommen)` : null;
  }

  private requestReveal(
    request: (Omit<SectionReveal, 'device'> | Omit<RoundReveal, 'device'>) & Pick<RevealRequest, 'unfolds'>,
    pageId?: string | null,
  ) {
    const chat = this.chat();
    if (!chat) return;

    this.pendingReveal.set({
      ...request,
      device: this.outlineDevice(),
      key: chat.key,
      pageId: pageId ?? chat.pageId ?? START_PAGE_ID,
    });
  }
}
