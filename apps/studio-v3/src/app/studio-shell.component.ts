import {
  Component,
  computed,
  effect,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import {
  BUTTON_IMPORTS,
  FORM_FIELD_IMPORTS,
  INPUT_IMPORTS,
  RADIO_GROUP_IMPORTS,
  SEGMENTED_BUTTON_IMPORTS,
  SELECT_IMPORTS,
  TREE_IMPORTS,
  TreeDirective,
  TreeNode,
} from '@ethlete/components';
import { ChatDesign, isSameDesign } from './chat-design';
import { AutoSurfaceDirective } from '@ethlete/core';
import { AloneInputs } from './canvas-messages';
import {
  changedInputValues,
  componentInputsOf,
  errorsBesideTrial,
  InputValue,
  inputValuesChanged,
  setInputValue,
  ShownInputs,
  triedFieldsOf,
  triedWith,
} from './component-inputs';
import { ComponentInputsPanelComponent } from './component-inputs-panel.component';
import { SectionActionsDirective, SectionBodyDirective, SectionStackComponent } from './section-stack.component';
import { SectionView } from './section-stack';
import { foundationCanvasOf } from './foundation-canvas';
import { adoptedSiteOf, layoutCanvasOf, logoCanvasOf } from './logo-canvas';
import { DataRowsEdit, ImageSwap, PartBoardComponent } from './part-board.component';
import { ChatPanelComponent, ChatReplies } from './chat-panel.component';
import { replaceSendOf, replacingKeptOf } from './replace-flow';
import { CommentEvent, CanvasComponent, ViewTarget } from './canvas.component';
import { ComponentPlace } from './canvas-messages';
import { FreeSectionMeta } from '../canvas/free-page-frame';
import {
  FrameOutline,
  isOutlineValue,
  openedRowsOf,
  outlineNodeValueOf,
  OutlineRow,
  outlineRowIn,
  outlineWayTo,
  outlineRowsOf,
  outlineSelectionWayOf,
  PageOutlines,
  sectionDecorativeImagesOf,
  sectionOutlineOf,
  withFrameOutline,
  componentOutlineNodeValueOf,
  componentOutlineOf,
  isComponentOutlined,
  withUndrawnImages,
} from './page-outline';
import { usedIndexOf, usedTargetOf, usedValueOf } from './used-places';
import { elementRowAt, markedPathOf } from './component-outline';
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
  roundRowIdOf,
  CanvasOption,
  CanvasRound,
  CanvasSelection,
  openPinsOf,
  pinsOffCanvasOf,
  pinLabelOf,
  pageLayoutOf,
  pageVariantsLayoutOf,
  RoundRef,
  roundsLayoutOf,
  selectionHeldBy,
  shownRoundsOf,
} from './canvas-layout';
import { heightsOfPage, PageHeights, pageHeightsWith, RevealRequest } from './canvas-reveal';
import {
  buildPageMessageOf,
  CanvasMark,
  changeRepliesOf,
  BoardSelection,
  boardGroupsOf,
  boardItemNameOf,
  boardTargetOf,
  boardViewNameOf,
  boardValueOf,
  explorerOf,
  markedSectionOf,
  markForRounds,
  MarkSource,
  pickedComponentOf,
  sectionPickableOf,
  nodeStepOf,
  NoteChip,
  noteSendOf,
  replaceContextOf,
  replaceWishOf,
  sectionEventOf,
  sectionLabelOf,
  NEW_SECTIONS,
  newSectionRoundsOf,
  sectionRoundsOf,
  changeComponentRepliesOf,
  componentRoundsOf,
  isRoundsOf,
  roundKindOf,
  roundMarksPage,
  sectionToolsOf,
  selectedNodeOf,
  nodeTargetOf,
  nodeValueOf,
  pageEventOf,
  pageNameOf,
  pageRepliesOf,
  withPageChipsOf,
  pageNodeValueOf,
  sectionNodeValueOf,
  componentNodeValueOf,
  componentTargetOf,
  ELEMENTS_VALUE_PREFIX,
  START_PAGE_ID,
  withRenderedSectionsOf,
  useLabelOf,
} from './explorer-tree';
import {
  AgentSettings,
  AgentSettingsView,
  Chat,
  GUIDE_STEPS,
  GuideStep,
  injectStudioBridge,
  Product,
  SectionAlternative,
  ViewZoom,
  Answers,
} from './studio-bridge';
import { canvasScopeOf, zoomKeyOf } from './view-key';
import {
  ComponentTreeRow,
  componentTreeOf,
  flatComponentRowsOf,
  isComponentTreeValue,
  isSdkRowValue,
  sdkPartIdOf,
  placesOfComponent,
  usedRowsOf,
  UsedRow,
} from './component-tree';
import { RevealRowDirective } from './reveal-row.directive';
import { ComponentMarkComponent } from './component-mark.component';
import { sameTreeGroups, treeSourceKeeper } from './tree-sources.ts';
import { SdkMarkComponent } from './sdk-mark.component';
import { sdkLayoutOf } from './sdk-layout';
import { drawnUsesWith, inputNamesOf, SdkDrawn, sdkFramesOf } from './sdk-screen';

const STEP_WORDS: Partial<Record<GuideStep, { adopted: string; option: string }>> = {
  richtung: { adopted: 'Richtung', option: 'Richtung' },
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

type AskedPlace = { key: string; component: string; section: string };

const canvasOf = (
  chat: ChatDesign | null,
  {
    step,
    roundSection,
    roundComponent,
    askedAt,
  }: { step: GuideStep; roundSection: string | null; roundComponent: string | null; askedAt: AskedPlace | null },
): { rounds: CanvasRound[]; current: CanvasOption | null; adoptedRound: number | null } => {
  const adopted = chat?.adopted ?? null;
  if (!chat) return { rounds: [], current: null, adoptedRound: null };

  if ((step === 'logo' || step === 'startseite') && adopted) {
    const site = adoptedSiteOf(chat, adopted);
    if (step === 'startseite' && chat.page) {
      const page = chat.page;
      const section = page.sections.find((candidate) => candidate.id === roundSection);
      const startPage = {
        id: 'page',
        name: pageNameOf(page),
        recommended: false,
        ...site,
        page: chat.page,
      };
      const component = page.components?.find((candidate) => candidate.id === roundComponent);
      if (component) {
        const at = askedAt?.key === chat.key && askedAt.component === component.id ? askedAt.section : null;

        return {
          rounds: componentRoundsOf(chat.sectionRounds, { component, page, at }).map(({ alternatives, ...round }) => ({
            ...round,
            options: alternatives.map(({ alternative, page: shown }) => ({
              id: alternative.id,
              name: alternative.name,
              recommended: alternative.recommended,
              inWork: alternative.inWork,
              drawing: alternative.drawing,
              ...site,
              page: shown,
            })),
          })),
          current: startPage,
          adoptedRound: null,
        };
      }

      const optionOf = (alternative: SectionAlternative, crop: string) => ({
        id: alternative.id,
        name: alternative.name,
        recommended: alternative.recommended,
        inWork: alternative.inWork,
        drawing: alternative.drawing,
        ...site,
        page: { ...page, component: alternative.component, crop },
      });
      const added = (page.split ? newSectionRoundsOf(chat.sectionRounds) : []).map(({ alternatives, ...round }) => ({
        ...round,
        kind: 'new' as const,
        targetId: NEW_SECTIONS,
        options: alternatives.map(({ alternative, sectionId }) => optionOf(alternative, sectionId)),
      }));

      return {
        rounds:
          section && page.split
            ? [
                ...added,
                ...sectionRoundsOf(chat.sectionRounds, { section, page }).map(({ alternatives, ...round }) => ({
                  ...round,
                  kind: 'section' as const,
                  targetId: section.id,
                  options: alternatives.map(({ alternative, section: shown }) => optionOf(alternative, shown.id)),
                })),
              ].sort((a, b) => a.number - b.number || (a.kind === 'section' ? -1 : 1))
            : [
                ...layoutCanvasOf(
                  { ...chat, layoutRounds: shownRoundsOf(chat.layoutRounds, chat.adoptedUpTo.startseite ?? null) },
                  adopted,
                ).rounds,
                ...added,
              ],
        current: startPage,
        adoptedRound: null,
      };
    }

    if (step === 'startseite') return layoutCanvasOf(chat, adopted);

    return logoCanvasOf(chat, adopted);
  }

  const foundation = adopted && foundationCanvasOf(chat, { step, adopted });
  if (foundation) return foundation;

  return {
    rounds: chat.rounds.map((round) => ({
      number: round.number,
      note: round.note,
      replies: round.replies,
      title: 'Richtung',
      plural: 'Richtungen',
      options: round.directions.map((direction) => ({
        ...direction,
        direction,
        palette: null,
        typography: null,
        spacing: null,
        icons: null,
      })),
    })),
    current: adopted
      ? {
          ...adopted,
          recommended: false,
          direction: adopted,
          palette: null,
          typography: null,
          spacing: null,
          icons: null,
        }
      : null,
    adoptedRound: adopted?.round ?? null,
  };
};

const NO_HEIGHTS: PageHeights = { scope: '', heights: {} };

@Component({
  selector: 'et-studio-shell',
  template: `
    <aside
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
                  <button (click)="triedValues.set({})" et-button type="button" size="xs" variant="transparent">
                    Zurücksetzen
                  </button>
                }
              } @else if (section.id === 'aufbau') {
                <et-segmented-button-group
                  [value]="outlineDevice()"
                  (valueChange)="showDevice($event)"
                  class="shrink-0"
                  aria-label="Gerät"
                  size="sm"
                >
                  <et-segmented-button value="desktop">Desktop</et-segmented-button>
                  <et-segmented-button value="phone">Mobil</et-segmented-button>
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
                />
              } @else if (explorerGroupOf(section.id); as group) {
                <et-tree
                  #tree="etTree"
                  [dataSource]="group.source"
                  [value]="group.value"
                  [expandedValues]="group.id === 'aufbau' ? openOutlineRows() : group.expanded"
                  [attr.aria-label]="group.name"
                  (valueChange)="pickRow({ tree, group: group.id, value: $event })"
                  (nodeActivate)="group.value === $event.value && pickMarkedRow({ tree, node: $event })"
                  (expandedValuesChange)="foldRows(group, $event)"
                  markerExpandsOnly
                >
                  <ng-template let-node etTreeNodeDef>
                    <span
                      [etRevealRow]="
                        group.value === node.value &&
                        (group.id === 'komponenten' ||
                          markedPlace()?.value === node.value ||
                          elementRow()?.value === node.value)
                      "
                      class="flex min-w-0 items-baseline gap-x-2"
                    >
                      @if (componentValues().has(node.value)) {
                        <et-component-mark />
                      } @else if (isSdkRow(node.value)) {
                        <et-sdk-mark />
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
          <span class="text-et-surface-text-muted">{{ productName() }} /</span>
          @if (board()) {
            <span class="font-semibold">{{ boardViewName() }}</span>
            @if (boardItemName(); as item) {
              <span class="truncate text-et-surface-text-muted">/ {{ item }}</span>
            }
          } @else {
            <span class="font-semibold">{{ guided() ? stepName() : 'Übersicht' }}</span>
            @if (selection(); as picked) {
              <span class="truncate text-et-surface-text-muted">/ {{ picked.label }}</span>
            }
            @if (aloneComponent(); as alone) {
              <span class="truncate text-et-surface-text-muted">/ {{ alone.name }}</span>
            }
            @if (aloneSdkRow(); as alone) {
              <span class="truncate text-et-surface-text-muted">/ {{ alone.label }}</span>
            }
          }
        </div>
        <div class="relative flex min-h-0 flex-1">
          @if (board(); as shown) {
            <et-part-board
              [view]="shown.view"
              [selected]="shown.id"
              [images]="chat()?.images ?? []"
              [imageUrls]="chat()?.imageUrls ?? {}"
              [dataSets]="chat()?.dataSets ?? []"
              [principles]="chat()?.principles ?? []"
              (jump)="jumpToUse($event)"
              (swap)="swapImage($event)"
              (rows)="setDataRows($event)"
              (principleRemove)="removePrinciple($event)"
              class="absolute inset-0 z-10"
            />
          }
          <et-canvas
            [(tool)]="tool"
            [(expanded)]="expanded"
            [layoutAt]="layoutAt()"
            [step]="step()"
            [fitKey]="fitKey()"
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
            [busy]="current.busy"
            [changing]="chat()?.changing ?? []"
            [changeMode]="changeMode()"
            [markedComponent]="markedComponent()"
            [markedElement]="markedElement()"
            [soughtPlaces]="soughtPlaces()"
            [sectionTools]="sectionTools()"
            (viewChange)="rememberZoom($event)"
            (choose)="choose($event)"
            (pickSection)="pickSection($event)"
            (pickElement)="pickElement($event)"
            (drawnUses)="usesDrawn($event)"
            (sectionMove)="moveSection(current, $event)"
            (sectionDrop)="dropSection(current)"
            (sectionReplace)="replaceSection(current)"
            (commentAdd)="addComment(current, $event)"
            (commentEdit)="bridge.updateComment(current, $event)"
            (commentDelete)="bridge.deleteComment(current, $event)"
            (adopt)="adopt(current)"
            (heights)="measured($event)"
            (renderedSections)="rendered($event)"
            (outlineChange)="outlined($event)"
            (inputsShown)="showInputs($event)"
            (frameDevice)="showDevice($event)"
          >
          </et-canvas>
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
          [drafts]="drafts().length"
          [draftsOffCanvas]="draftsOffCanvas()"
          (send)="send(current, $event)"
          (draftDelete)="bridge.deleteComment(current, $event)"
          (reply)="reply(current, $event)"
          (noteSend)="sendNote(current, $event)"
          (answer)="answer(current, $event)"
          (undo)="bridge.undoChange(current, $event)"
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
    ComponentInputsPanelComponent,
    FORM_FIELD_IMPORTS,
    INPUT_IMPORTS,
    RADIO_GROUP_IMPORTS,
    PartBoardComponent,
    SEGMENTED_BUTTON_IMPORTS,
    SELECT_IMPORTS,
    TREE_IMPORTS,
    AutoSurfaceDirective,
    ChatPanelComponent,
    CanvasComponent,
    ComponentMarkComponent,
    SdkMarkComponent,
    RevealRowDirective,
    SectionStackComponent,
    SectionBodyDirective,
    SectionActionsDirective,
  ],
  host: { class: 'flex h-full', '(document:keydown)': 'handleKey($event)' },
})
export class StudioShellComponent {
  protected bridge = injectStudioBridge();
  private canvas = viewChild(CanvasComponent);
  private partBoard = viewChild(PartBoardComponent);

  protected project = computed(() => this.bridge.project());
  protected selected = signal<string | null>(null);
  protected tool = signal<'move' | 'comment'>('move');
  protected board = signal<BoardSelection | null>(null);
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
  private outlinePick = signal<{ section: string; value: string; image?: string } | null>(null);
  private componentRowPick = signal<string | null>(null);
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
  protected boardViewName = computed(() => {
    const shown = this.board();

    return shown ? boardViewNameOf(shown.view) : '';
  });
  protected boardItemName = computed(() => {
    const shown = this.board();
    const chat = this.chat();

    return shown && chat ? boardItemNameOf(shown, chat) : null;
  });
  private product = computed<Product | null>(() => {
    const id = this.chat()?.productId;

    return this.project()?.products.find((product) => product.id === id) ?? null;
  });
  protected productName = computed(() => this.product()?.name ?? NEW_PRODUCT_LABEL);
  protected guided = computed(() => !!this.chat() && (!this.product() || this.product()?.step !== null));
  private reached = computed<GuideStep>(() => this.chat()?.step ?? 'start');
  private nodePick = signal<{ key: string; current: GuideStep; step: GuideStep } | null>(null);
  private explorer = computed(() => {
    const chat = this.chat();

    return chat ? explorerOf(chat.step, chat) : [];
  });
  private selectedNode = computed(() => {
    const picked = this.nodePick();
    const requested = picked?.key === this.chat()?.key && picked?.current === this.reached() ? picked.step : null;

    return selectedNodeOf(this.explorer(), requested);
  });
  protected step = computed<GuideStep>(() =>
    nodeStepOf(this.reached()) === this.selectedNode() ? this.reached() : this.selectedNode(),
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
  protected changeMode = computed(() => this.step() === 'startseite' && !!this.chat()?.page);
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
        : [];

    return { scope, step: this.step(), rounds, renamesBefore: chat?.renames.length ?? 0 };
  });
  private canvasMark = linkedSignal<MarkSource, CanvasMark>({
    source: this.markSource,
    computation: markForRounds,
  });
  protected selection = computed(() => this.canvasMark().selection);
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
  public aloneComponent = computed(() => {
    const chat = this.design();
    const picked = this.componentPick();
    if (!chat || !picked || picked.key !== chat.key || !this.changeMode()) return null;
    if (picked.pageId !== (chat.pageId ?? START_PAGE_ID)) return null;
    const part = pickedComponentOf(chat.page?.components, {
      id: picked.id,
      renames: chat.renames.slice(picked.renamesBefore),
    });
    const shown = part?.alone;

    return part && shown && (shown.desktop || shown.phone) && chat.page?.split
      ? { id: part.id, pickedId: picked.id, name: part.name, alone: shown }
      : null;
  });
  protected readonly INPUTS_SECTION = 'eingaben';
  private shownInputs = signal<Record<string, ShownInputs>>({});
  private triedKey = computed(() => {
    const alone = this.aloneComponent();

    return alone && `${this.chat()?.key}:${this.chat()?.pageId}:${alone.pickedId}`;
  });
  /** The values tried out on the component opened alone; another component or leaving it drops them. */
  protected triedValues = linkedSignal<string | null, Record<string, InputValue>>({
    source: this.triedKey,
    computation: () => ({}),
  });
  protected inputTrial = computed(() => {
    const tried = this.triedValues();
    const alone = this.aloneComponent();
    if (!alone) return null;
    const part = this.design()?.page?.components?.find(({ id }) => id === alone.id);
    const { desktop, phone } = alone.alone;
    const shown = this.shownInputs();
    const given = shown[`desktop:${desktop}`] ?? shown[`phone:${phone}`];

    return triedWith(componentInputsOf(part, given), tried);
  });
  protected hasTriedInputs = computed(() => {
    const trial = this.inputTrial();

    return !!trial && inputValuesChanged(trial);
  });
  private pageTrial = computed(
    () => {
      const trial = this.inputTrial();

      return trial?.fields.length ? { use: trial.startUse, values: changedInputValues(trial) } : undefined;
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private replacing = signal<{ key: string; section: string } | null>(null);
  private markedPageSection = computed(
    () => this.chat()?.page?.sections.find((section) => section.id === this.markedSection()) ?? null,
  );
  private replacingSection = computed(() => {
    const chat = this.chat();
    const replacing = this.replacing();
    const section = this.markedPageSection();

    return replacing && replacing.key === chat?.key && replacing.section === section?.id ? section : null;
  });
  /** The device whose drawing the page tree lists. */
  protected outlineDevice = signal<FrameOutline['device']>('desktop');
  /** What each drawn section holds, by the tree value of the section, and the pictures in no section, by that of „Aufbau“. */
  private outlineRows = computed(() => {
    const outlines = this.outlines();
    const device = this.outlineDevice();
    const images = this.design()?.images ?? [];

    return new Map(
      (this.design()?.pages ?? []).flatMap(({ id: pageId, page }) => {
        const names = new Map((page?.components ?? []).map((component) => [component.id, component.name]));

        const file = page?.component?.file;
        const isDrawn = file !== undefined && !!outlines[file];
        const sections = (page?.sections ?? []).map(({ id }) => ({
          id,
          entries: sectionOutlineOf(outlines, { file, id, device }),
          drawn: [
            ...sectionOutlineOf(outlines, { file, id, device: 'desktop' }),
            ...sectionOutlineOf(outlines, { file, id, device: 'phone' }),
          ],
          decorativeImages: sectionDecorativeImagesOf(outlines, { file, id }),
        }));
        const imagesAt = (isAt: (sectionId: string) => boolean) =>
          isDrawn ? images.filter(({ uses }) => uses.some((use) => use.pageId === pageId && isAt(use.sectionId))) : [];
        const besideSections = withUndrawnImages([], {
          images: imagesAt((sectionId) => !sections.some(({ id }) => id === sectionId)),
          drawn: sections.flatMap(({ drawn }) => drawn),
          decorativeImages: sectionDecorativeImagesOf(outlines, { file, id: '' }),
        });
        const pageRow = outlineNodeValueOf(pageId);

        return [
          ...sections.map(({ id, entries, drawn, decorativeImages }): [string, OutlineRow[]] => {
            const parent = sectionNodeValueOf(pageId, id);
            const shown = withUndrawnImages(entries, {
              images: imagesAt((sectionId) => sectionId === id),
              drawn,
              decorativeImages,
            });

            return [parent, outlineRowsOf(shown, { parent, names })];
          }),
          [pageRow, outlineRowsOf(besideSections, { parent: pageRow, names })] satisfies [string, OutlineRow[]],
        ];
      }),
    );
  });
  /** What the component standing alone holds on the shown device. */
  private elementOutline = computed(() => {
    const alone = this.aloneComponent();
    const page = this.design()?.page;
    const file = page?.component?.file;
    if (!alone || !file) return null;
    const device = this.outlineDevice();
    const parent = componentOutlineNodeValueOf(file, alone.id);
    const names = new Map((page.components ?? []).map(({ id, name }) => [id, name]));
    const entries =
      alone.alone[device] === null ? [] : componentOutlineOf(this.outlines(), { file, id: alone.id, device });

    return { id: alone.id, file, device, parent, rows: outlineRowsOf(entries, { parent, names }) };
  });
  private outlinePending = computed(() => {
    const alone = this.aloneComponent();
    const outline = this.elementOutline();

    return !!alone && !!outline && !!alone.alone[outline.device] && !isComponentOutlined(this.outlines(), outline);
  });
  private elementPick = signal<{ value: string; image?: string } | null>(null);
  protected elementRow = computed(() => {
    const picked = this.elementPick();

    return (picked && outlineSelectionWayOf(this.elementOutline()?.rows ?? [], picked).at(-1)) ?? null;
  });
  private usedPick = signal<{ key: string; chat: string; row: UsedRow } | null>(null);
  protected soughtPlaces = computed(() => {
    const picked = this.usedPick();
    const chat = this.design();
    const file = chat?.page?.component?.file;
    if (!picked || !file || picked.chat !== chat.key || picked.row.pageId !== (chat.pageId ?? START_PAGE_ID))
      return null;

    return { key: picked.key, file, section: picked.row.section, paths: picked.row.places.map(({ path }) => path) };
  });
  protected markedElement = computed(() => {
    const outline = this.elementOutline();
    const path = markedPathOf(this.elementRow());

    return outline && path ? { file: outline.file, device: outline.device, component: outline.id, path } : null;
  });
  private markedPlaces = computed(() => {
    const section = this.markedSection();
    const rows = this.outlineRows().get(sectionNodeValueOf(this.design()?.pageId, section ?? '')) ?? [];
    const found = (section ? (this.sectionPick()?.components ?? []) : []).map((place) => ({
      place,
      way: outlineWayTo(rows, place).filter(({ component }) => component),
    }));
    const lost = found.findIndex(({ way }) => !way.length);

    return lost < 0 ? found : found.slice(0, lost);
  });
  /** The component place marked in the page, with its row under „Aufbau“. */
  protected markedPlace = computed(() => {
    const { place, way = [] } = this.markedPlaces().at(-1) ?? {};
    const row = way.at(-1);
    if (!place || !row || this.step() !== 'startseite' || this.selection()?.variant) return null;

    const label = way.map((above) => above.label).join(' › ');

    return { id: place.id, at: place.at, value: row.value, label, places: row.places ?? [] };
  });
  protected sectionTools = computed(() => {
    const chat = this.chat();
    const page = chat?.page;
    const marked = this.markedSection();

    return this.changeMode() && page && marked && !this.markedPlace() ? sectionToolsOf(page, marked) : null;
  });
  protected markedComponent = computed(() => {
    const marked = this.markedPlace();

    return marked && { id: marked.id, places: [marked.at, ...marked.places] };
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
    const alone = this.aloneComponent();
    if (alone) return usedRowsOf(pages, { kind: 'product', id: alone.id });
    const sdkRow = this.aloneSdkRow();

    return sdkRow ? usedRowsOf(pages, { kind: 'sdk', id: sdkPartIdOf(sdkRow.value) }) : [];
  });
  private aloneSdkValue = computed(() => this.aloneSdkRow()?.value ?? null);
  private drawnUses = linkedSignal<string | null, Record<string, SdkDrawn>>({
    source: this.aloneSdkValue,
    computation: () => ({}),
  });
  private sdkFrames = computed(() => {
    const row = this.aloneSdkRow();

    return row && sdkFramesOf(row.uses ?? [], { part: sdkPartIdOf(row.value), drawn: this.drawnUses() });
  });
  private componentRowValue = computed(() => {
    const sdkRow = this.aloneSdkRow();
    if (sdkRow) return sdkRow.value;
    const alone = this.aloneComponent();
    const outlinePick = this.outlinePick();
    if (alone) {
      const places = placesOfComponent(this.componentRows(), alone.id);

      return (places.find((row) => row.value === this.componentRowPick()) ?? places[0])?.value ?? null;
    }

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
  /** The rows of „Aufbau“ on its device: what the open component holds, or the page's sections and the pictures beside them. */
  private outlineTree = computed(() => {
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

        return { value, label: name, disabled: state === 'open', children: rows.get(value) ?? [] };
      }),
      ...(rows.get(outlineNodeValueOf(page.pageId ?? START_PAGE_ID)) ?? []).map((row) => ({ ...row, disabled: false })),
    ];
  });
  /** The marked row of „Aufbau“; a mark without a row of its own stands on the nearest one above it. */
  private outlineValue = computed(() => {
    if (this.elementOutline()) return this.elementRow()?.value ?? null;
    const picked = this.outlinePick();
    const rows = picked ? (this.outlineRows().get(picked.section) ?? []) : [];
    const pickedValue = (picked && outlineSelectionWayOf(rows, picked).at(-1)?.value) ?? null;
    if (this.board()) return pickedValue;
    const marked = this.selectedNode() === 'startseite' ? this.markedSection() : null;
    if (!marked || this.componentRowValue()) return null;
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
    () => {
      const node = this.selectedNode();
      const pageId = this.chat()?.pageId ?? null;
      const shown = this.board();
      const chat = this.chat();
      const boardSources = chat
        ? boardGroupsOf({
            dataSets: chat.dataSets,
            principles: chat.principles,
          }).map((group) => {
            const nodes: TreeNode<string>[] = group.items.map((item) => ({
              value: boardValueOf({ view: group.id, id: item.id }),
              label: item.name,
              isLeaf: true,
            }));
            const value = shown?.view === group.id && shown.id ? boardValueOf(shown) : null;

            return {
              id: group.id,
              name: group.name,
              source: { loadChildren: (parent: TreeNode<string> | null) => (parent ? [] : nodes) },
              value,
              expanded: [] as string[],
              key: JSON.stringify(nodes),
            };
          })
        : [];

      const componentRowValue = this.componentRowValue();
      const foldedByHand = untracked(this.foldedByHand);
      const outlineChildrenOf = (value: string, rows: OutlineRow[]): [string, TreeNode<string>[]][] =>
        rows.length
          ? [
              [value, rows.map((row) => ({ value: row.value, label: row.label, isLeaf: !row.children.length }))],
              ...rows.flatMap((row) => outlineChildrenOf(row.value, row.children)),
            ]
          : [];
      const marked = node === 'startseite' ? this.markedSection() : null;
      const guideSources = this.explorer().map((group) => {
        const nodes: TreeNode<string>[] = group.nodes.map((item) => ({
          value: nodeValueOf(item),
          label: item.name,
          isLeaf: true,
          disabled: item.state === 'open',
        }));
        const isShown = !shown && !componentRowValue && group.nodes.some((item) => item.step === node);
        const value = !isShown ? null : node !== 'startseite' ? node : marked ? null : pageNodeValueOf(pageId);

        return {
          id: group.id,
          name: group.name,
          source: { loadChildren: (parent: TreeNode<string> | null) => (parent ? [] : nodes) },
          value,
          expanded: [] as string[],
          key: JSON.stringify(nodes),
        };
      });

      const shownPage = this.shownPage();
      const outlineTree = this.outlineTree();
      const outlineValue = this.outlineValue();
      const outlineNodes: TreeNode<string>[] = shownPage
        ? [
            ...outlineTree.map(({ value, label, children, disabled }) => ({
              value,
              label,
              isLeaf: !children.length,
              disabled,
            })),
          ]
        : [];
      const outlineChildren: Record<string, TreeNode<string>[]> = Object.fromEntries(
        outlineTree.flatMap((row) => outlineChildrenOf(row.value, row.children)),
      );
      const outlineSources =
        shownPage &&
        !this.aloneSdkRow() &&
        (shownPage.sections.length || shownPage.elements.length || outlineTree.length)
          ? [
              {
                id: 'aufbau',
                name: 'Aufbau',
                source: {
                  loadChildren: (parent: TreeNode<string> | null) =>
                    parent ? (outlineChildren[parent.value] ?? []) : outlineNodes,
                },
                value: outlineValue,
                expanded: [] as string[],
                key: JSON.stringify([outlineNodes, outlineChildren]),
              },
            ]
          : [];

      const componentTree = this.componentTree();
      const nodesOf = (rows: ComponentTreeRow[]) =>
        rows.map((row): TreeNode<string> => ({ value: row.value, label: row.label, isLeaf: !row.children.length }));
      const rowsByValue = new Map(this.componentRows().map((row) => [row.value, row]));
      const rootNodes = nodesOf(componentTree);
      const value = shown ? null : componentRowValue;
      const componentSources = componentTree.length
        ? [
            {
              id: 'komponenten',
              name: 'Komponenten',
              source: {
                loadChildren: (parent: TreeNode<string> | null) =>
                  parent ? nodesOf(rowsByValue.get(parent.value)?.children ?? []) : rootNodes,
              },
              value,
              expanded: [
                ...new Set([
                  ...componentTree.flatMap(openedRowsOf),
                  ...[...foldedByHand.keys()].filter((row) => rowsByValue.get(row)?.children.length),
                ]),
              ].filter((row) => foldedByHand.get(row) !== false),
              key: JSON.stringify(componentTree),
            },
          ]
        : [];

      const usedNodes = this.usedRows().map(({ pageName, sectionName }, index): TreeNode<string> => ({
        value: usedValueOf(index),
        label: useLabelOf({ pageName, section: sectionName }),
        isLeaf: true,
      }));
      const usedSources = usedNodes.length
        ? [
            {
              id: 'verwendet',
              name: 'Verwendet',
              source: { loadChildren: (parent: TreeNode<string> | null) => (parent ? [] : usedNodes) },
              value: null,
              expanded: [] as string[],
              key: JSON.stringify(['verwendet', usedNodes]),
            },
          ]
        : [];

      return [...guideSources, ...componentSources, ...boardSources, ...outlineSources, ...usedSources].map((group) =>
        this.keepTreeSource(group),
      );
    },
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
  private askedAt = signal<AskedPlace | null>(null);
  private canvasState = computed(() =>
    canvasOf(this.design(), {
      step: this.step(),
      roundSection: this.markedSection(),
      roundComponent: this.aloneComponent()?.id ?? null,
      askedAt: this.askedAt(),
    }),
  );
  private adoptedUpTo = computed(() => {
    const { adoptedRound } = this.canvasState();
    if (adoptedRound === null) return null;

    return this.design()?.adoptedUpTo[this.step()] ?? adoptedRound;
  });
  private shownRounds = computed(() => shownRoundsOf(this.canvasState().rounds, this.adoptedUpTo()));
  protected viewTarget = computed<ViewTarget | null>(() => {
    const productId = this.design()?.productId;

    return productId ? { productId, step: this.step(), pageId: this.design()?.pageId ?? null } : null;
  });
  private heights = computed(() =>
    heightsOfPage(this.measuredHeights(), canvasScopeOf(this.viewTarget(), this.step())),
  );
  protected layoutAt = computed(() => {
    const current = this.canvasState().current;
    const page = current?.page;
    const sdkRow = this.aloneSdkRow();
    const sdkFrames = this.sdkFrames();
    if (current && sdkRow && sdkFrames?.length) {
      const pages = this.design()?.pages ?? [];
      const options = {
        part: { id: sdkPartIdOf(sdkRow.value), name: sdkRow.label },
        frames: sdkFrames,
        inputs: inputNamesOf(sdkRow.uses ?? []),
        current,
        heights: this.heights(),
        pageOf: (pageId: string) => {
          const shown = pages.find(({ id }) => id === pageId);

          return shown?.page ? { name: shown.name, page: shown.page } : null;
        },
      };
      const base = sdkLayoutOf({ ...options, zoom: 1 });
      if (base) return (zoom: number) => sdkLayoutOf({ ...options, zoom }) ?? base;
    }
    const alone = this.aloneComponent();
    if (current && page?.split && alone) {
      const trial = this.pageTrial();
      const devicePages = Object.fromEntries(
        (['desktop', 'phone'] as const).flatMap((device) => {
          const shown = alone.alone[device];
          if (shown === null) return [];

          return [[device, { ...page, alone: shown, trial }]];
        }),
      );
      const options = {
        option: { ...current, id: `component:${alone.pickedId}`, name: alone.name, page },
        devicePages,
        heights: this.heights(),
        label: alone.name,
        idBase: `component-${alone.pickedId}`,
        fit: true,
        component: { id: alone.id, name: alone.name },
        rounds: this.canvasState().rounds,
        expanded: this.expanded(),
      };

      return (zoom: number) => pageLayoutOf({ ...options, zoom });
    }
    if (current && page) {
      const heights = this.heights();

      const marked = this.markedSection();
      const options = {
        option: { ...current, page },
        heights,
        label: 'Aktuell',
        marked,
        rounds: this.canvasState().rounds,
        expanded: this.expanded(),
      };

      return (zoom: number) => pageLayoutOf({ ...options, zoom });
    }
    if (this.step() === 'startseite' && !current) {
      const variants = {
        rounds: this.canvasState().rounds,
        heights: this.heights(),
        expanded: this.expanded(),
      };

      return (zoom: number) => pageVariantsLayoutOf({ ...variants, zoom });
    }
    const input = {
      rounds: this.canvasState().rounds,
      current: this.canvasState().current,
      currentRound: this.canvasState().adoptedRound,
      adoptedUpTo: this.adoptedUpTo(),
      expanded: this.expanded(),
      heights: this.heights(),
    };

    return (zoom: number) => roundsLayoutOf({ ...input, zoom });
  });
  protected fitKey = computed(
    () =>
      `${this.selected()}:${this.step()}:${this.chat()?.pageId ?? ''}:${this.changeMode() ? '' : this.shownRounds().length}:${this.canvasState().current?.id ?? ''}:${this.canvasState().adoptedRound ?? ''}:${this.changeMode() ? '' : (this.markedSection() ?? '')}:${this.aloneComponent()?.pickedId ?? this.aloneSdkRow()?.value ?? ''}`,
  );
  protected savedView = computed(() => {
    const target = this.viewTarget();

    return target ? (this.bridge.remembered()?.zooms[zoomKeyOf(target)] ?? null) : null;
  });
  protected focusRow = computed(() => {
    if (this.changeMode()) return null;
    const newest = this.shownRounds().at(-1);
    if (newest) return roundRowIdOf(newest);

    return this.adoptedUpTo() === null ? null : 'current';
  });
  protected newRound = computed(() => {
    const chat = this.chat();
    if (!chat || !this.changeMode()) return null;
    const newest = this.shownRounds().at(-1);

    return {
      count: chat.sectionRounds.length,
      row: newest ? roundRowIdOf(newest) : null,
    };
  });
  protected chatContext = computed(() => this.contextOf(true));
  private plainContext = computed(() => this.contextOf(false));
  private newSectionVariant = computed(() => {
    const variant = this.selection()?.variant;

    return variant?.kind === 'new' ? variant : null;
  });
  protected replies = computed<ChatReplies | null>(() => {
    const key = this.chat()?.key;
    const page = this.canvasState().current?.page;
    const marked = this.markedPageSection();
    // The open question already offers these pages.
    const asked = this.chat()?.items.some((item) => item.kind === 'questions' && item.next && !item.answered);
    const missing = asked ? [] : (this.chat()?.missingPages ?? []);
    const turn = this.chat()?.items.length ?? 0;
    const place = this.markedPlace();
    const placed = place && page?.components?.find(({ id }) => id === place.id);
    if (key && page && marked && placed && this.changeMode()) {
      return withPageChipsOf(
        changeComponentRepliesOf({
          key,
          page,
          component: placed,
          rounds: this.chat()?.sectionRounds ?? [],
          selected: null,
          marked: { context: this.plainContext() ?? '', section: marked.id },
        }),
        { missingPages: missing, turn },
      );
    }
    if (key && page && marked && this.changeMode()) {
      return withPageChipsOf(
        changeRepliesOf({
          key,
          page,
          section: marked,
          rounds: this.chat()?.sectionRounds ?? [],
          selected: this.selection()?.variant ?? null,
        }),
        { missingPages: missing, turn },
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
        { missingPages: missing, turn },
      );
    }
    if (key && page && this.changeMode())
      return withPageChipsOf(pageRepliesOf({ key, page }), { missingPages: missing, turn });
    if (key && page)
      return withPageChipsOf({ key: `${key}:${this.step()}:page`, texts: [] }, { missingPages: missing, turn });
    const newest = this.shownRounds().at(-1);
    if (!key || !newest) return null;

    return { key: `${key}:${this.step()}:${newest.number}`, texts: newest.replies };
  });
  public chatContextSection = computed(() => {
    const step = this.step();
    if (step !== 'startseite') return null;

    return this.replacingSection()?.id ?? (this.newSectionVariant() ? null : this.markedSection());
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
  protected openComments = computed(() =>
    openPinsOf(this.chat()?.comments ?? [], {
      step: this.step(),
      rounds: this.roundRefs(),
      pageId: this.chat()?.pageId ?? START_PAGE_ID,
    }),
  );
  protected drafts = computed(() => this.openComments().filter((comment) => comment.sentAt === null));
  protected draftsOffCanvas = computed(() => pinsOffCanvasOf(this.layoutAt()(1), this.drafts()));
  private restoredProject: string | null = null;

  constructor() {
    effect(() => {
      const project = this.project();
      if ((project?.path ?? null) === this.restoredProject) return;

      this.restoredProject = project?.path ?? null;
      untracked(() => {
        this.selected.set(null);
        this.markPlace(null);
        this.nodePick.set(null);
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
      const replacing = this.replacing();
      const kept = replacingKeptOf(replacing, {
        key: this.chat()?.key,
        step: this.step(),
        section: this.markedSection(),
      });
      if (replacing && !kept) untracked(() => this.replacing.set(null));
    });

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
      const selection = this.selection();
      if (selection && !selectionHeldBy(this.layoutAt()(1), { selection, step: this.step() }))
        untracked(() => this.clearSelection());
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

        return this.bridge.saveAgentSettings(this.agentDraft()).then(() => {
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
    this.board.set(null);
    this.selected.set(this.bridge.startProduct(base));
    this.clearSelection();
    this.pendingReveal.set(null);
  }

  protected select(key: unknown) {
    if (typeof key !== 'string') return;
    this.board.set(null);
    this.newProduct.update(newProductFormAfterSwitch);

    const product = this.project()?.products.find((candidate) => candidate.id === key);
    if (product) this.bridge.openProduct(product);
    this.selected.set(key);
    this.clearSelection();
    this.pendingReveal.set(null);
    const chat = this.bridge.chats()[key];
    const current = chat?.step;
    const remembered = rememberedStepOf(this.bridge.remembered()?.steps, chat ?? { key, productId: null });
    this.nodePick.set(current && remembered ? { key, current, step: remembered } : null);
  }

  protected jumpToUse(value: string) {
    const chat = this.chat();
    const target = nodeTargetOf(value);
    const section = target.section;
    if (!section && target.pageId) {
      this.pickNode(value);

      return;
    }
    const page =
      target.pageId === (chat?.pageId ?? START_PAGE_ID)
        ? chat?.page
        : chat?.pages.find((candidate) => candidate.id === target.pageId)?.page;
    if (!section || !sectionPickableOf({ page, id: section })) return;

    this.pickNode(value);
    this.requestReveal({ section }, target.pageId);
  }

  protected showDevice(device: unknown) {
    if ((device !== 'desktop' && device !== 'phone') || device === this.outlineDevice()) return;

    this.outlineDevice.set(device);
    const only = this.markedPageSection()?.only;
    const places = this.markedPlaces().map(({ place }) => place);
    if (!this.elementRow()) this.elementPick.set(null);
    const pick = this.sectionPick();
    if (pick) {
      const place = only && only !== device ? null : pick.components ? { ...pick, components: places } : pick;
      this.canvasMark.update((mark) => ({ ...mark, place }));
    }
    this.outlinePick.update((pick) =>
      pick &&
      isOutlineValue(pick.value) &&
      !outlineSelectionWayOf(this.outlineRows().get(pick.section) ?? [], pick).length
        ? null
        : pick,
    );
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
      for (const row of [...group.expanded, ...folded.keys()]) if (!opened.includes(row)) next.set(row, false);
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
    if (this.explorerGroupOf(group)?.value === null) tree.value.set(null);
  }

  /** For a click on the row that is marked already: the tree reports no new value for it. */
  protected pickMarkedRow({ tree, node }: { tree: TreeDirective<string, string | null>; node: TreeNode<string> }) {
    tree.expand(node);
    this.pickNode(node.value);
    if (this.board()) this.partBoard()?.revealSelected();
    else if (!this.pendingReveal()) this.canvas()?.revealFrames(this.outlineDevice());
  }

  protected pickElement({ path }: { path: readonly number[] | null }) {
    const rows = this.outlineTree();
    const row = path && elementRowAt(rows, path);
    this.openRows.update((state) => markOpenRows(state, { rows, value: row?.value ?? null }));
    this.elementPick.set(row);
  }

  protected pickNode(value: unknown) {
    const elementRow = typeof value === 'string' ? outlineRowIn(this.elementOutline()?.rows ?? [], value) : null;
    if (elementRow?.component) {
      this.openComponent(this.chat()?.pageId ?? START_PAGE_ID, elementRow.component);

      return;
    }
    if (elementRow) {
      const image = this.chat()?.images.find(({ id }) => id === elementRow.image);
      this.board.set(image ? { view: 'bilder', id: image.id } : null);
      this.elementPick.set(elementRow);

      return;
    }
    this.usedPick.set(null);
    const used = usedIndexOf(value);
    if (used !== null) {
      this.pickUsedRow(this.usedRows()[used]);

      return;
    }
    this.elementPick.set(null);
    this.outlinePick.set(null);
    if (typeof value === 'string' && isOutlineValue(value)) {
      this.pickOutlineRow(value);

      return;
    }
    if (typeof value === 'string' && isComponentTreeValue(value)) {
      this.pickComponentRow(value);

      return;
    }
    this.pendingReveal.set(null);
    const board = typeof value === 'string' ? boardTargetOf(value) : null;
    if (board) {
      this.board.set(board);

      return;
    }
    const component = typeof value === 'string' ? componentTargetOf(value) : null;
    if (typeof value === 'string' && value.startsWith(ELEMENTS_VALUE_PREFIX) && !component) return;
    this.board.set(null);
    const chat = this.chat();
    const key = chat?.key;
    if (!key || typeof value !== 'string') return;
    if (component) {
      if (chat.pages.length && component.pageId !== (chat.pageId ?? START_PAGE_ID)) {
        this.bridge.showPage(chat, component.pageId);
      }
      this.markPlace({ key, ...component, renamesBefore: chat.renames.length });
      this.nodePick.set({ key, current: this.reached(), step: 'startseite' });

      return;
    }
    const target = nodeTargetOf(value);
    if (target.pageId && chat.pages.length && target.pageId !== (chat.pageId ?? START_PAGE_ID)) {
      this.bridge.showPage(chat, target.pageId);
    }
    if (target.section) {
      const page = target.pageId ? chat.pages.find(({ id }) => id === target.pageId)?.page : chat.page;
      const only = page?.sections.find(({ id }) => id === target.section)?.only;
      if (only) this.outlineDevice.set(only);
      this.markPlace({ key, pageId: target.pageId ?? chat.pageId ?? START_PAGE_ID, section: target.section });
      this.nodePick.set({ key, current: this.reached(), step: 'startseite' });
      this.requestReveal({ section: target.section, onlyIfHidden: true }, target.pageId);

      return;
    }
    this.markPlace(null);
    const node = this.explorer()
      .flatMap((group) => group.nodes)
      .find((candidate) => nodeValueOf(candidate) === value);
    if (!node || node.state === 'open') return;

    this.nodePick.set({ key, current: this.reached(), step: node.step });
  }

  protected isElementRow(value: unknown) {
    return !!this.elementRowOf(value) || this.useCounts().has(value);
  }

  protected resultOfValue(value: unknown) {
    return (
      this.explorer()
        .flatMap((group) => group.nodes)
        .find((node) => node.step !== 'startseite' && nodeValueOf(node) === value)?.result ??
      this.elementRowOf(value)?.note ??
      this.useCounts().get(value)
    );
  }

  protected adopt(chat: Chat) {
    const selection = this.selection();
    const variant = selection?.variant;
    if (!variant || selection.step !== this.step()) return;

    const step = this.step();
    const words = STEP_WORDS[step];
    if (!words) return;

    const target = step === 'startseite' ? adoptTargetOf(variant, this.markedSection()) : null;
    const section = target?.section ?? null;
    if (section && target?.component) {
      const name = chat.page?.components?.find(({ id }) => id === section)?.name ?? '';
      this.bridge.adopt(chat, {
        step,
        round: variant.round,
        id: variant.id,
        section,
        component: true,
        text: `Komponente „${name}“: „${variant.label}“ übernommen.`,
      });
      const from = this.componentPick()?.from;
      if (from !== undefined) this.markPlace(from);
      else this.clearSelection();

      return;
    }
    if (section) {
      const after = target?.after === true;
      const inserted = chat.sectionRounds
        .find((round) => round.number === variant.round && isRoundsOf(round, { section, after }))
        ?.alternatives.find((alternative) => alternative.id === variant.id)?.section;
      this.bridge.adopt(chat, {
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
      this.clearSelection();

      return;
    }
    const again = this.resultOf(step) ? ' erneut' : '';
    this.bridge.adopt(chat, {
      step,
      round: variant.round,
      id: variant.id,
      text: `${step === 'startseite' ? this.shownPageName() : words.adopted} „${variant.label}“${again} übernommen.`,
    });
    this.clearSelection();
  }

  protected send(chat: Chat, text: string) {
    this.deliver(chat, { text, typed: true });
  }

  protected reply(chat: Chat, text: string) {
    this.deliver(chat, { text, typed: false });
  }

  protected answer(chat: Chat, input: { itemId: string; answers: Answers; text: string }) {
    const item = chat.items.find((candidate) => candidate.id === input.itemId);
    if (item?.kind !== 'questions' || !item.next) {
      this.bridge.answer(chat, input);

      return;
    }
    const [picked] = Object.values(input.answers)[0] ?? [];
    this.bridge.answerNextPage(chat, input);
    if (picked?.startsWith('page:')) this.reply(chat, buildPageMessageOf(picked.slice('page:'.length)));
  }

  protected sendNote(chat: Chat, { chip, note }: { chip: NoteChip; note: string }) {
    const message = noteSendOf(chip, note);
    if (message) {
      if (!replaceSendOf({ replacing: !!this.replacingSection(), text: message.text, typed: false }).keeps)
        this.replacing.set(null);
      this.keepAskedPlace(chat);
      this.bridge.send(chat, {
        ...message,
        step: this.step(),
        context: chip.context,
        contextSection: chip.contextSection,
        contextComponent: chip.contextComponent,
        frameErrors: this.frameErrors(),
        comments: this.drafts(),
      });
    }
  }

  protected choose(selection: CanvasSelection | null) {
    this.pendingReveal.set(null);
    const variant = selection?.variant;
    this.canvasMark.update((mark) => ({
      ...mark,
      place:
        this.changeMode() &&
        ((!selection && mark.place && 'section' in mark.place) || (variant && roundMarksPage(variant.kind)))
          ? null
          : mark.place,
      selection: selection && { ...selection, step: this.step() },
    }));
  }

  protected pickSection({ section, components }: { section: string; components: readonly ComponentPlace[] }) {
    const key = this.chat()?.key;
    if (!key) return;
    const pageId = this.chat()?.pageId ?? START_PAGE_ID;
    const sectionValue = sectionNodeValueOf(pageId, section);
    const rows = this.outlineRows().get(sectionValue) ?? [];
    const listed = components.filter((place) => outlineWayTo(rows, place).length);
    const places = section === this.markedSection() ? listed : [];
    const [marked] = places.slice(-1);
    if (marked) {
      const value = outlineWayTo(rows, marked).at(-1)?.value ?? null;
      this.openRows.update((state) => markOpenRows(state, { rows: this.outlineTree(), value }));
    }

    this.outlinePick.set(null);
    this.replacing.set(null);
    this.markPlace({ key, pageId, section, components: places });
    this.requestReveal({ section, onlyIfHidden: true, roundOnly: true });
  }

  protected moveSection(chat: Chat, delta: -1 | 1) {
    const section = this.markedPageSection();
    if (section && chat.page) {
      this.bridge.moveSection(chat, {
        section: section.id,
        delta,
        text: pageEventOf(chat.page, sectionEventOf({ page: chat.page, section, action: delta < 0 ? 'up' : 'down' })),
      });
    }
  }

  protected dropSection(chat: Chat) {
    const section = this.markedPageSection();
    if (!section || !chat.page) return;

    this.markPlace(null);
    this.bridge.dropSection(chat, {
      section: section.id,
      text: pageEventOf(chat.page, sectionEventOf({ page: chat.page, section, action: 'drop' })),
    });
  }

  protected replaceSection(chat: Chat) {
    const section = this.markedPageSection();
    if (section && chat.page) this.replacing.set({ key: chat.key, section: section.id });
  }

  protected measured(heights: PageHeights) {
    this.measuredHeights.update((current) => pageHeightsWith(current, heights));
  }

  protected showInputs({ alone, device, values }: AloneInputs) {
    this.shownInputs.update((shown) => ({ ...shown, [`${device}:${alone}`]: values }));
  }

  protected tryInput(change: { key: string; value: InputValue }) {
    const trial = this.inputTrial();
    if (trial) this.triedValues.set(changedInputValues(setInputValue(trial, change)));
  }

  protected usesDrawn(drawn: Record<string, SdkDrawn>) {
    this.drawnUses.update((current) => drawnUsesWith(current, drawn));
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
    { frame, x, y, section, componentId, sdk, pageId, sectionId, sectionY, newSection, width, text }: CommentEvent,
  ) {
    const alone = frame.component ? this.aloneComponent() : null;
    const page = pageId ?? chat.pageId;
    this.bridge.addComment(chat, {
      step: this.step(),
      round: frame.round,
      adoptedRound: frame.round === null && !sdk ? frame.adoptedRound : null,
      device: frame.device,
      option: frame.optionId,
      optionName: frame.selectLabel,
      section:
        pinLabelOf({
          frame: '',
          section: sdk ? null : (alone?.name ?? section),
        }) || null,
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

  protected setDataRows(request: DataRowsEdit) {
    const chat = this.chat();
    if (chat) this.bridge.setDataRows(chat, request);
  }

  public handleKey(event: KeyboardEvent) {
    const target = event.target;
    const typing =
      target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA'].includes(target.tagName));
    if (event.key === 'Escape' && this.agentOpen() && !event.metaKey && !event.ctrlKey) {
      this.toggleAgentSettings();

      return;
    }
    if (event.metaKey || event.ctrlKey || typing) return;

    if (event.key === 'Escape') {
      const closesList = target instanceof HTMLElement && target.matches('[role="combobox"][aria-expanded="true"]');
      if (closesList || this.canvas()?.endOperate()) return;

      if (this.elementRow() && !this.board()) {
        this.elementPick.set(null);

        return;
      }
      const leavesComponent = this.aloneComponent() && !this.board() && !this.selection();
      const above = this.markedPlace() ? this.markedPlaces().slice(0, -1) : null;
      this.clearSelection();
      this.pendingReveal.set(null);
      this.replacing.set(null);
      if (this.changeMode()) {
        const pick = this.sectionPick();
        if (pick) this.markPlace(above ? { ...pick, components: above.map(({ place }) => place) } : null);
        else if (leavesComponent) this.markPlace(null);
      }
    } else if (event.code === 'Digit1' && event.shiftKey) this.canvas()?.fit();
    else if (event.key === '+' || event.key === '=') this.canvas()?.zoomBy(1.25);
    else if (event.key === '-') this.canvas()?.zoomBy(1 / 1.25);
    else if (event.key === 'v' || event.key === 'V') this.tool.set('move');
    else if (event.key === 'c' || event.key === 'C') this.tool.set('comment');
  }

  private markPlace(place: CanvasMark['place']) {
    this.canvasMark.update((mark) => ({ ...mark, place, selection: null }));
  }

  private clearSelection() {
    this.canvasMark.update((mark) => ({ ...mark, selection: null }));
  }

  private openComponent(pageId: string | null, component: string) {
    const [entry] = placesOfComponent(this.componentRows(), component);
    this.openComponentRows(entry?.around ?? []);
    this.pickNode(componentNodeValueOf(pageId, component));
  }

  private openComponentRows(rows: readonly string[]) {
    this.foldedByHand.update((folded) => new Map([...folded, ...rows.map((row) => [row, true] as const)]));
  }

  private pickUsedRow(row: UsedRow | undefined) {
    const chat = this.chat()?.key;
    if (!row || !chat) return;
    this.pickNode(sectionNodeValueOf(row.pageId, row.section));
    this.pendingReveal.set(null);
    this.usedPick.set({ key: crypto.randomUUID(), chat, row });
  }

  private markUsedPlace() {
    const sought = this.soughtPlaces();
    if (!sought) return;
    const target = usedTargetOf(this.outlines()[sought.file], { key: sought.key, shown: this.outlineDevice() });
    if (target === undefined) return;
    this.usedPick.set(null);
    const { section } = sought;
    if (this.markedSection() !== section) return;
    if (target) {
      this.showDevice(target.device);
      this.pickSection({ section, components: target.components });
    }
    this.requestReveal({ section, span: target?.span, onlyIfHidden: true });
  }

  private pickOutlineRow(value: string) {
    for (const [section, rows] of this.outlineRows()) {
      const row = outlineRowIn(rows, value);
      if (!row) continue;
      const { pageId } = nodeTargetOf(section);
      if (row.component) {
        this.openComponent(pageId, row.component);

        return;
      }
      const image = this.chat()?.images.find(({ id }) => id === row.image);
      this.pickNode(image ? boardValueOf({ view: 'bilder', id: image.id }) : section);
      this.outlinePick.set({ section, value, ...(row.image && { image: row.image }) });

      return;
    }
  }

  private pickComponentRow(value: string) {
    const row = this.componentRows().find((candidate) => candidate.value === value);
    if (!row) return;
    const shownPageId = this.chat()?.pageId ?? START_PAGE_ID;
    if (row.component) {
      const pageId = row.pages.includes(shownPageId) ? shownPageId : row.pages[0];
      this.componentRowPick.set(value);
      this.openComponentRows([...row.around, value]);
      this.pickNode(componentNodeValueOf(pageId, row.component));

      return;
    }
    const key = this.chat()?.key;
    if (!key || !row.uses?.length) return;
    this.pendingReveal.set(null);
    this.board.set(null);
    this.markPlace({ key, pageId: shownPageId, sdkRow: value });
    this.nodePick.set({ key, current: this.reached(), step: 'startseite' });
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

  private deliver(chat: Chat, { text, typed }: { text: string; typed: boolean }) {
    const replacing = this.replacingSection();
    const flow = replaceSendOf({ replacing: !!replacing, text, typed });
    this.keepAskedPlace(chat);
    if (replacing && chat.page && flow.wish) {
      this.replacing.set(null);
      this.bridge.send(chat, {
        ...replaceWishOf({ page: chat.page, section: replacing, wish: flow.wish }),
        step: this.step(),
        frameErrors: this.frameErrors(),
        comments: this.drafts(),
      });

      return;
    }
    if (!flow.keeps) this.replacing.set(null);
    this.bridge.send(chat, {
      text,
      step: this.step(),
      context: this.plainContext(),
      contextSection: this.chatContextSection(),
      contextComponent:
        this.step() === 'startseite' ? (this.aloneComponent()?.id ?? this.markedPlace()?.id ?? null) : null,
      frameErrors: this.frameErrors(),
      comments: this.drafts(),
    });
  }

  private keepAskedPlace({ key }: Chat) {
    const pin = this.drafts()
      .filter((draft) => draft.componentId && draft.sectionId)
      .at(-1);
    const component = pin?.componentId ?? this.markedPlace()?.id;
    const section = pin?.sectionId ?? this.chatContextSection();
    if (component && section) this.askedAt.set({ key, component, section });
  }

  private frameErrors() {
    return this.board() ? [] : errorsBesideTrial(this.canvas()?.frameErrors() ?? [], this.inputTrial());
  }

  private contextOf(replaceAware: boolean) {
    const step = this.step();
    const stepWords = STEP_WORDS[step];
    const variant = this.selection()?.variant;
    if (!stepWords) return null;
    const words = step === 'startseite' ? { adopted: this.shownPageName(), option: this.shownPageName() } : stepWords;
    const component = step === 'startseite' ? this.aloneComponent() : null;
    if (component) {
      const name = `Komponente „${component.name}“`;

      return variant ? `${name} „${variant.label}“ aus Runde ${variant.round}` : name;
    }
    const sdkRow = step === 'startseite' ? this.aloneSdkRow() : null;
    if (sdkRow) return `SDK-Komponente „${sdkRow.label}“`;
    const replacing = replaceAware ? this.replacingSection() : null;
    const page = this.chat()?.page;
    if (replacing && page) return replaceContextOf(page, replacing);
    const added = this.newSectionVariant();
    if (added) return `Neuer Abschnitt „${added.label}“ aus Runde ${added.round}`;
    const section = step === 'startseite' ? sectionNameOf(this.chat(), this.markedSection()) : null;
    if (variant && section) return `${section} „${variant.label}“ aus Runde ${variant.round}`;
    if (variant) return `${words.option} „${variant.label}“ aus Runde ${variant.round}`;
    if (section) return [words.adopted, section, this.markedPlace()?.label].filter(Boolean).join(' › ');
    const alone = step === 'startseite' ? this.aloneComponent() : null;
    if (alone) return `${words.adopted} › ${alone.name}`;
    const result = this.resultOf(step);
    if (step === 'startseite') return result ? `${words.adopted} (${result})` : null;

    return result ? `${words.adopted} „${result}“ (übernommen)` : null;
  }

  private requestReveal(request: Omit<RevealRequest, 'device'>, pageId?: string | null) {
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
