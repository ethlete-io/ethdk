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
  SELECT_IMPORTS,
  TREE_IMPORTS,
  TreeNode,
} from '@ethlete/components';
import { AutoSurfaceDirective } from '@ethlete/core';
import { headingStyleOfChat, siteStyleOfChat } from './direction-theme';
import { adoptedSiteOf, layoutCanvasOf, logoCanvasOf } from './logo-canvas';
import { DataRowsEdit, ImageSwap, PartBoardComponent } from './part-board.component';
import { ChatPanelComponent, ChatReplies } from './chat-panel.component';
import { replaceSendOf, replacingKeptOf } from './replace-flow';
import { CommentEvent, CanvasComponent, ViewTarget } from './canvas.component';
import { FreeSectionMeta } from '../canvas/free-page-frame';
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
  askedAgainOf,
  BoardCell,
  boardFramesOf,
  boardLayoutOf,
  NO_PLACES,
  PartSize,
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
  answeredTargetOf,
  buildPageMessageOf,
  changePartRepliesOf,
  changeRepliesOf,
  BoardSelection,
  boardGroupsOf,
  boardOf,
  boardTargetOf,
  boardViewNameOf,
  boardValueOf,
  explorerOf,
  markedPartOf,
  markedSectionOf,
  pickedComponentOf,
  sectionPickableOf,
  PART_NODE_PREFIX,
  partNameOf,
  partRoundsOf,
  nodeStepOf,
  NoteChip,
  noteMessageOf,
  replaceContextOf,
  replaceWishOf,
  sectionEventOf,
  sectionLabelOf,
  newSectionRoundsOf,
  sectionRoundsOf,
  changeComponentRepliesOf,
  componentRoundsOf,
  isRoundsOf,
  roundKindOf,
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
  elementsNodeValueOf,
  ELEMENTS_VALUE_PREFIX,
  ExplorerNode,
  ExplorerSection,
  START_PAGE_ID,
  withRenderedSectionsOf,
  statesOf,
} from './explorer-tree';
import {
  AgentSettings,
  AgentSettingsView,
  Chat,
  GUIDE_STEPS,
  GuideStep,
  injectStudioBridge,
  Product,
  ViewZoom,
  Answers,
} from './studio-bridge';
import { canvasScopeOf, zoomKeyOf } from './view-key';
import { DeviceMarkComponent } from './device-mark.component';

const STEP_WORDS: Partial<Record<GuideStep, { adopted: string; option: string }>> = {
  richtung: { adopted: 'Richtung', option: 'Richtung' },
  farben: { adopted: 'Farben', option: 'Palette' },
  schrift: { adopted: 'Schrift', option: 'Schriftpaar' },
  abstaende: { adopted: 'Abstände', option: 'Abstandsskala' },
  icons: { adopted: 'Icons', option: 'Iconset' },
  logo: { adopted: 'Logo', option: 'Logo' },
  startseite: { adopted: 'Startseite', option: 'Startseite' },
};

const BOARD_SCOPE = 'board:';

const sectionNameOf = (chat: Chat | null, id: string | null) => {
  const page = chat?.page;
  const section = page?.sections.find((candidate) => candidate.id === id);

  return page && section ? sectionLabelOf(page, section) : null;
};

const partNameInOf = (chat: Chat | null, id: string | null) =>
  partNameOf(chat?.parts.find((candidate) => candidate.id === id));

const canvasOf = (
  chat: Chat | null,
  {
    step,
    roundSection,
    roundPart,
    roundComponent,
  }: { step: GuideStep; roundSection: string | null; roundPart: string | null; roundComponent: string | null },
): { rounds: CanvasRound[]; current: CanvasOption | null; adoptedRound: number | null } => {
  const adopted = chat?.adopted ?? null;
  if (!chat) return { rounds: [], current: null, adoptedRound: null };

  if ((step === 'logo' || step === 'startseite') && adopted) {
    const site = adoptedSiteOf(chat, adopted);
    if (step === 'startseite' && chat.page) {
      const page = chat.page;
      const section = page.sections.find((candidate) => candidate.id === roundSection);
      const record = chat.parts.find((candidate) => candidate.id === roundPart);
      const startPage = {
        id: 'page',
        name: pageNameOf(page),
        recommended: false,
        ...site,
        logo: chat.logoSvgs['adopted'] ?? null,
        page: chat.page,
      };
      const component = page.components?.find((candidate) => candidate.id === roundComponent);
      if (component) {
        return {
          rounds: componentRoundsOf(chat.sectionRounds, { component, page }).map(({ alternatives, ...round }) => ({
            ...round,
            options: alternatives.map(({ alternative, page: shown }) => ({
              id: alternative.id,
              name: alternative.name,
              recommended: alternative.recommended,
              inWork: alternative.inWork,
              drawing: alternative.drawing,
              ...site,
              logo: chat.logoSvgs['adopted'] ?? null,
              page: shown,
            })),
          })),
          current: startPage,
          adoptedRound: null,
        };
      }
      if (record && !section) {
        return {
          rounds: partRoundsOf(chat.partRounds, { record, parts: chat.parts, page }).map(
            ({ alternatives, ...round }) => ({
              ...round,
              options: alternatives.map(({ alternative, page: shown, parts }) => ({
                id: alternative.id,
                name: alternative.name,
                recommended: alternative.recommended,
                inWork: alternative.inWork,
                drawing: alternative.drawing,
                ...site,
                logo: chat.logoSvgs['adopted'] ?? null,
                page: shown,
                parts,
              })),
            }),
          ),
          current: startPage,
          adoptedRound: null,
        };
      }

      return {
        rounds:
          section && page.split
            ? [
                ...sectionRoundsOf(chat.sectionRounds, { section, page }).map((round) => ({
                  ...round,
                  kind: 'section' as const,
                })),
                ...newSectionRoundsOf(chat.sectionRounds, { section, page }).map((round) => ({
                  ...round,
                  kind: 'new' as const,
                })),
              ]
                .sort((a, b) => a.number - b.number || (a.kind === 'section' ? -1 : 1))
                .map(({ alternatives, ...round }) => ({
                  ...round,
                  targetId: section.id,
                  options: alternatives.map(({ alternative, section: shown }) => ({
                    id: alternative.id,
                    name: alternative.name,
                    recommended: alternative.recommended,
                    inWork: alternative.inWork,
                    drawing: alternative.drawing,
                    ...site,
                    logo: chat.logoSvgs['adopted'] ?? null,
                    page: { ...page, component: alternative.component, crop: shown.id },
                  })),
                }))
            : layoutCanvasOf(
                { ...chat, layoutRounds: shownRoundsOf(chat.layoutRounds, chat.adoptedUpTo.startseite ?? null) },
                adopted,
              ).rounds,
        current: startPage,
        adoptedRound: null,
      };
    }

    if (step === 'startseite') return layoutCanvasOf(chat, adopted);

    return logoCanvasOf(chat, adopted);
  }

  if (step === 'icons' && adopted && chat.colors && chat.typography) {
    const palette = chat.colors.colors;
    const typography = chat.typography;
    const spacing = chat.spacing;
    const icons = chat.icons;
    const site = { direction: adopted, palette, typography, spacing };

    return {
      rounds: chat.iconRounds.map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Icons',
        plural: 'Iconsets',
        options: round.sets.map((choice) => ({
          ...choice,
          ...site,
          icons: { svgs: chat.iconSvgs[choice.svgKey] ?? {}, cardIcons: round.cardIcons },
        })),
      })),
      current: icons
        ? {
            ...icons,
            recommended: false,
            ...site,
            icons: { svgs: chat.iconSvgs[icons.svgKey] ?? {}, cardIcons: icons.cardIcons },
          }
        : { ...(spacing ?? typography), recommended: false, ...site, icons: null },
      adoptedRound: icons?.round ?? null,
    };
  }

  if (step === 'abstaende' && adopted && chat.colors && chat.typography) {
    const palette = chat.colors.colors;
    const typography = chat.typography;
    const spacing = chat.spacing;

    return {
      rounds: chat.spacingRounds.map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Abstände',
        plural: 'Abstandsskalen',
        options: round.scales.map((scale) => ({
          ...scale,
          direction: adopted,
          palette,
          typography,
          spacing: scale,
          icons: null,
        })),
      })),
      current: spacing
        ? { ...spacing, recommended: false, direction: adopted, palette, typography, spacing, icons: null }
        : { ...typography, recommended: false, direction: adopted, palette, typography, spacing: null, icons: null },
      adoptedRound: spacing?.round ?? null,
    };
  }

  if (step === 'schrift' && adopted && chat.colors) {
    const palette = chat.colors.colors;
    const typography = chat.typography;

    return {
      rounds: chat.typographyRounds.map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Schrift',
        plural: 'Schriftpaare',
        options: round.pairings.map((pairing) => ({
          ...pairing,
          direction: adopted,
          palette,
          typography: pairing,
          spacing: null,
          icons: null,
        })),
      })),
      current: typography
        ? { ...typography, recommended: false, direction: adopted, palette, typography, spacing: null, icons: null }
        : {
            ...chat.colors,
            recommended: false,
            direction: adopted,
            palette,
            typography: null,
            spacing: null,
            icons: null,
          },
      adoptedRound: typography?.round ?? null,
    };
  }

  if (step === 'farben' && adopted) {
    const colors = chat.colors;

    return {
      rounds: chat.colorRounds.map((round) => ({
        number: round.number,
        note: round.note,
        replies: round.replies,
        title: 'Farben',
        plural: 'Paletten',
        options: round.palettes.map((palette) => ({
          ...palette,
          direction: adopted,
          palette: palette.colors,
          typography: null,
          spacing: null,
          icons: null,
        })),
      })),
      current: colors
        ? {
            ...colors,
            recommended: false,
            direction: adopted,
            palette: colors.colors,
            typography: null,
            spacing: null,
            icons: null,
          }
        : {
            ...adopted,
            recommended: false,
            direction: adopted,
            palette: null,
            typography: null,
            spacing: null,
            icons: null,
          },
      adoptedRound: colors?.round ?? null,
    };
  }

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
      @if (guided()) {
        <nav class="flex flex-col gap-3 p-2" aria-label="Explorer">
          @for (group of explorerSources(); track group.id) {
            <div class="flex flex-col gap-1">
              @if (group.view; as view) {
                <button
                  [attr.data-board-group]="view"
                  (click)="pickNode(group.headValue)"
                  class="px-2 text-left text-xs text-et-surface-text-muted"
                  type="button"
                >
                  {{ group.name }}
                </button>
              } @else if (group.name) {
                <span class="px-2 text-xs text-et-surface-text-muted">{{ group.name }}</span>
              }
              <et-tree
                [dataSource]="group.source"
                [value]="group.value"
                [expandedValues]="group.expanded"
                [attr.aria-label]="group.name ?? 'Einrichtung'"
                (valueChange)="pickNode($event)"
              >
                <ng-template let-node etTreeNodeDef>
                  <span class="flex min-w-0 items-baseline gap-x-2">
                    <span
                      [class.shrink-0]="!!resultOfValue(node.value) && !isElementRow(node.value)"
                      [title]="node.label"
                      class="min-w-0 truncate"
                      >{{ node.label }}</span
                    >
                    @if (onlyOfValue().get(node.value); as device) {
                      <et-device-mark [device]="device" />
                    }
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
            </div>
          }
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
          }
        </div>
        <div class="relative flex min-h-0 flex-1">
          @if (!onCanvasBoard() && board(); as shown) {
            <et-part-board
              [entries]="boardEntries()"
              [view]="shown.view"
              [selected]="shown.id"
              [themeStyle]="boardStyle()"
              [headingFont]="boardHeading().fontFamily"
              [headingWeight]="boardHeading().fontWeight"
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
            [step]="boardScope() ?? step()"
            [fitKey]="fitKey()"
            [focusRow]="focusRow()"
            [newRound]="newRound()"
            [reveal]="reveal()"
            [viewTarget]="onCanvasBoard() ? null : viewTarget()"
            [savedView]="savedView()"
            [selection]="selection()"
            [pins]="onCanvasBoard() ? [] : openComments()"
            [parts]="current.parts"
            [designImageUrls]="current.designImageUrls"
            [dataSets]="current.dataSets"
            [sdkBase]="current.base === 'sdk'"
            [busy]="current.busy"
            [changeMode]="changeMode() && !onCanvasBoard()"
            [sectionTools]="onCanvasBoard() ? null : sectionTools()"
            (viewChange)="rememberZoom($event)"
            (choose)="choose($event)"
            (pickSection)="pickSection($event)"
            (sectionMove)="moveSection(current, $event)"
            (sectionDrop)="dropSection(current)"
            (sectionReplace)="replaceSection(current)"
            (commentAdd)="addComment(current, $event)"
            (commentEdit)="bridge.updateComment(current, $event)"
            (commentDelete)="bridge.deleteComment(current, $event)"
            (adopt)="adopt(current)"
            (heights)="measured($event)"
            (partSizes)="partsMeasured($event)"
            (filesChange)="askPartsAgain()"
            (stateButtonsChange)="forcePartStates()"
            (renderedSections)="rendered($event)"
          >
            @if (onCanvasBoard()) {
              <et-part-board
                [entries]="boardEntries()"
                [selected]="board()?.id ?? null"
                [liveSizes]="liveSizes()"
                [themeStyle]="boardStyle()"
                [headingFont]="boardHeading().fontFamily"
                [headingWeight]="boardHeading().fontWeight"
                (places)="boardPlaces.set($event)"
                (jump)="jumpToUse($event)"
              />
            }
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
        />
      </aside>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    FORM_FIELD_IMPORTS,
    INPUT_IMPORTS,
    RADIO_GROUP_IMPORTS,
    PartBoardComponent,
    SELECT_IMPORTS,
    TREE_IMPORTS,
    AutoSurfaceDirective,
    ChatPanelComponent,
    CanvasComponent,
    DeviceMarkComponent,
  ],
  host: { class: 'flex h-full', '(document:keydown)': 'handleKey($event)' },
})
export class StudioShellComponent {
  protected bridge = injectStudioBridge();
  private canvas = viewChild(CanvasComponent);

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
  protected selection = signal<CanvasSelection | null>(null);
  protected expanded = signal<ReadonlySet<number>>(new Set());
  private measuredHeights = signal(NO_HEIGHTS, { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  private renderedSections = signal<Record<string, FreeSectionMeta[]>>(
    {},
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  protected entries = computed(() => {
    return productEntriesOf(this.project()?.products ?? [], Object.values(this.bridge.chats()));
  });

  protected chat = computed<Chat | null>(() => {
    const key = this.selected();

    const chat = key ? (this.bridge.chats()[key] ?? null) : null;

    return chat ? withRenderedSectionsOf(chat, this.renderedSections()) : null;
  });
  protected boardEntries = computed(() => {
    const chat = this.chat();

    return chat
      ? boardOf({
          parts: chat.parts,
          partRounds: chat.partRounds,
          page: chat.page,
          base: chat.base,
          pageId: chat.pageId,
          pages: chat.pages,
        })
      : [];
  });
  protected boardViewName = computed(() => {
    const shown = this.board();

    return shown ? boardViewNameOf(shown.view) : '';
  });
  protected boardItemName = computed(() => {
    const shown = this.board();
    const chat = this.chat();
    if (!shown?.id || !chat) return null;
    const group = boardGroupsOf({
      entries: this.boardEntries(),
      images: chat.images,
      dataSets: chat.dataSets,
      principles: chat.principles,
    }).find((candidate) => candidate.id === shown.view);

    return group?.items.find((item) => item.id === shown.id)?.name ?? null;
  });
  protected boardStyle = computed(() => {
    const chat = this.chat();

    return chat ? siteStyleOfChat(chat) : {};
  });
  protected boardHeading = computed(() => {
    const chat = this.chat();

    return chat ? headingStyleOfChat(chat) : { fontFamily: null, fontWeight: null };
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
    kind: 'section' | 'part';
    after?: boolean;
    targetId: string;
    number: number;
    section: string;
  } | null = null;
  private sectionPick = signal<{ key: string; section: string } | null>(null);
  protected changeMode = computed(() => this.step() === 'startseite' && !!this.chat()?.page);
  public markedSection = computed(() => {
    const chat = this.chat();
    const picked = this.sectionPick();

    return markedSectionOf({
      page: chat?.page,
      picked: picked && picked.key === chat?.key ? picked.section : null,
    });
  });
  private componentPick = signal<{
    key: string;
    pageId: string;
    id: string;
    renamesBefore: number;
  } | null>(null);
  public aloneComponent = computed(() => {
    const chat = this.chat();
    const picked = this.componentPick();
    if (!chat || !picked || picked.key !== chat.key || this.markedSection()) return null;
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
  private replacing = signal<{ key: string; section: string } | null>(null);
  private partPick = signal<{ key: string; part: string } | null>(null);
  public markedPart = computed(() => {
    const chat = this.chat();
    const picked = this.partPick();

    return this.changeMode() && !this.markedSection() && !this.aloneComponent()
      ? markedPartOf(chat?.partRounds ?? [], {
          parts: chat?.parts ?? [],
          picked: picked && picked.key === chat?.key ? picked.part : null,
        })
      : null;
  });
  private markedPageSection = computed(
    () => this.chat()?.page?.sections.find((section) => section.id === this.markedSection()) ?? null,
  );
  private replacingSection = computed(() => {
    const chat = this.chat();
    const replacing = this.replacing();
    const section = this.markedPageSection();

    return replacing && replacing.key === chat?.key && replacing.section === section?.id ? section : null;
  });
  protected sectionTools = computed(() => {
    const chat = this.chat();
    const page = chat?.page;
    const marked = this.markedSection();

    return this.changeMode() && page && marked ? sectionToolsOf(page, marked) : null;
  });
  protected explorerSources = computed(
    () => {
      const node = this.selectedNode();
      const pageId = this.chat()?.pageId ?? null;
      const shown = this.board();
      const chat = this.chat();
      const boardSources = chat
        ? boardGroupsOf({
            entries: this.boardEntries(),
            images: chat.images,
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
              view: group.id,
              headValue: boardValueOf({ view: group.id, id: null }),
              source: { loadChildren: (parent: TreeNode<string> | null) => (parent ? [] : nodes) },
              value,
              expanded: [] as string[],
              key: JSON.stringify([nodes, value]),
            };
          })
        : [];

      const guideSources = this.explorer().map((group) => {
        const nodes: TreeNode<string>[] = group.nodes.map((item) => ({
          value: nodeValueOf(item),
          label: item.name,
          isLeaf: !item.sections.length && !item.elements.length,
          disabled: item.state === 'open',
        }));
        const sectionRowsOf = (item: ExplorerNode, sections: ExplorerNode['sections']) =>
          sections.map((section): TreeNode<string> => ({
            value: sectionNodeValueOf(item.pageId, section.id),
            label: section.name,
            isLeaf: !section.children?.length,
            disabled: section.state === 'open',
          }));
        const componentRowsOf = (item: ExplorerNode, components: ExplorerSection[] = []) =>
          components.map((component): TreeNode<string> => ({
            value: componentNodeValueOf(item.pageId, component.id),
            label: component.name,
            isLeaf: true,
          }));
        const children: Record<string, TreeNode<string>[]> = Object.fromEntries(
          group.nodes.flatMap((item) =>
            item.elements.length
              ? [
                  [
                    nodeValueOf(item),
                    [
                      { value: elementsNodeValueOf(item.pageId), label: 'Bausteine', isLeaf: false },
                      ...sectionRowsOf(item, item.sections),
                    ],
                  ],
                  [
                    elementsNodeValueOf(item.pageId),
                    [...sectionRowsOf(item, item.elements), ...componentRowsOf(item, item.components)],
                  ],
                  ...item.elements
                    .filter((element) => element.children?.length)
                    .map((element): [string, TreeNode<string>[]] => [
                      sectionNodeValueOf(item.pageId, element.id),
                      componentRowsOf(item, element.children),
                    ]),
                ]
              : [[nodeValueOf(item), sectionRowsOf(item, item.sections)]],
          ),
        );
        const marked =
          node === 'startseite'
            ? (this.markedSection() ?? (this.markedPart() ? `${PART_NODE_PREFIX}${this.markedPart()}` : null))
            : null;
        const alone = this.aloneComponent();
        const value = shown
          ? null
          : group.nodes.some((item) => item.step === node)
            ? alone
              ? componentNodeValueOf(pageId, alone.id)
              : marked
                ? sectionNodeValueOf(pageId, marked)
                : node === 'startseite'
                  ? pageNodeValueOf(pageId)
                  : node
            : null;

        return {
          id: group.id,
          name: group.name,
          view: null,
          headValue: '',
          source: {
            loadChildren: (parent: TreeNode<string> | null) => (parent ? (children[parent.value] ?? []) : nodes),
          },
          value,
          expanded: group.nodes.flatMap((item) =>
            item.elements.length
              ? [
                  nodeValueOf(item),
                  elementsNodeValueOf(item.pageId),
                  ...item.elements
                    .filter((element) => element.children?.length)
                    .map((element) => sectionNodeValueOf(item.pageId, element.id)),
                ]
              : item.sections.length
                ? [nodeValueOf(item)]
                : [],
          ),
          key: JSON.stringify([nodes, children, value]),
        };
      });

      return [...guideSources, ...boardSources];
    },
    { equal: (a, b) => a.map((group) => group.key).join() === b.map((group) => group.key).join() },
  );
  private canvasState = computed(() =>
    canvasOf(this.chat(), {
      step: this.step(),
      roundSection: this.markedSection(),
      roundPart: this.markedPart(),
      roundComponent: this.aloneComponent()?.id ?? null,
    }),
  );
  private adoptedUpTo = computed(() => {
    const { adoptedRound } = this.canvasState();
    if (adoptedRound === null) return null;

    return this.chat()?.adoptedUpTo[this.step()] ?? adoptedRound;
  });
  private shownRounds = computed(() => shownRoundsOf(this.canvasState().rounds, this.adoptedUpTo()));
  protected viewTarget = computed<ViewTarget | null>(() => {
    const productId = this.chat()?.productId;

    return productId ? { productId, step: this.step(), pageId: this.chat()?.pageId ?? null } : null;
  });
  private heights = computed(() =>
    heightsOfPage(this.measuredHeights(), canvasScopeOf(this.viewTarget(), this.step())),
  );
  private boardCells = computed((): BoardCell[] => {
    const chat = this.chat();
    const adopted = chat?.adopted;
    if (!chat || !adopted || this.board()?.view !== 'teile') return [];
    const shownId = chat.pageId ?? START_PAGE_ID;
    const pages = [
      ...(chat.page ? [{ id: shownId, page: chat.page }] : []),
      ...chat.pages.flatMap(({ id, page }) => (page && id !== shownId ? [{ id, page }] : [])),
    ].filter(({ page }) => page.split);
    const site = { ...adoptedSiteOf(chat, adopted), logo: chat.logoSvgs['adopted'] ?? null };

    return this.boardEntries().flatMap((entry) => {
      const used = new Set(entry.pages.flatMap(({ sections }) => sections.map(({ pageId }) => pageId)));
      const usedOn = pages.filter(({ id }) => used.has(id));
      const newest = chat.partRounds.filter((round) => round.partId === entry.id).at(-1);

      return entry.appearances.flatMap(({ id, label, appearance, proposed }) => {
        const alternative = proposed ? newest?.alternatives.find((candidate) => candidate.id === id) : null;
        const parts = chat.parts.map((part) => (part.id === entry.id ? { ...part, appearance } : part));

        return statesOf(entry.kind).map((state) => ({
          key: `${entry.id}:${id}:${state}`,
          partId: entry.id,
          ...(state === 'default' ? {} : { state }),
          round: proposed ? (newest?.number ?? null) : null,
          options: usedOn.map(({ page }) => ({
            id,
            name: label,
            recommended: false,
            inWork: alternative?.inWork,
            drawing: alternative?.drawing,
            ...site,
            page,
            parts,
          })),
        }));
      });
    });
  });
  protected onCanvasBoard = computed(() => this.boardCells().some(({ options }) => options.length > 0));
  protected boardScope = computed(() => (this.onCanvasBoard() ? `${BOARD_SCOPE}${this.chat()?.key}` : null));
  private partSizes = linkedSignal<string | null, Record<string, PartSize | null>>({
    source: this.boardScope,
    computation: () => ({}),
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  protected boardPlaces = signal(NO_PLACES, { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  private boardFrames = computed(() =>
    boardFramesOf(this.boardCells(), { places: this.boardPlaces(), partSizes: this.partSizes() }),
  );
  protected liveSizes = computed(
    () =>
      Object.fromEntries(
        Object.entries(this.boardFrames()).map(([key, { w, h }]) => [key, { width: w, height: h }]),
      ) as Record<string, PartSize>,
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private pageLayoutAt = computed(() => {
    const current = this.canvasState().current;
    const page = current?.page;
    const alone = this.aloneComponent();
    if (current && page?.split && alone) {
      const devicePages = Object.fromEntries(
        (['desktop', 'phone'] as const).flatMap((device) => {
          const shown = alone.alone[device];
          if (shown === null) return [];

          return [[device, { ...page, alone: shown }]];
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
  protected layoutAt = computed(() => {
    if (!this.onCanvasBoard()) return this.pageLayoutAt();
    const frames = this.boardFrames();
    const places = this.boardPlaces();

    return (zoom: number) => boardLayoutOf(frames, { places, zoom });
  });
  protected fitKey = computed(
    () =>
      (this.onCanvasBoard() ? `${this.boardScope()}:${this.board()?.id ?? ''}` : null) ??
      `${this.selected()}:${this.step()}:${this.chat()?.pageId ?? ''}:${this.changeMode() ? '' : this.shownRounds().length}:${this.canvasState().current?.id ?? ''}:${this.canvasState().adoptedRound ?? ''}:${this.changeMode() ? '' : (this.markedSection() ?? '')}:${this.aloneComponent()?.pickedId ?? ''}`,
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
      count: chat.sectionRounds.length + chat.partRounds.length,
      row: newest ? roundRowIdOf(newest) : null,
    };
  });
  protected replies = computed<ChatReplies | null>(() => {
    const key = this.chat()?.key;
    const page = this.canvasState().current?.page;
    const marked = this.markedPageSection();
    // The open question already offers these pages.
    const asked = this.chat()?.items.some((item) => item.kind === 'questions' && item.next && !item.answered);
    const missing = asked ? [] : (this.chat()?.missingPages ?? []);
    const turn = this.chat()?.items.length ?? 0;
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
    const part = this.markedPart();
    if (key && page && part && this.changeMode()) {
      return withPageChipsOf(
        changePartRepliesOf({
          key,
          page,
          partId: part,
          parts: this.chat()?.parts ?? [],
          rounds: this.chat()?.partRounds ?? [],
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
  protected chatContext = computed(() => this.contextOf(true));
  private plainContext = computed(() => this.contextOf(false));
  public chatContextSection = computed(() => {
    const step = this.step();
    if (step !== 'startseite' || this.markedPart()) return null;

    return this.replacingSection()?.id ?? this.markedSection();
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
      ...chat.partRounds.map((round) => ({ kind: 'part' as const, targetId: round.partId, number: round.number })),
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
  protected draftsOffCanvas = computed(() =>
    pinsOffCanvasOf(this.pageLayoutAt()(1), { pins: this.drafts(), parts: this.chat()?.parts ?? [] }),
  );
  private restoredProject: string | null = null;

  private seenRounds: {
    key: string;
    rounds: { kind: 'section' | 'part' | 'new' | 'component'; targetId: string; number: number }[];
  } | null = null;
  protected onlyOfValue = computed(
    () =>
      new Map<unknown, 'phone' | 'desktop'>(
        this.explorer()
          .flatMap((group) => group.nodes)
          .flatMap((node) => [
            ...[...node.sections, ...node.elements].map(
              (row) => [sectionNodeValueOf(node.pageId, row.id), row] as const,
            ),
            ...[...(node.components ?? []), ...node.elements.flatMap((element) => element.children ?? [])].map(
              (row) => [componentNodeValueOf(node.pageId, row.id), row] as const,
            ),
          ])
          .flatMap(([value, row]) => (row.only ? [[value, row.only] as const] : [])),
      ),
  );

  constructor() {
    effect(() => {
      const project = this.project();
      if ((project?.path ?? null) === this.restoredProject) return;

      this.restoredProject = project?.path ?? null;
      untracked(() => {
        this.selected.set(null);
        this.selection.set(null);
        this.nodePick.set(null);
        this.sectionPick.set(null);
        this.partPick.set(null);
        this.expanded.set(new Set());
        this.measuredHeights.set(NO_HEIGHTS);
        if (!project) return;
        const product =
          project.products.find((candidate) => candidate.id === project.view.productId) ?? project.products[0];
        if (product) this.select(product.id);
      });
    });

    effect(() => {
      const chat = this.chat();
      const rounds = [
        ...(chat?.sectionRounds ?? []).map((round) => ({
          kind: roundKindOf(round),
          targetId: round.section,
          number: round.number,
        })),
        ...(chat?.partRounds ?? []).map((round) => ({
          kind: 'part' as const,
          targetId: round.partId,
          number: round.number,
        })),
      ];
      untracked(() => {
        const previous = chat && this.seenRounds?.key === chat.key ? this.seenRounds.rounds : null;
        this.seenRounds = chat ? { key: chat.key, rounds } : null;
        const answered = chat && previous && this.changeMode() ? answeredTargetOf(previous, rounds) : null;
        if (!chat || !answered) return;

        this.selection.set(null);
        this.componentPick.set(null);
        if (answered.kind === 'component') {
          this.sectionPick.set(null);
          this.partPick.set(null);
          this.componentPick.set({
            key: chat.key,
            pageId: chat.pageId ?? START_PAGE_ID,
            id: answered.targetId,
            renamesBefore: chat.renames.length,
          });
        } else if (answered.kind === 'part') {
          this.sectionPick.set(null);
          this.partPick.set({ key: chat.key, part: answered.targetId });
        } else {
          this.partPick.set(null);
          this.sectionPick.set({ key: chat.key, section: answered.targetId });
        }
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
      const open =
        pending.kind === 'part'
          ? (chat.partRounds ?? []).some(
              (round) => round.partId === pending.targetId && round.number === pending.number,
            )
          : (chat.sectionRounds ?? []).some(
              (round) =>
                round.number === pending.number &&
                isRoundsOf(round, { section: pending.targetId, after: pending.after }),
            );
      if (open) return;

      this.adoptReveal = null;
      untracked(() => this.requestReveal({ section: pending.section, onlyIfHidden: true }));
    });

    effect(() => {
      const selection = this.selection();
      if (selection && !selectionHeldBy(this.layoutAt()(1), { selection, step: this.step() }))
        untracked(() => this.selection.set(null));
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
    this.selection.set(null);
    this.pendingReveal.set(null);
  }

  protected select(key: unknown) {
    if (typeof key !== 'string') return;
    this.board.set(null);
    this.newProduct.update(newProductFormAfterSwitch);

    const product = this.project()?.products.find((candidate) => candidate.id === key);
    if (product) this.bridge.openProduct(product);
    this.selected.set(key);
    this.selection.set(null);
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

  protected pickNode(value: unknown) {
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
    this.componentPick.set(null);
    if (component) {
      if (chat.pages.length && component.pageId !== (chat.pageId ?? START_PAGE_ID)) {
        this.bridge.showPage(chat, component.pageId);
      }
      this.sectionPick.set(null);
      this.partPick.set(null);
      this.componentPick.set({ key, ...component, renamesBefore: chat.renames.length });
      this.nodePick.set({ key, current: this.reached(), step: 'startseite' });
      this.selection.set(null);

      return;
    }
    const target = nodeTargetOf(value);
    if (target.pageId && chat.pages.length && target.pageId !== (chat.pageId ?? START_PAGE_ID)) {
      this.bridge.showPage(chat, target.pageId);
    }
    if (target.part) {
      this.sectionPick.set(null);
      this.partPick.set({ key, part: target.part });
      this.nodePick.set({ key, current: this.reached(), step: 'startseite' });
      this.selection.set(null);

      return;
    }
    if (target.section) {
      this.partPick.set(null);
      this.sectionPick.set({ key, section: target.section });
      this.nodePick.set({ key, current: this.reached(), step: 'startseite' });
      this.selection.set(null);
      this.requestReveal({ section: target.section, onlyIfHidden: true }, target.pageId);

      return;
    }
    this.sectionPick.set(null);
    this.partPick.set(null);
    const node = this.explorer()
      .flatMap((group) => group.nodes)
      .find((candidate) => nodeValueOf(candidate) === value);
    if (!node || node.state === 'open') return;

    this.nodePick.set({ key, current: this.reached(), step: node.step });
    this.selection.set(null);
  }

  protected isElementRow(value: unknown) {
    return !!this.elementRowOf(value);
  }

  protected resultOfValue(value: unknown) {
    return (
      this.explorer()
        .flatMap((group) => group.nodes)
        .find((node) => nodeValueOf(node) === value)?.result ?? this.elementRowOf(value)?.note
    );
  }

  protected adopt(chat: Chat) {
    const selection = this.selection();
    const variant = selection?.variant;
    if (!variant || selection.step !== this.step()) return;

    const onBoard = this.onCanvasBoard();
    const step = onBoard ? 'startseite' : this.step();
    const words = STEP_WORDS[step];
    if (!words) return;

    const target =
      step === 'startseite' ? adoptTargetOf(variant, { part: this.markedPart(), section: this.markedSection() }) : null;
    const part = target?.part ?? null;
    if (part) {
      this.bridge.adopt(chat, {
        step,
        round: variant.round,
        id: variant.id,
        partId: part,
        text: `${partNameInOf(chat, part)} „${variant.label}“ übernommen.`,
      });
      const usedIn = chat.parts?.find((record) => record.id === part)?.usedBy[0]?.sectionId;
      if (usedIn && !onBoard) {
        this.adoptReveal = { key: chat.key, kind: 'part', targetId: part, number: variant.round, section: usedIn };
      }
      this.selection.set(null);

      return;
    }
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
      this.selection.set(null);

      return;
    }
    if (section) {
      const after = target?.after === true;
      const inserted = chat.sectionRounds
        .find((round) => round.number === variant.round && isRoundsOf(round, { section, after }))
        ?.alternatives.find((alternative) => alternative.id === variant.id)?.section.name;
      this.bridge.adopt(chat, {
        step,
        round: variant.round,
        id: variant.id,
        section,
        ...(after ? { after } : {}),
        text: pageEventOf(
          chat.page,
          after
            ? `„${inserted ?? variant.label}“ nach ${sectionNameOf(chat, section)} eingefügt.`
            : `${sectionNameOf(chat, section)} „${variant.label}“ übernommen.`,
        ),
      });
      this.adoptReveal = { key: chat.key, kind: 'section', after, targetId: section, number: variant.round, section };
      this.selection.set(null);

      return;
    }
    const again = this.resultOf(step) ? ' erneut' : '';
    this.bridge.adopt(chat, {
      step,
      round: variant.round,
      id: variant.id,
      text: `${step === 'startseite' ? this.shownPageName() : words.adopted} „${variant.label}“${again} übernommen.`,
    });
    this.selection.set(null);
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
    const text = noteMessageOf(chip, note);
    if (text) {
      if (!replaceSendOf({ replacing: !!this.replacingSection(), text, typed: false }).keeps) this.replacing.set(null);
      this.bridge.send(chat, {
        text,
        step: this.step(),
        context: chip.context,
        contextSection: chip.contextSection,
        contextComponent: chip.contextComponent,
        comments: this.drafts(),
      });
    }
  }

  protected choose(selection: CanvasSelection | null) {
    this.pendingReveal.set(null);
    this.selection.set(selection && { ...selection, step: this.step() });
    if (!selection && this.changeMode() && !this.onCanvasBoard()) this.sectionPick.set(null);
  }

  protected pickSection(section: string) {
    const key = this.chat()?.key;
    if (!key) return;

    this.componentPick.set(null);
    this.partPick.set(null);
    this.replacing.set(null);
    this.sectionPick.set({ key, section });
    this.selection.set(null);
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

    this.sectionPick.set(null);
    this.bridge.dropSection(chat, {
      section: section.id,
      text: pageEventOf(chat.page, sectionEventOf({ page: chat.page, section, action: 'drop' })),
    });
  }

  protected replaceSection(chat: Chat) {
    const section = this.markedPageSection();
    if (section && chat.page) this.replacing.set({ key: chat.key, section: section.id });
  }

  protected partsMeasured({ scope, sizes }: { scope: string; sizes: Record<string, PartSize | null> }) {
    if (scope === this.boardScope()) this.partSizes.update((current) => ({ ...current, ...sizes }));
  }

  protected forcePartStates() {
    if (this.onCanvasBoard()) this.bridge.forceBoardStates();
  }

  protected askPartsAgain() {
    this.partSizes.update(askedAgainOf);
  }

  protected measured(heights: PageHeights) {
    if (heights.scope.startsWith(BOARD_SCOPE)) return;
    this.measuredHeights.update((current) => pageHeightsWith(current, heights));
  }

  protected rendered(sections: Record<string, FreeSectionMeta[]>) {
    this.renderedSections.update((current) => ({ ...current, ...sections }));
  }

  protected addComment(
    chat: Chat,
    { frame, x, y, section, partId, componentId, sectionId, sectionY, newSection, width, text, reason }: CommentEvent,
  ) {
    const alone = componentId ? this.aloneComponent() : null;
    if (partId && reason) this.bridge.setPartReason(chat, { partId, reason });
    this.bridge.addComment(chat, {
      step: this.step(),
      round: frame.round,
      adoptedRound: frame.round === null ? frame.adoptedRound : null,
      device: frame.device,
      option: frame.optionId,
      optionName: frame.selectLabel,
      section:
        pinLabelOf({
          frame: '',
          section: alone?.name ?? section,
          part: partId ? partNameInOf(chat, partId) : null,
        }) || null,
      ...(partId ? { partId } : {}),
      ...(chat.pageId && chat.pageId !== START_PAGE_ID ? { pageId: chat.pageId } : {}),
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
      if (this.canvas()?.endOperate()) return;

      this.selection.set(null);
      this.pendingReveal.set(null);
      this.replacing.set(null);
      if (this.changeMode()) this.sectionPick.set(null);
    } else if (event.code === 'Digit1' && event.shiftKey) this.canvas()?.fit();
    else if (event.key === '+' || event.key === '=') this.canvas()?.zoomBy(1.25);
    else if (event.key === '-') this.canvas()?.zoomBy(1 / 1.25);
    else if (event.key === 'v' || event.key === 'V') this.tool.set('move');
    else if (event.key === 'c' || event.key === 'C') this.tool.set('comment');
  }

  private elementRowOf(value: unknown) {
    for (const node of this.explorer().flatMap((group) => group.nodes)) {
      const row =
        node.elements.find((element) => sectionNodeValueOf(node.pageId, element.id) === value) ??
        [...(node.components ?? []), ...node.elements.flatMap((element) => element.children ?? [])].find(
          (component) => componentNodeValueOf(node.pageId, component.id) === value,
        );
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
    if (replacing && chat.page && flow.wish) {
      this.replacing.set(null);
      this.bridge.send(chat, {
        ...replaceWishOf({ page: chat.page, section: replacing, wish: flow.wish }),
        step: this.step(),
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
      contextComponent: this.step() === 'startseite' ? (this.aloneComponent()?.id ?? null) : null,
      comments: this.drafts(),
    });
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
    const part = step === 'startseite' ? this.markedPart() : null;
    const replacing = replaceAware ? this.replacingSection() : null;
    const page = this.chat()?.page;
    if (replacing && page && !part) return replaceContextOf(page, replacing);
    const partName = partNameInOf(this.chat(), part);
    if (variant && part) return `${partName} „${variant.label}“ aus Runde ${variant.round}`;
    if (part) return `${words.adopted} › ${partName}`;
    const section = step === 'startseite' ? sectionNameOf(this.chat(), this.markedSection()) : null;
    if (variant && section) return `${section} „${variant.label}“ aus Runde ${variant.round}`;
    if (variant) return `${words.option} „${variant.label}“ aus Runde ${variant.round}`;
    if (section) return `${words.adopted} › ${section}`;
    const alone = step === 'startseite' ? this.aloneComponent() : null;
    if (alone) return `${words.adopted} › ${alone.name}`;
    const result = this.resultOf(step);
    if (step === 'startseite') return result ? `${words.adopted} (${result})` : null;

    return result ? `${words.adopted} „${result}“ (übernommen)` : null;
  }

  private requestReveal(request: RevealRequest, pageId?: string | null) {
    const chat = this.chat();
    if (!chat) return;

    this.pendingReveal.set({ ...request, key: chat.key, pageId: pageId ?? chat.pageId ?? START_PAGE_ID });
  }
}
