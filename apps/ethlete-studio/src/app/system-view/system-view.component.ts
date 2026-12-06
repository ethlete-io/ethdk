import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  Signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { BUTTON_IMPORTS, TreeNode } from '@ethlete/components';
import { PartTree, PartTreeComponent, PartTreePart } from '../design-parts/part-tree/part-tree.component';
import { ProvideColorDirective, injectSemanticColorTheme } from '@ethlete/core';
import {
  EMPTY,
  catchError,
  debounceTime,
  finalize,
  from,
  filter,
  first,
  map,
  of,
  pairwise,
  race,
  retry,
  scan,
  switchMap,
  tap,
  throwError,
  timer,
} from 'rxjs';
import {
  ListedCall,
  ListedComment,
  ListedProduct,
  Themes,
  listedCalls$,
  designStatusChanges$,
  listedSystem$,
  setProductBase$,
  sketchPartOf,
  transferCall$,
} from '../../host/design';
import { placeableFramesOf } from '../components/design-canvas/canvas-frame';
import { injectFailedShots } from '../components/design-canvas/partials/shot-state';
import { DesignCanvasComponent } from '../components/design-canvas/design-canvas.component';
import {
  ThemePick,
  camerasWith,
  rememberTheme,
  rememberView,
  rememberedView,
  themeKey,
  themeName,
} from '../studio-view/remembered';
import { Camera } from '../components/design-canvas/canvas-math';
import {
  OpenContext,
  TreeEntry,
  TreeFrame,
  TreeGroup,
  TreeSection,
  callFramesOf,
  callKeyOf,
  framesOf,
  holdersOf,
  isPartHost,
  isGroupOpen,
  isSectionOpen,
  multiPartTargetsOf,
  sketchHeadTitleOf,
  sketchScopedTo,
  sketchRoundsOf,
  partKeyOf,
  sketchKeyOf,
  pickedPartKeyOf,
  sketchLabelOf,
  treeOf,
} from './system-tree';
import { commentDraftOf, otherSizeFrameOf, pinsOf, placedCommentsOf } from './comment-pins';
import { FramePoint } from '../components/design-canvas/canvas-pin';
import { InboxComponent, InboxLoad } from '../design-parts/inbox/inbox.component';
import { StartComponent } from '../design-parts/start/start.component';
import { foldedStatesOf, lookStatesOf } from '../design-parts/system-page/folded-states';
import { ShellSection } from '../design-parts/shell-main/shell-main.component';
import { ProductSdk } from '../design-parts/shell-system-picker/shell-system-picker.component';
import { inboxCommentOf, inboxPartOf, inboxThreadOf, writerOf } from './inbox-comments';
import { injectCommentStore, provideCommentStore } from './comment-store';
import { SketchesComponent } from '../design-parts/sketches/sketches.component';
import { SketchViewComponent } from './sketch-view.component';
import { SketchPickRequest, sketchPickOutcome$ } from './sketch-pick';
import { FlowRead, flowRead$, keepLastFlows } from './flow-read';
import { keptRead$ } from './kept-read';
import { SketchRead, sketchRead$ } from './sketch-read';
import { FlowViewComponent } from './flow-view.component';
import { InventoryViewComponent } from './inventory-view.component';
import { RememberedTreeScrollDirective } from './remembered-tree-scroll.directive';
import { injectAgentMcpDialog } from '../agent-mcp/agent-mcp-dialog';
import { COMMAND_PALETTE_LABELS, SHELL_LABELS, DESIGN_SERVER_LABELS } from '../i18n/shell-labels';
import { SYSTEM_LABELS, TREE_ROW_LABELS } from '../i18n/system-labels';
import { MotionStripComponent } from './motion-strip.component';
import { START_LABELS, StartBase, StartColors } from '../i18n/start-labels';
import { PageShell, PageShellAction } from './page-shell';
import { createExceptionStore } from './exception-store';
import { SystemPageComponent } from '../design-parts/system-page/system-page.component';
import { buildReadyStatusOf, openPointGroupsOf } from './open-points';
import { gatedByPartErrors, partErrorsOf } from './part-errors';
import { BuildReadyStatus } from '../design-parts/system-page/build-ready-footer.component';
import { OpenPointGroup, OpenPointTarget } from '../design-parts/system-page/system-page-sample';
import { partOpenPoints$ } from '../../host/design-open-points';
import { openExceptionsOf } from '../../host/design-exceptions';
import { CommentDraftComponent } from '../design-parts/system-page/comment-draft.component';
import { DesignServerAction } from '../design-parts/studio-menu/studio-menu.component';
import { flowKeyOf, withFlowGroup } from './flow-frames';
import { PaletteEntry } from '../components/command-palette/command-palette.component';
import {
  injectCommandPaletteStore,
  provideCommandPaletteStore,
} from '../components/command-palette/command-palette-store';
import { ListedFlow, flowChanges$ } from '../../host/design-flows';
import { NO_FRAME_REVISIONS, revisionOf, sketchRevisionOf } from '../studio-view/frame-revisions';
import { NO_LIST_REVISIONS } from '../studio-view/list-revisions';
import { isStudioSnowSeason } from '@studio-design/foundations/logo/snow';

type Reading = { products: ListedProduct[]; complete: boolean; error: string | null; checkout: string };

const LISTING_RETRY_MS = 1000;

const LISTING_TIMEOUT_MS = 30_000;

const SDK_BASE = '@ethlete/components';

const sdkOf = (base: string | null): ProductSdk | null => (base === SDK_BASE ? 'sdk' : base === null ? 'own' : null);

/** A product switch keeps the old read until the new product answers; that read must not show. */
const itemsOf = <T>(read: { product: string; items: T[] } | null, product: string | undefined) =>
  read && read.product === product ? read.items : null;

const NO_OPEN_POINTS: { groups: OpenPointGroup[]; buildReady: BuildReadyStatus | null } = {
  groups: [],
  buildReady: null,
};

const PART_ZOOM_CHIP_CLASS = 'absolute right-space-3 bottom-space-3';

const PALETTE_INVENTORY_KEY = 'inventory';

const PALETTE_AGENT_MCP_KEY = 'agent-mcp';

const PALETTE_SERVER_ACTIONS: readonly DesignServerAction[] = ['restart', 'stop'];

const subSketchStatusOf = (badges: readonly string[]) => {
  if (badges.includes('approved')) return 'approved' as const;

  return badges.includes('ready') ? ('awaiting-approval' as const) : ('in-progress' as const);
};

const failsToLoad = (problems: { rule: string }[]) => problems.some((problem) => problem.rule === 'LOAD');

@Component({
  selector: 'ethlete-system-view',
  template: `
    <ng-template #shellCanvas let-threadCard>
      <main class="relative grid size-full min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_auto]">
        @if (part()) {
          <ethlete-design-canvas
            #partCanvas
            [pinCard]="threadCard"
            [frames]="frames()"
            [pins]="partPins()"
            [cameraKey]="cameraKey()"
            [restoredCamera]="restoredCamera()"
            [zoomChipClass]="PART_ZOOM_CHIP_CLASS"
            [pointing]="commentStore.active()"
            [draft]="commentStore.draft()"
            (pinPick)="pickPin($event)"
            (pointPick)="startComment($event)"
            (cameraChange)="rememberCamera($event)"
            class="min-h-0"
          >
            @if (commentStore.draft()) {
              <ethlete-comment-draft
                [(text)]="commentStore.draftText"
                [phase]="commentStore.sendPhase()"
                [reason]="commentStore.sendReason()"
                (send)="commentStore.send($event)"
                (discard)="commentStore.cancel()"
                canvasDraft
              />
            }
          </ethlete-design-canvas>
          @if (partMotions(); as motions) {
            @if (port(); as port) {
              <ethlete-motion-strip
                [port]="port"
                [product]="product()?.name ?? ''"
                [part]="part()?.key ?? ''"
                [motions]="motions"
                [presets]="presetNames()"
                [surface]="surface()"
                [color]="color()"
                [revision]="productsRevision()"
                [canvas]="partCanvas"
                class="ms-(--st-shell-inset-left) max-h-[45vh] overflow-y-auto"
              />
            }
          }
        }
      </main>
    </ng-template>

    @if (startPage(); as start) {
      <ethlete-start
        [(colors)]="startColors"
        [(accent)]="startAccent"
        [(base)]="startBase"
        [repo]="start.repo"
        [repoPath]="roots().length ? checkout() : undefined"
        [repos]="roots().length ? roots() : projects()"
        [busy]="busy()"
        (projectChange)="projectChange.emit($event)"
        (copyPrompt)="copyText($event)"
        (otherRepo)="openProject.emit()"
        (openRepo)="openProject.emit()"
      />
    } @else if (section() === 'Inbox') {
      <ethlete-inbox
        [(replyText)]="commentStore.replyText"
        [comments]="inboxComments()"
        [activePart]="activePart()"
        [selectedId]="pickedCommentId()"
        [showResolved]="commentStore.resolvedShown()"
        [shell]="pageShell()"
        [load]="inboxLoad()"
        [error]="commentStore.loadError()"
        [interrupted]="commentStore.interrupted()"
        [canvas]="shellCanvas"
        [thread]="openThread()"
        (showResolvedChange)="commentStore.showResolved($event)"
        (replyComment)="replyToThread($event)"
        (resolveThread)="resolveThread()"
        (withdrawComment)="withdrawFromThread($event)"
        (closeThread)="closeThread()"
        (retry)="commentStore.retry()"
        (pick)="jumpToComment($event)"
        (shellAction)="runShellAction($event)"
        class="h-full!"
      />
    } @else if (flowsPage(); as page) {
      <ethlete-flow-view
        #flowView
        [(replyText)]="commentStore.replyText"
        [port]="page.port"
        [product]="page.product"
        [flows]="page.flows"
        [flow]="page.flow"
        [sketches]="sketches()"
        [epoch]="epoch()"
        [revision]="page.revision"
        [surface]="surface()"
        [color]="color()"
        [shell]="pageShell()"
        [thread]="openThread()"
        (pinPick)="pickPin($event)"
        (replyComment)="replyToThread($event)"
        (resolveThread)="resolveThread()"
        (withdrawComment)="withdrawFromThread($event)"
        (closeThread)="closeThread()"
        (shellAction)="runShellAction($event)"
      />
    } @else if (sketchPage(); as shown) {
      <ethlete-sketch-view
        #sketchView
        [port]="shown.port"
        [product]="shown.product"
        [sketch]="shown.sketch"
        [part]="shown.part"
        [epoch]="epoch()"
        [revision]="sketchRevision()"
        [variantRevisions]="sketchVariantRevisions()"
        [currentRevision]="sketchCurrentRevision()"
        [changes]="frameRevisions().seq"
        [surface]="surface()"
        [color]="color()"
        [cameraKey]="cameraKey()"
        [restoredCamera]="restoredCamera()"
        [shell]="pageShell()"
        [listError]="sketchesError()"
        [picking]="shownPick()?.running === true"
        [pickError]="shownPick()?.error ?? null"
        (retry)="reloadSketches()"
        (decide)="reloadSketches()"
        (pick)="pickSketch(shown.sketch.target, $event)"
        (discardComplete)="leaveGone($event)"
        (expandedChange)="rememberOpen($event)"
        (cameraChange)="rememberCamera($event)"
        (shellAction)="runShellAction($event)"
        (openPoint)="openPoint(shown.sketch.target, $event)"
      />
    } @else if (sketchesEmpty()) {
      <ethlete-sketches
        [tree]="pageShell().tree"
        [shell]="pageShell()"
        (expandedChange)="rememberOpen($event)"
        (shellAction)="runShellAction($event)"
        class="h-full!"
        empty
      />
    } @else if (inventoryPage(); as page) {
      @defer {
        <ethlete-inventory-view
          [port]="page.port"
          [product]="product()?.name ?? ''"
          [pages]="page.pages"
          [selected]="page.selected"
          [shell]="pageShell()"
          (expandedChange)="rememberOpen($event)"
          (shellAction)="runShellAction($event)"
        />
      }
    } @else {
      @let partShown = part();
      <ethlete-system-page
        [(closed)]="pointsClosed"
        [(replyText)]="commentStore.replyText"
        [shell]="pageShell()"
        [section]="section()"
        [listingError]="listingError()"
        [call]="callPage()"
        [themeSwitches]="themeSwitches()"
        [noted]="!!canvasNote()"
        [noteTitle]="noteTitle()"
        [noteHint]="canvasNote() ?? ''"
        [empty]="canvasNote() === null && !partShown"
        [part]="partShown?.key ?? ''"
        [openPoints]="openPointGroups()"
        [exceptions]="openExceptions()"
        [buildReady]="buildReady()"
        [missingShots]="failedShots.count()"
        [commentMode]="commentStore.active()"
        [comments]="placedComments()"
        [selectedComment]="pickedCommentId()"
        [thread]="openThread()"
        [draft]="commentStore.draft() ? commentStore.draftText() : null"
        [send]="commentStore.sendPhase()"
        [reason]="commentStore.sendReason()"
        [canvas]="shellCanvas"
        [writer]="commentWriter()"
        [foldedStates]="foldedStates().size"
        [allStatesShown]="allStatesShown()"
        (commentModeChange)="commentStore.toggle()"
        (replyComment)="replyToThread($event)"
        (resolveThread)="resolveThread()"
        (withdrawComment)="withdrawFromThread($event)"
        (closeThread)="closeThread()"
        (reload)="reloadListing()"
        (markTransferred)="markTransferred($event)"
        (pickTheme)="pickTheme($event.kind, $event.name)"
        (copyPrompt)="copyText(EMPTY_LABELS.emptyPrompt(product()?.name ?? ''))"
        (openEditSketch)="openEditSketch(partShown?.key ?? '')"
        (approveException)="approveException(partShown?.key ?? '', $event)"
        (openPoint)="openPoint(partShown?.key ?? '', $event)"
        (showAllStates)="showAllStates($event)"
        (shellAction)="runShellAction($event)"
      >
        @if (listingError() === null) {
          <div
            [ethleteRememberedTreeScroll]="listsRead()"
            class="-m-space-2 h-[calc(100%+var(--space-2)*2)] overflow-y-auto"
            systemSide
          >
            <ethlete-part-tree
              [layers]="partTree().layers"
              [sketches]="partTree().sketches"
              [legacy]="partTree().legacy"
              [label]="LABELS.designSystem"
              (expandedChange)="rememberOpen($event)"
              (activate)="activate($event)"
              class="p-2"
            />
          </div>
        }
        <div class="grid size-full min-h-0 grid-rows-[minmax(0,1fr)] pt-16" systemCallCanvas>
          <ethlete-design-canvas
            [frames]="callFrames()"
            [cameraKey]="cameraKey()"
            [restoredCamera]="restoredCamera()"
            (cameraChange)="rememberCamera($event)"
            class="min-h-0"
          />
          @if (transferError(); as message) {
            <p
              [etProvideColor]="errorTheme()"
              class="absolute right-space-4 bottom-space-3 m-0 text-[1.2rem] text-(--et-tone-fill)"
            >
              {{ message }}
            </p>
          }
        </div>
        <div class="contents" systemActions>
          @if (exceptions.error(); as message) {
            <span
              [etProvideColor]="errorTheme()"
              class="self-center text-[1.2rem] text-(--et-tone-fill)"
              data-exceptions-error
              >{{ message }}</span
            >
          }
        </div>
      </ethlete-system-page>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    RememberedTreeScrollDirective,
    BUTTON_IMPORTS,
    PartTreeComponent,
    DesignCanvasComponent,
    ProvideColorDirective,
    SketchViewComponent,
    FlowViewComponent,
    InboxComponent,
    StartComponent,
    InventoryViewComponent,
    SystemPageComponent,
    SketchesComponent,
    CommentDraftComponent,
    MotionStripComponent,
  ],
  providers: [provideCommentStore(), provideCommandPaletteStore()],
  // On body, not document: a hover tooltip's Escape dismissal prevents the event on <html>, before document.
  host: {
    class: 'block size-full min-h-0',
    '(body:keydown.escape)': 'leaveCommentStep($event)',
    '(body:keydown.c)': 'leaveCommentMode($event)',
  },
})
export class SystemViewComponent {
  protected errorTheme = injectSemanticColorTheme('error');
  private destroyRef = inject(DestroyRef);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected commentStore = injectCommentStore();
  private palette = injectCommandPaletteStore();
  private openAgentMcp = injectAgentMcpDialog();
  private injector = inject(Injector);
  protected failedShots = injectFailedShots();
  public port = input<number | null>(null);
  public epoch = input(0);
  public checkout = input('');
  public project = input('');
  public projects = input<string[]>([]);
  public roots = input<string[]>([]);
  public busy = input(false);
  public serverStale = input(false);
  public serverSilent = input(false);
  public serverCliOutdated = input(false);

  public projectThemes = input<Record<string, Themes>>({});
  public lists = input(NO_LIST_REVISIONS);

  public frameRevisions = input(NO_FRAME_REVISIONS);

  public projectChange = output<string>();

  public openProject = output();

  public scanProjects = output();

  public removeProject = output();

  public reload = output();

  public menuOpen = output();

  public serverAction = output<DesignServerAction>();

  public partCanvas = viewChild<DesignCanvasComponent>('partCanvas');

  private sketchView = viewChild<SketchViewComponent>('sketchView');

  private flowView = viewChild<FlowViewComponent>('flowView');

  protected productsRevision = computed(() => this.lists().products);

  private callsRevision = computed(() => this.lists().calls);
  private sketchesRevision = computed(() => this.lists().sketches);
  private flowsRevision = computed(() => this.lists().flows);
  public allRevision = computed(() => this.lists().all);

  protected readonly PART_ZOOM_CHIP_CLASS = PART_ZOOM_CHIP_CLASS;

  protected readonly LABELS = SHELL_LABELS;
  protected readonly EMPTY_LABELS = SYSTEM_LABELS;

  private listingReloads = signal(0);

  private serverSilent$ = toObservable(this.serverSilent);

  private serverRevivals = toSignal(
    this.serverSilent$.pipe(
      pairwise(),
      filter(([wasSilent, silent]) => wasSilent && !silent),
      scan((revivals) => revivals + 1, 0),
    ),
    { initialValue: 0 },
  );

  private pickedProduct = signal(rememberedView().systemProduct ?? null);

  public reading = toSignal(
    toObservable(
      computed(() => ({
        port: this.port(),
        checkout: this.checkout(),
        epoch: this.epoch(),
        revision: this.productsRevision(),
        reloads: this.listingReloads(),
        revivals: this.serverRevivals(),
      })),
    ).pipe(
      switchMap(({ port, checkout }) => {
        const before = this.reading();
        const kept = before?.checkout === checkout && !before.error ? before.products : [];

        return port
          ? race(
              listedSystem$(port, this.pickedProduct()).pipe(
                retry({
                  delay: (error: unknown) =>
                    error instanceof TypeError ? timer(LISTING_RETRY_MS) : throwError(() => error),
                }),
              ),
              timer(LISTING_TIMEOUT_MS).pipe(
                switchMap(() => this.serverSilent$),
                first((silent) => silent),
                switchMap(() =>
                  throwError(() => new Error(DESIGN_SERVER_LABELS.unanswered(`http://localhost:${port}`))),
                ),
              ),
            ).pipe(
              map(({ names, products, complete }): Reading => ({
                products: complete
                  ? products
                  : names.flatMap(
                      (name) =>
                        products.find((listed) => listed.name === name) ??
                        kept.find((listed) => listed.name === name) ??
                        [],
                    ),
                complete,
                error: null,
                checkout,
              })),
              catchError((error: unknown) =>
                of<Reading>({
                  products: [],
                  complete: true,
                  error: error instanceof Error ? error.message : String(error),
                  checkout,
                }),
              ),
            )
          : of(null);
      }),
    ),
    { initialValue: null },
  );

  private productsRead = computed(() => this.reading()?.checkout === this.checkout());

  public products = computed(() => (this.productsRead() ? (this.reading()?.products ?? []) : []));

  private winter = isStudioSnowSeason(new Date());
  private shellBusy = computed(() => this.busy() || (!!this.port() && !this.productsRead()));

  private callReloads = signal(0);

  private callList = toSignal(
    toObservable(
      computed(() => ({
        port: this.port(),
        epoch: this.epoch(),
        revision: this.callsRevision(),
        reloads: this.callReloads(),
      })),
    ).pipe(
      keptRead$({
        read: ({ port }) => (port ? listedCalls$(port) : of<ListedCall[]>([])),
        empty: [] as ListedCall[],
        subjectOf: ({ port }) => port,
      }),
    ),
    { initialValue: null },
  );

  public calls = computed(() => this.callList()?.items ?? []);

  private sketchReloads = signal(0);

  private mergingSketch = signal<string | null>(null);

  private sketchPick = signal<{ target: string; running: boolean; error: string | null } | null>(null);

  private statusChanges = toSignal(
    designStatusChanges$().pipe(
      debounceTime(200),
      scan((count) => count + 1, 0),
      // eslint-disable-next-line ethlete/no-silent-catch-error -- status changes are a best effort refresh trigger
      catchError(() => EMPTY),
    ),
    { initialValue: 0 },
  );

  private picked = signal(rememberedView().systemEntry ?? null);
  private picks$ = toObservable(this.picked);

  private cameras = signal(rememberedView().movedCameras ?? {});

  private transferring = signal(false);

  protected transferError = signal('');

  public inventoryShown = signal(rememberedView().inventoryShown ?? false);

  protected product = computed(() => {
    const products = this.products();

    return products.find((listed) => listed.name === this.pickedProduct()) ?? products[0] ?? null;
  });

  protected exceptions = createExceptionStore(() => {
    const port = this.port();
    const product = this.product()?.name;

    return port && product ? { port, product, revision: this.productsRevision() } : null;
  });

  public productsCheckout = computed(() => this.reading()?.checkout ?? null);
  public productNames = computed(() => this.products().map((listed) => listed.name));
  public productLogos = computed(() => Object.fromEntries(this.products().map((listed) => [listed.name, listed.logo])));

  public productName = computed(() => this.product()?.name ?? '');

  private sketchReadProduct = computed(() =>
    this.productsRead() ? this.product()?.name : (this.pickedProduct() ?? undefined),
  );

  private sketchRead: Signal<SketchRead | null> = toSignal(
    toObservable(
      computed(() => ({
        port: this.port(),
        product: this.sketchReadProduct(),
        epoch: this.epoch(),
        revision: this.sketchesRevision(),
        reloads: this.sketchReloads(),
        statusChanges: this.statusChanges(),
      })),
    ).pipe(
      switchMap(({ port, product }) =>
        port && product
          ? sketchRead$({
              port,
              product,
              kept: untracked(this.sketchList),
              picked: untracked(this.picked),
              picks: this.picks$,
            })
          : of(null),
      ),
    ),
    { initialValue: null },
  );

  private sketchList = computed((): SketchRead['items'] | null => itemsOf(this.sketchRead(), this.product()?.name));

  public sketchesError = computed(() => {
    const read = this.sketchRead();

    return read && read.product === this.product()?.name ? read.error : null;
  });

  private mergedSketches = signal<string[]>([]);

  public sketches = computed(() => {
    const merged = this.mergedSketches();
    const listed = this.sketchList() ?? [];

    return merged.length ? listed.filter((sketch) => !merged.includes(sketch.target)) : listed;
  });

  private flowChanges = toSignal(
    toObservable(this.port).pipe(
      switchMap((port) =>
        port
          ? flowChanges$(port).pipe(
              scan((count) => count + 1, 0),
              // eslint-disable-next-line ethlete/no-silent-catch-error -- flow changes are a best effort refresh trigger
              catchError(() => EMPTY),
            )
          : EMPTY,
      ),
    ),
    { initialValue: 0 },
  );

  private flowRead = toSignal(
    toObservable(
      computed(() => ({
        port: this.port(),
        product: this.product()?.name,
        epoch: this.epoch(),
        revision: this.flowsRevision(),
        flows: this.flowChanges(),
      })),
    ).pipe(
      switchMap(({ port, product }) => (port && product ? flowRead$({ port, product }) : of(null))),
      scan(keepLastFlows, null as FlowRead | null),
    ),
    { initialValue: null },
  );

  private flowList = computed(() => itemsOf(this.flowRead(), this.product()?.name));

  public flowsError = computed(() => {
    const read = this.flowRead();

    return read && read.product === this.product()?.name ? read.error : null;
  });

  protected listsRead = computed(
    () => this.callList() !== null && this.sketchList() !== null && this.flowList() !== null,
  );

  private tree = computed(() =>
    this.productsRead()
      ? withFlowGroup(
          treeOf(this.product()?.parts ?? [], {
            product: this.product(),
            calls: this.calls(),
            sketches: this.sketches(),
            comments: this.commentStore.comments(),
          }),
          this.flowList() ?? [],
        )
      : [],
  );

  private flow = computed(
    () => (this.flowList() ?? []).find((listed) => flowKeyOf(listed.name) === this.picked()) ?? null,
  );

  public flowShown = computed(() => {
    const port = this.port();
    const product = this.product();
    const flow = this.flow();

    if (!port || !product || !flow) return null;

    return { port, product, flow, revision: this.flowRevisionOf(product.name, flow) };
  });

  private sketch = computed(
    () => this.sketches().find((listed) => sketchKeyOf(listed.target) === this.picked()) ?? null,
  );

  private sketchPartShown = linkedSignal<string | null, string | null>({
    source: () => this.picked(),
    computation: () => null,
  });

  public sketchShown = computed(() => {
    const port = this.port();
    const product = this.product();
    const listed = this.sketch();

    if (!port || !product || !listed) return null;

    const sketch = sketchScopedTo(listed, this.sketchPartShown());

    return {
      port,
      product,
      sketch,
      part: product.parts.find((candidate) => partKeyOf(candidate) === sketchPartOf(sketch)) ?? null,
    };
  });

  protected shownPick = computed(() => {
    const pick = this.sketchPick();

    return pick !== null && pick.target === this.sketchShown()?.sketch.target ? pick : null;
  });

  private sketchRevisionSource = computed(() => {
    const shown = this.sketchShown();

    if (!shown) return null;

    const { product, sketch, part } = shown;

    return {
      variants: sketch.variants,
      source: {
        product: product.name,
        target: sketch.target,
        part: sketchPartOf(sketch),
        errored:
          failsToLoad(part?.problems ?? []) ||
          (sketch.targets ?? []).some((target) => !!target.error) ||
          sketch.problems?.some((entry) => failsToLoad(entry.problems)),
      },
    };
  });

  protected sketchRevision = computed(() => {
    const shown = this.sketchRevisionSource();

    return shown ? sketchRevisionOf(this.frameRevisions(), shown.source) : 0;
  });

  protected sketchVariantRevisions = computed(
    () => {
      const shown = this.sketchRevisionSource();
      const revisions = this.frameRevisions();

      if (!shown) return {};

      return Object.fromEntries(
        shown.variants.map((variant) => [variant, sketchRevisionOf(revisions, { ...shown.source, variant })]),
      );
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );

  protected sketchCurrentRevision = computed(() => {
    const shown = this.sketchShown();

    if (!shown) return 0;

    const { product, sketch, part } = shown;

    return revisionOf(this.frameRevisions(), {
      product: product.name,
      part: sketchPartOf(sketch),
      sketch: null,
      errored: failsToLoad(part?.problems ?? []),
    });
  });

  public call = computed(() => this.calls().find((listed) => callKeyOf(listed.slug) === this.picked()) ?? null);

  protected callPage = computed(() => {
    const call = this.call();

    return this.port() && call && !('error' in call) ? call : null;
  });

  private themePicks = signal(rememberedView().themes ?? {});

  /** The themes the shown entry names - a call's design project, else the product - with the name each frame wears. */
  private shownThemes = computed(() => {
    const call = this.call();
    const product = this.product();
    const project = call?.project ?? product?.name;

    if (!project) return null;

    const names = call ? this.projectThemes()[call.project] : product?.themes;
    const key = themeKey(this.checkout(), project);
    const pick = this.themePicks()[key] ?? {};
    const surface = names?.surface ?? [];
    const color = names?.color ?? [];

    return {
      key,
      surface: { names: surface, current: themeName(surface, pick.surface) },
      color: { names: color, current: themeName(color, pick.color) },
    };
  });

  protected surface = computed(() => this.shownThemes()?.surface.current);

  protected color = computed(() => this.shownThemes()?.color.current);

  protected themeSwitches = computed(() => {
    const themes = this.shownThemes();

    if (!themes) return [];

    return [
      { kind: 'surface' as const, label: SHELL_LABELS.surfaceTheme, ...themes.surface },
      { kind: 'color' as const, label: SHELL_LABELS.colorTheme, ...themes.color },
    ].flatMap(({ current, ...theme }) =>
      current !== undefined && theme.names.length > 1 ? [{ ...theme, current }] : [],
    );
  });

  private nodes = computed(() => {
    const entries = new Map<string, TreeEntry>();
    const children = new Map<string | null, TreeNode<string>[]>();
    const frames = new Map<string, TreeFrame>();
    const leaf = (entry: TreeEntry): TreeNode<string> => {
      entries.set(entry.key, entry);

      if (!entry.frames && !entry.nested) return { value: entry.key, label: entry.name, isLeaf: true };

      children.set(entry.key, [
        ...(entry.frames ?? []).map((frame) => {
          frames.set(frame.key, frame);

          return leaf({ key: frame.key, name: frame.name, badges: [] });
        }),
        ...(entry.nested ?? []).map(leaf),
      ]);

      return { value: entry.key, label: entry.name };
    };
    const branch = (node: TreeGroup | TreeSection): TreeNode<string> => {
      const sections = 'sections' in node ? (node.sections ?? []) : [];

      children.set(node.key, [...node.entries.map(leaf), ...sections.map(branch)]);

      return { value: node.key, label: node.label };
    };

    children.set(null, this.tree().map(branch));

    return { entries, children, frames };
  });

  /** True while the remembered entry may still be a call or a sketch whose list has not arrived. */
  public awaitingPicked = computed(() => {
    const picked = this.picked();

    return picked !== null && !this.listsRead() && !this.nodes().entries.has(picked);
  });

  private pickedPart = computed(() => {
    const parts = this.product()?.parts ?? [];
    const picked = this.picked();

    return (
      parts.find((candidate) => partKeyOf(candidate) === picked) ??
      (this.awaitingPicked() ? undefined : parts.find((candidate) => partKeyOf(candidate) === pickedPartKeyOf(picked)))
    );
  });

  /** The line the canvas shows instead of a part: `''` keeps it blank, `null` shows the part or the empty card. */
  protected canvasNote = computed(() => {
    if (!this.port()) return '';

    const call = this.call();

    if (call) return `${call.slug}: ${'error' in call ? call.error : ''}`;

    const read = this.reading();

    if (!read || !this.productsRead()) return '';
    if (read.error) return read.error;
    if (this.sketchShown() || this.flowShown() || this.awaitingPicked()) return '';
    return null;
  });

  protected noteTitle = computed(() => {
    const call = this.call();

    if (call) return call.slug;

    return this.EMPTY_LABELS.readFailed;
  });

  protected pointsClosed = signal(true);

  protected part = computed(() => {
    const parts = this.product()?.parts ?? [];
    const first = treeOf(parts)[0]?.entries[0]?.key;
    const listed =
      this.pickedPart() ??
      (this.awaitingPicked() ? undefined : parts.find((candidate) => partKeyOf(candidate) === first));

    return listed ? { key: partKeyOf(listed), listed } : null;
  });
  protected partMotions = computed(() => {
    const motions = this.part()?.listed.motions;

    return motions && Object.keys(motions).length > 0 ? motions : null;
  });
  protected presetNames = computed(() => Object.keys(this.product()?.presets ?? {}));

  private openPointReads = toSignal(
    toObservable(
      computed(() => {
        const port = this.port();
        const product = this.product()?.name;
        const part = this.part()?.key;

        return port && product && part ? { address: { port, product }, part, revision: this.allRevision() } : null;
      }),
    ).pipe(
      keptRead$({
        read: (asked) =>
          asked
            ? partOpenPoints$(asked.address, asked.part).pipe(
                map((answer) => ({ groups: openPointGroupsOf(answer), buildReady: buildReadyStatusOf(answer) })),
              )
            : of(NO_OPEN_POINTS),
        empty: NO_OPEN_POINTS,
        subjectOf: (asked) => asked && `${asked.address.port}/${asked.address.product}/${asked.part}`,
      }),
    ),
    { initialValue: null },
  );

  protected openPointGroups = computed(() => this.openPointReads()?.items.groups ?? []);
  protected buildReady = computed(() => {
    const status = this.openPointReads()?.items.buildReady ?? null;

    return status && gatedByPartErrors(status, partErrorsOf({ problems: this.part()?.listed.problems }));
  });

  protected openExceptions = computed(() => {
    const part = this.part()?.key;
    const listed = this.exceptions.listed();

    return part && listed
      ? openExceptionsOf(listed, part).map(({ key, reason, state }) => ({
          rule: key.slice(part.length + 1),
          reason,
          reopened: state === 'reopened',
        }))
      : [];
  });

  public selectedKey = computed(() => {
    const call = this.call();
    const sketch = this.sketch();

    const flow = this.flow();

    if (call) return callKeyOf(call.slug);
    if (flow) return flowKeyOf(flow.name);

    return sketch ? sketchKeyOf(sketch.target) : (this.part()?.key ?? null);
  });

  protected cameraKey = computed(() => {
    const call = this.call();
    const part = this.part();

    const sketch = this.sketch();

    if (call) return callKeyOf(call.slug);
    if (sketch) return `${this.product()?.name} ${sketchKeyOf(sketch.target)}`;

    const flow = this.flow();

    if (flow) return `${this.product()?.name} ${flowKeyOf(flow.name)}`;

    return part ? `${this.product()?.name} ${part.key}` : null;
  });

  protected callFrames = computed(() => {
    const port = this.port();
    const call = this.call();

    if (!port || !call) return [];

    return callFramesOf({
      port,
      call,
      epoch: this.epoch(),
      revision: this.callsRevision(),
      surface: this.surface(),
      color: this.color(),
    });
  });

  protected restoredCamera = computed(() => {
    const key = this.cameraKey();

    return key ? (this.cameras()[key] ?? null) : null;
  });

  protected pickedCommentId = signal<string | null>(null);

  private threadOpen = signal(false);

  protected openThread = computed(() => {
    const id = this.pickedCommentId();
    const comment = this.threadOpen()
      ? [...this.commentStore.comments(), ...this.commentStore.resolved()].find((listed) => listed.id === id)
      : undefined;

    if (!comment) return null;

    return {
      ...inboxThreadOf(comment, { now: Date.now(), userName: this.commentStore.userName() }),
      phase: this.commentStore.replyPhase(),
      reason: this.commentStore.replyReason(),
    };
  });

  private pickedResolved = computed(() =>
    this.commentStore.resolved().filter((comment) => comment.id === this.pickedCommentId()),
  );

  private pinnedComments = computed(() => [...this.commentStore.comments(), ...this.pickedResolved()]);

  protected foldedStates = computed(() => {
    const part = this.part();

    return part ? foldedStatesOf(part.listed.states, lookStatesOf(this.pinnedComments(), part)) : new Set<string>();
  });

  private allStatesPart = signal<string | null>(null);

  protected allStatesShown = computed(() => {
    const key = this.part()?.key;

    return key !== undefined && this.allStatesPart() === key;
  });

  public frames = computed(() => {
    const port = this.port();
    const product = this.product();
    const part = this.part();

    if (!port || !product || !part) return [];

    return framesOf({
      folded: this.allStatesShown() ? undefined : this.foldedStates(),
      port,
      product,
      part: part.listed,
      epoch: this.epoch(),
      revision: revisionOf(this.frameRevisions(), {
        product: product.name,
        part: part.key,
        sketch: null,
        errored: failsToLoad(part.listed.problems),
      }),
      surface: this.surface(),
      color: this.color(),
    });
  });

  private sketchTargets = computed(() =>
    this.sketches().flatMap((sketch) => {
      const key = sketchKeyOf(sketch.target);

      return multiPartTargetsOf(sketch).map((part) => ({ sketch: key, key: `${key}/${part}`, part }));
    }),
  );

  private openGroups = linkedSignal<string[], Record<string, boolean>>({
    source: computed(
      () => {
        const selected = this.selectedKey();
        const holders = holdersOf(this.tree(), selected);

        return selected !== null &&
          (this.sketchTargets().some(({ sketch }) => sketch === selected) || isPartHost(this.tree(), selected))
          ? [...holders, selected]
          : holders;
      },
      { equal: (a, b) => a.join('\n') === b.join('\n') },
    ),
    computation: (holders, previous) => ({
      ...(previous?.value ?? rememberedView().openGroups ?? {}),
      ...Object.fromEntries(holders.map((key) => [key, true])),
    }),
  });

  private openContext = computed<OpenContext>(() => ({
    remembered: this.openGroups(),
    hasProducts: this.products().length > 0,
  }));

  private shownTargetKey = computed(() => {
    const shown = this.sketchShown()?.sketch;
    const key = shown && `${sketchKeyOf(shown.target)}/${sketchPartOf(shown)}`;

    return this.sketchTargets().some((target) => target.key === key) ? key : null;
  });

  private openSketchHosts = computed(() => {
    const remembered = this.openGroups();

    return [...new Set(this.sketchTargets().map(({ sketch }) => sketch))].filter((key) => remembered[key] !== false);
  });

  public expandedValues = computed(() => {
    const context = this.openContext();
    const open = (node: TreeGroup | TreeSection, isOpen: boolean) => (isOpen ? [node.key] : []);
    const openEntries = (entries: TreeEntry[]): string[] =>
      entries.flatMap((entry) => [
        ...((entry.nested ? context.remembered[entry.key] !== false : entry.frames && context.remembered[entry.key])
          ? [entry.key]
          : []),
        ...openEntries(entry.nested ?? []),
      ]);
    const openParts = (node: TreeGroup | TreeSection) => openEntries(node.entries);

    return this.tree().flatMap((group) => [
      ...open(group, isGroupOpen(group, context)),
      ...(group.key === 'sketches' ? this.openSketchHosts() : []),
      ...openParts(group),
      ...(group.sections ?? []).flatMap((section) => [
        ...open(section, isSectionOpen(section, context)),
        ...openParts(section),
      ]),
    ]);
  });

  protected partTree = computed<PartTree>(() => {
    const open = new Set(this.expandedValues());
    const shownTarget = this.shownTargetKey();
    const selected = shownTarget ?? this.selectedKey();
    const marksOf = (entry: Pick<TreeEntry, 'key' | 'badges' | 'comments'>) => {
      const warnings = entry.badges.filter(
        (badge): badge is keyof typeof TREE_ROW_LABELS.warnings => badge in TREE_ROW_LABELS.warnings,
      );

      return {
        key: entry.key,
        selected: entry.key === selected,
        ...(entry.comments ? { comments: entry.comments } : {}),
        ...(warnings.length
          ? { warns: true, warnTitle: warnings.map((badge) => TREE_ROW_LABELS.warnings[badge]).join(' ') }
          : {}),
      };
    };
    const partOf = (entry: TreeEntry): PartTreePart => ({
      name: entry.name,
      ...marksOf(entry),
      ...(entry.hint ? { hint: entry.hint } : {}),
      ...(entry.layer ? { layer: entry.layer, layerKey: entry.layerKey } : {}),
      ...(entry.subSketch ? { status: subSketchStatusOf(entry.badges) } : {}),
      ...(entry.nested ? { open: open.has(entry.key), nested: entry.nested.map(partOf) } : {}),
    });
    const sectionOf = (section: TreeSection): PartTreePart => ({
      name: section.label,
      key: section.key,
      open: open.has(section.key),
      nested: section.entries.map(partOf),
    });
    const tree = this.tree();
    const sketches = tree.find((group) => group.key === 'sketches');
    const legacy = tree.find((group) => group.key === 'legacy');

    return {
      ...(sketches
        ? {
            sketches: {
              key: sketches.key,
              open: open.has(sketches.key),
              items: sketches.entries.map((entry) => ({
                ...sketchLabelOf(entry.key),
                ...this.sketchTitleOf(entry.key),
                ...marksOf(entry),
                status: entry.badges.includes('ready') ? ('ready' as const) : ('in-progress' as const),
                open: open.has(entry.key),
                nested: [
                  ...this.sketchTargets()
                    .filter(({ sketch }) => sketch === entry.key)
                    .map(({ key, part }) => ({ name: part, ...marksOf({ key, badges: [] }) })),
                  ...(entry.nested ?? []).map(partOf),
                ],
              })),
            },
          }
        : {}),
      layers: tree
        .filter((group) => group !== sketches && group !== legacy)
        .map((group) => ({
          title: group.label,
          key: group.key,
          open: open.has(group.key),
          parts: [...group.entries.map(partOf), ...(group.sections ?? []).map(sectionOf)],
        })),
      ...(legacy
        ? {
            legacy: {
              key: legacy.key,
              open: open.has(legacy.key),
              projects: (legacy.sections ?? []).map((section) => ({
                name: section.label,
                key: section.key,
                open: open.has(section.key),
                calls: section.entries.map(partOf),
              })),
            },
          }
        : {}),
    };
  });

  public placeableFrames = computed(() => placeableFramesOf(this.frames()));

  public shownPart = computed(() => this.sketch()?.target ?? this.part()?.key ?? null);

  public panel = signal<'open' | 'hidden'>('open');

  protected pageShell = computed<PageShell>(() => ({
    tree: this.partTree(),
    product: this.product()?.name ?? this.project(),
    products: this.productNames(),
    sdk: sdkOf(this.product()?.base ?? null),
    logos: this.productLogos(),
    project: this.roots().length ? this.checkout() : this.project(),
    projects: this.roots().length ? this.roots() : this.projects(),
    panel: this.panel(),
    busy: this.shellBusy(),
    winter: this.winter,
    serverStale: this.serverStale(),
    serverCliOutdated: this.serverCliOutdated(),
  }));

  private railSection = signal<Exclude<ShellSection, 'Inbox'>>(
    rememberedView().systemEntry?.startsWith(flowKeyOf('')) ? 'Flows' : 'System',
  );

  protected section = computed<ShellSection>(() => (this.commentStore.panelOpen() ? 'Inbox' : this.railSection()));

  protected listingError = computed(() =>
    this.port() && this.section() === 'System' && !this.call() ? (this.reading()?.error ?? null) : null,
  );

  protected partPins = computed(() => pinsOf(this.placeableFrames(), { comments: this.pinnedComments() }));

  protected placedComments = computed(() =>
    placedCommentsOf(
      { frames: this.placeableFrames(), pins: this.partPins(), comments: this.pinnedComments() },
      { now: Date.now(), userName: this.commentStore.userName() },
    ),
  );

  protected commentWriter = computed(() => writerOf(this.commentStore.userName()));

  protected sketchPage = computed(() => {
    const read = this.reading();

    if (!read || read.error || read.products.length === 0) return null;
    if (this.section() === 'Inbox' || this.call()) return null;

    return this.sketchShown();
  });

  protected sketchesEmpty = computed(() => {
    const read = this.reading();

    if (!read || read.error || read.products.length === 0) return false;

    return this.section() === 'Sketches' && !this.call() && this.sketchList() !== null && this.sketches().length === 0;
  });

  protected startColors = signal<StartColors>('both');
  protected startAccent = signal<string>(START_LABELS.accents[0].name);
  protected startBase = signal<StartBase | undefined>(undefined);

  protected startPage = computed(() => {
    if (!this.project()) return { repo: undefined };

    const read = this.reading();

    if (!this.port() || !read || read.error || read.products.length > 0) return null;

    return { repo: this.project() };
  });

  /** True once the shown page stands in its final layout; the splash covers Studio until then. */
  public settled = computed(() => {
    if (!this.port() || this.startPage()) return true;

    const read = this.reading();

    if (!read || !this.productsRead()) return false;
    if (read.error || this.call()) return true;
    if (this.sketchShown()) return this.sketchView()?.layoutReady() ?? false;

    return !this.awaitingPicked();
  });

  public sizedFrames = computed(() => (this.sketchShown() ? (this.sketchView()?.sizedFrames() ?? 0) : 0));

  protected flowsPage = computed(() => {
    const port = this.port();
    const product = this.product();
    const read = this.reading();

    if (!port || !product || !read || read.error || read.products.length === 0) return null;
    if (this.section() !== 'Flows' || this.call()) return null;

    const flows = this.flowList() ?? [];
    const flow = this.flow() ?? flows[0] ?? null;

    return { port, product, flows, flow, revision: flow ? this.flowRevisionOf(product.name, flow) : 0 };
  });

  protected inventoryPage = computed(() => {
    const port = this.port();
    const part = this.part();
    const read = this.reading();

    if (!port || !read || read.error || read.products.length === 0) return null;
    if (this.section() !== 'System' || this.call() || this.awaitingPicked()) return null;
    if (this.sketchShown() || this.flowShown()) return null;

    if (!this.inventoryShown()) return null;

    const pages = (this.product()?.parts ?? []).filter((listed) => listed.layer === 'pages').map(partKeyOf);

    return { port, pages, selected: part?.listed.layer === 'pages' ? part.key : null };
  });

  protected inboxLoad = computed<InboxLoad>(() => {
    if (this.commentStore.loaded()) return 'loaded';

    return this.commentStore.loadError() ? 'error' : 'loading';
  });

  protected inboxComments = computed(() => {
    const now = Date.now();

    const userName = this.commentStore.userName();

    return [...this.commentStore.comments(), ...this.commentStore.resolved()].map((comment) =>
      inboxCommentOf(comment, { now, userName }),
    );
  });

  protected activePart = computed(() => inboxPartOf(this.shownPart() ?? ''));

  private paletteEntries = computed((): PaletteEntry[] => [
    ...(this.product()?.parts ?? []).map((part) => ({
      kind: part.layer === 'pages' ? ('page' as const) : ('part' as const),
      key: partKeyOf(part),
      label: part.name,
    })),
    ...this.sketches().map((sketch) => ({
      kind: 'sketch' as const,
      key: sketchKeyOf(sketch.target),
      label: sketch.name,
    })),
    { kind: 'command' as const, key: PALETTE_INVENTORY_KEY, label: COMMAND_PALETTE_LABELS.inventory },
    { kind: 'command' as const, key: PALETTE_AGENT_MCP_KEY, label: COMMAND_PALETTE_LABELS.agentMcp },
    ...PALETTE_SERVER_ACTIONS.map((action) => ({
      kind: 'command' as const,
      key: action,
      label: DESIGN_SERVER_LABELS[action],
    })),
  ]);

  constructor() {
    this.palette.connect(this.paletteEntries, (entry) => this.openPaletteEntry(entry));

    const source = computed(() => {
      const port = this.port();
      const product = this.product()?.name;

      return { address: port && product ? { port, product } : null, revision: this.allRevision() };
    });

    this.commentStore.connect(source);

    effect(() => {
      const listed = this.sketchList();
      const merged = untracked(this.mergedSketches);

      if (!listed || !merged.length) return;

      const remaining = merged.filter((target) => listed.some((sketch) => sketch.target === target));

      if (remaining.length !== merged.length) this.mergedSketches.set(remaining);
    });

    effect(() => {
      const merging = this.mergingSketch();
      const listed = this.sketchList();

      if (!merging || !listed || listed.some((sketch) => sketch.target === merging)) return;

      untracked(() => {
        if (this.picked() === sketchKeyOf(merging)) this.leaveGone(merging);
        else this.mergingSketch.set(null);
      });
    });
  }

  public showAllStates(open: boolean) {
    this.allStatesPart.set(open ? (this.part()?.key ?? null) : null);
  }

  /** Shows the part or sketch a comment sits on, moves the camera to its pin and opens it. */
  public jumpTo(comment: ListedComment) {
    if (this.flowView()?.openPin(comment.id)) return;

    const sketchKey = sketchKeyOf(comment.part);
    const key = comment.sketch && this.nodes().entries.has(sketchKey) ? sketchKey : comment.part;

    if (key === this.selectedKey()) this.focusComment(comment);
    else {
      this.activate(key);
      afterNextRender(() => this.focusComment(comment), { injector: this.injector });
    }
  }

  public pickSection(section: ShellSection) {
    this.showInventory(false);
    this.panel.set('open');
    this.commentStore.showPanel(section === 'Inbox');

    if (section !== 'Inbox') this.railSection.set(section);
    if (section === 'System' && this.flow()) this.activate(this.part()?.key ?? '');
    if (section === 'Sketches' && !this.sketch()) this.openFirstSketch();
  }

  protected leaveCommentStep(event: Event) {
    if (event.defaultPrevented || !this.isOnPage(event.target)) return;
    if (this.commentStore.escape()) event.preventDefault();
  }

  protected leaveCommentMode(event: Event) {
    const target = event.target;
    const editable =
      target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

    if (event.defaultPrevented || editable || !this.isOnPage(target)) return;
    if (!this.commentStore.active() || this.commentStore.draft()) return;

    event.preventDefault();
    this.commentStore.end();
  }

  protected startComment(pick: FramePoint) {
    const draft = commentDraftOf(this.placeableFrames(), pick);

    if (draft) this.commentStore.start(draft);
  }

  protected jumpToComment(id: string) {
    const comment = [...this.commentStore.comments(), ...this.commentStore.resolved()].find(
      (listed) => listed.id === id,
    );

    if (!comment) return;

    if (id !== this.pickedCommentId()) this.closeThread();
    this.pickedCommentId.set(id);
    this.jumpTo(comment);
  }

  protected pickPin(id: string | null) {
    const toggled = id !== null && id === this.pickedCommentId() && this.threadOpen();

    if (id !== this.pickedCommentId()) this.commentStore.clearReply();
    if (id !== null) this.pickedCommentId.set(id);
    this.threadOpen.set(id !== null && !toggled);
  }

  protected closeThread() {
    this.threadOpen.set(false);
    this.commentStore.clearReply();
  }

  protected replyToThread(text: string) {
    const id = this.openThread()?.id;

    if (id) this.commentStore.reply(id, text);
  }

  protected resolveThread() {
    const id = this.openThread()?.id;

    if (!id) return;

    this.commentStore.resolve(id);
    this.closeThread();
  }

  protected withdrawFromThread(index: number) {
    const id = this.openThread()?.id;

    if (!id) return;

    if (index > 0) {
      this.commentStore.withdraw(id, index - 1);

      return;
    }

    this.commentStore.withdraw(id);
    this.closeThread();
  }

  protected rememberOpen(expanded: readonly string[]) {
    const was = this.expandedValues();
    const changes = [...this.nodes().children.keys(), ...this.sketchTargets().map(({ sketch }) => sketch)].flatMap(
      (key) =>
        key !== null && expanded.includes(key) !== was.includes(key) ? [[key, expanded.includes(key)] as const] : [],
    );

    if (changes.length === 0) return;

    const openGroups = { ...this.openGroups(), ...Object.fromEntries(changes) };

    this.openGroups.set(openGroups);
    rememberView({ openGroups });
  }

  protected approveException(part: string, rule: string) {
    this.exceptions.approve(`${part}.${rule}`);
  }

  protected activate(key: string) {
    const frame = this.nodes().frames.get(key);
    const target = this.sketchTargets().find((entry) => entry.key === key);

    if (frame) return this.openFrame(frame);
    if (target) {
      if (target.sketch !== this.selectedKey()) this.activate(target.sketch);

      return this.openTarget(target.part);
    }
    if (!this.nodes().entries.has(key)) return;

    this.picked.set(key);
    if (key.startsWith(flowKeyOf(''))) this.railSection.set('Flows');
    rememberView({ systemEntry: key });
    if (this.part()?.listed.layer !== 'pages') this.showInventory(false);
  }

  public pickProduct(systemProduct: string) {
    this.pickedProduct.set(systemProduct);
    rememberView({ systemProduct });
  }

  protected runShellAction(action: PageShellAction) {
    switch (action.kind) {
      case 'pick':
        return this.activate(action.key);
      case 'collapse':
        return this.panel.set('hidden');
      case 'section':
        return this.pickSection(action.section);
      case 'product':
        return this.pickProduct(action.name);
      case 'sdk':
        return this.setSdk(action.choice);
      case 'project':
        return this.projectChange.emit(action.name);
      case 'openProject':
        return this.openProject.emit();
      case 'scan':
        return this.scanProjects.emit();
      case 'remove-project':
        return this.removeProject.emit();
      case 'reload':
        return this.reload.emit();
      case 'menuOpened':
        return this.menuOpen.emit();
      case 'server':
        return this.serverAction.emit(action.action);
    }
  }

  protected pickTheme(kind: keyof ThemePick, name: string) {
    const key = this.shownThemes()?.key;

    if (!key) return;

    this.themePicks.update((picks) => ({ ...picks, [key]: { ...picks[key], [kind]: name } }));
    rememberTheme(key, { [kind]: name });
  }

  protected rememberCamera(camera: Camera | null) {
    const key = this.cameraKey();

    if (!key) return;

    const existing =
      this.listsRead() && this.reading()?.complete
        ? new Set([
            ...this.calls().map((listed) => callKeyOf(listed.slug)),
            ...this.products().flatMap((listed) => listed.parts.map((part) => `${listed.name} ${partKeyOf(part)}`)),
            ...this.sketches().map((listed) => `${listed.product} ${sketchKeyOf(listed.target)}`),
          ])
        : null;
    const cameras = camerasWith({ cameras: this.cameras(), key, camera, existing });

    this.cameras.set(cameras);
    rememberView({ movedCameras: cameras });
  }

  protected copyText(text: string) {
    from(navigator.clipboard.writeText(text))
      .pipe(
        // eslint-disable-next-line ethlete/no-silent-catch-error -- not surfaced yet, finding 145
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  protected pickSketch(target: string, request: SketchPickRequest) {
    if (this.sketchPick()?.running) return;

    this.sketchPick.set({ target, running: true, error: null });
    this.mergingSketch.set(target);
    sketchPickOutcome$(request)
      .pipe(
        tap(({ merged, error }) => {
          this.sketchPick.set(error === null ? null : { target, running: false, error });
          if (merged && this.picked() === sketchKeyOf(target)) this.leaveGone(target);
          else if (this.mergingSketch() === target) this.mergingSketch.set(null);
          this.reloadSketches();
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  protected leaveGone(target: string) {
    const listed = this.sketchList()?.find((sketch) => sketch.target === target);
    const part = listed ? sketchPartOf(listed) : (target.split('@')[0] ?? target);

    this.mergingSketch.set(null);
    this.mergedSketches.update((merged) => [...merged, target]);
    this.railSection.set('System');
    this.picked.set(part);
    rememberView({ systemEntry: part });
  }

  protected reloadSketches() {
    this.sketchReloads.update((value) => value + 1);
  }

  protected reloadListing() {
    this.listingReloads.update((value) => value + 1);
  }

  public setSdk(choice: ProductSdk) {
    const port = this.port();
    const product = this.product()?.name;

    if (!port || !product) return;

    setProductBase$({ port, product, base: choice === 'sdk' ? SDK_BASE : 'none' })
      .pipe(
        tap(() => this.reloadListing()),
        // eslint-disable-next-line ethlete/no-silent-catch-error -- designAnswer$ logs the refusal to the host
        catchError(() => EMPTY),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  protected markTransferred(slug: string) {
    const port = this.port();

    if (!port || this.transferring()) return;

    this.transferring.set(true);
    this.transferError.set('');

    transferCall$(port, slug)
      .pipe(
        catchError((error: unknown) => {
          this.transferError.set(error instanceof Error ? error.message : String(error));

          return of(null);
        }),
        finalize(() => {
          this.transferring.set(false);
          this.callReloads.update((value) => value + 1);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  protected openEditSketch(part: string) {
    this.activate(sketchKeyOf(`${part}@edit`));
  }

  protected openPoint(part: string, target: OpenPointTarget) {
    switch (target.kind) {
      case 'state':
        return this.focusState(part, target.state);
      case 'comment':
        return this.jumpToComment(target.comment);
      case 'edit-sketch':
        return this.activate(sketchKeyOf(target.target));
      case 'sketch':
        return this.openSketch(part, target);
      case 'part':
        return this.activate(target.part);
    }
  }

  private openTarget(part: string) {
    this.sketchPartShown.set(part);
    afterNextRender(() => this.sketchView()?.showPart(part), { injector: this.injector });
  }

  private sketchTitleOf(key: string) {
    const listed = this.sketches().find((sketch) => sketchKeyOf(sketch.target) === key);
    const shown = this.sketch() === listed ? this.sketchView()?.shownRoundKey() : undefined;
    const round = shown ?? (listed && sketchRoundsOf(listed).find((entry) => entry.open)?.key);
    const title = listed && round !== undefined ? sketchHeadTitleOf(listed, round) : null;

    return title ? { title } : {};
  }

  private openPaletteEntry(entry: PaletteEntry) {
    const action = PALETTE_SERVER_ACTIONS.find((candidate) => candidate === entry.key);

    if (entry.kind === 'command') {
      if (entry.key === PALETTE_INVENTORY_KEY) {
        this.pickSection('System');
        this.showInventory(true);
      }

      if (entry.key === PALETTE_AGENT_MCP_KEY) this.openAgentMcp(this.checkout());

      if (action) this.serverAction.emit(action);

      return;
    }

    this.pickSection(entry.kind === 'sketch' ? 'Sketches' : 'System');
    this.activate(entry.key);
  }

  private focusFolded({ part, state }: { part: string; state: string }, focus: () => void) {
    if (part !== this.part()?.key || !this.foldedStates().has(state)) return focus();

    this.allStatesPart.set(part);
    afterNextRender(focus, { injector: this.injector });
  }

  private focusState(part: string, state: string) {
    this.focusFolded({ part, state }, () => {
      const frame = otherSizeFrameOf(this.placeableFrames(), { part, state, size: '' });

      if (frame) this.partCanvas()?.focusFrame(frame);
    });
  }

  private openSketch(part: string, { sketch: name, variant }: Extract<OpenPointTarget, { kind: 'sketch' }>) {
    const listed = this.sketches().find(
      (sketch) => sketch.name === name && (sketch.targetParts ?? [sketch.target]).includes(part),
    );

    if (!listed) return;

    const key = sketchKeyOf(listed.target);
    const showVariant = () => variant && this.sketchView()?.showVariant(variant);

    if (key === this.selectedKey()) return showVariant();

    this.activate(key);
    afterNextRender(showVariant, { injector: this.injector });
  }

  private openFirstSketch() {
    const first = this.sketches()[0];

    if (first) this.activate(sketchKeyOf(first.target));
  }

  private flowRevisionOf(product: string, flow: ListedFlow) {
    return Math.max(
      0,
      ...flow.frames.map((frame) =>
        revisionOf(this.frameRevisions(), { product, part: frame.part, sketch: null, errored: false }),
      ),
    );
  }

  private openFrame({ part, frame }: TreeFrame) {
    const focus = () =>
      this.focusFolded({ part, state: frame.split(' ')[0] ?? frame }, () => this.partCanvas()?.focusFrame(frame));

    if (part === this.selectedKey()) return focus();

    this.activate(part);
    afterNextRender(focus, { injector: this.injector });
  }

  private focusComment(comment: ListedComment) {
    const sketchView = this.sketchView();
    const canvas = this.partCanvas();

    if (sketchView) return sketchView.jumpTo(comment);
    if (!canvas) return;

    if (canvas.pins().some((pin) => pin.id === comment.id)) return canvas.openPin(comment.id);

    const frame = otherSizeFrameOf(this.placeableFrames(), comment);

    if (frame) canvas.focusFrame(frame);
  }

  private isOnPage(target: EventTarget | null) {
    return (
      target === this.host.nativeElement.ownerDocument.body ||
      (target instanceof Node && this.host.nativeElement.contains(target))
    );
  }

  private showInventory(inventoryShown: boolean) {
    if (this.inventoryShown() === inventoryShown) return;

    this.inventoryShown.set(inventoryShown);
    rememberView({ inventoryShown });
  }
}
