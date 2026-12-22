import {
  afterNextRender,
  ApplicationRef,
  Component,
  computed,
  ComponentRef,
  createComponent,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  Injector,
  input,
  signal,
  Type,
  untracked,
  viewChild,
  ViewContainerRef,
  ViewEncapsulation,
  ɵINTERNAL_APPLICATION_ERROR_HANDLER as INTERNAL_APPLICATION_ERROR_HANDLER,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  animationFrames,
  catchError,
  EMPTY,
  filter,
  fromEvent,
  map,
  merge,
  of,
  skip,
  Subject,
  switchMap,
  take,
  tap,
  throwError,
} from 'rxjs';
import { injectRenderer, signalElementMutations } from '@ethlete/core';
import { FrameDevice, isPartAlone, observeBorderBoxes, PART_RIM, PartSize } from '../app/canvas-layout';
import { markCurrentPage, pageIdOfPath } from '../app/current-page';
import { DESIGN_DEVICES } from '../app/design-devices';
import { designHostStyleOf, productThemesOf, withoutThemeVars } from '../app/direction-theme';
import { sectionLabelOf } from '../app/explorer-tree';
import {
  Direction,
  Pairing,
  PaletteColors,
  PartRecord,
  ProductDataSet,
  SiteIcons,
  SpacingScale,
  StartPage,
} from '../app/studio-bridge';
import { showBausteinAlone } from './baustein-alone';
import { STUDIO_ASSETS, studioAssetsOf } from './design-assets';
import { STUDIO_BRAND, studioBrandOf } from './design-brand';
import { STUDIO_DATA, STUDIO_FRAME, StudioData } from './design-data';
import { bausteinFileOf, bausteinFolderOf } from './design-frame-urls';
import { errorTextOf, injectDesignFrames } from './design-frames';
import { DesignCompileError, importDesign$ } from './design-import';
import {
  freeSectionDomOf,
  holdFreePageNavigation,
  partIdAtIn,
  renderedSectionAt,
  sdkNameAtIn,
} from './free-section-dom';
import { provideFrameOverlays } from './frame-overlays';
import { FRAME_THEME_DIRECTIVES, frameCssOf, provideFrameThemes } from './frame-themes';
import { FrameViewportDirective } from './frame-viewport';
import { PartCut, partAloneIn } from './part-alone';
import { cropOf, croppedSectionOf, SectionCrop } from './section-crop';
import { runtimeErrorText$ } from './runtime-error-text';
import { STUDIO_PARTS } from './studio-design';

const painted$ = () => animationFrames().pipe(skip(1), take(1));

const componentOf = (module: Record<string, unknown>) => {
  const found = Object.values(module).find((value) => typeof value === 'function' && 'ɵcmp' in value);
  if (!found) throw new Error('Die Datei exportiert keine Angular-Komponente');

  return found as unknown as Type<unknown>;
};

const GUARDED = new WeakSet<object>();

type OnDestroy = DestroyRef['onDestroy'];

const folderOf = (file: string) => file.slice(0, file.lastIndexOf('/') + 1);

type ComponentDef = {
  selectors: readonly (readonly unknown[])[];
  directiveDefs: readonly ComponentDef[] | (() => readonly ComponentDef[]) | null;
};

const defOf = (type: Type<unknown>) => (type as unknown as { ɵcmp: ComponentDef }).ɵcmp;

const bausteinFoldersIn = (file: string, type: Type<unknown>) => {
  const folders = new Set<string>();
  const visit = ({ directiveDefs }: ComponentDef) => {
    for (const def of (typeof directiveDefs === 'function' ? directiveDefs() : directiveDefs) ?? []) {
      for (const attribute of def.selectors.flat()) {
        const folder = typeof attribute === 'string' ? bausteinFolderOf(file, attribute) : null;
        if (!folder || folders.has(folder)) continue;
        folders.add(folder);
        visit(def);
      }
    }
  };
  visit(defOf(type));

  return [...folders];
};

const isPlacedIn = (attribute: string, { file, type }: { file: string; type: Type<unknown> }) => {
  const folder = bausteinFolderOf(file, attribute);

  return !!folder && bausteinFoldersIn(file, type).includes(folder);
};

const firstLineOf = (error: unknown) => (error instanceof Error ? error.message : String(error)).split('\n')[0] ?? '';

@Component({
  selector: 'et-design-component-site',
  template: `
    @if (error(); as error) {
      <pre [attr.data-design-error]="frameId()" class="m-0 p-4 font-mono text-sm whitespace-pre-wrap text-red-400">{{
        error
      }}</pre>
    }
    <div
      [class.contents]="!crop() && !isPart()"
      [class.overflow-clip]="crop() || isPart()"
      [style.width.px]="isPart() ? (partSize()?.width ?? 0) : null"
      [style.height.px]="isPart() ? (partSize()?.height ?? 0) : crop() ? (cropBox()?.height ?? 0) : null"
      [style.background-image]="partGround()"
    >
      <div
        #viewport
        [class.contents]="!isPart()"
        [attr.data-part-viewport]="isPart() ? '' : null"
        [style.width.px]="isPart() ? pageWidth() : null"
        [style.transform]="partShift()"
        etFrameViewport
      >
        <div
          #host
          [attr.data-design-host]="frameId()"
          [attr.data-free-root]="freePage() ? '' : null"
          [style]="hostStyle()"
          [style.transform]="cropShift()"
        ></div>
      </div>
    </div>
    @if (aloneMissing() || cropMissing()) {
      <p [attr.data-alone-missing]="frameId()" class="m-0 p-4 text-sm text-et-surface-text-muted">
        Die Seite zeigt diesen Baustein auf diesem Gerät gerade nicht.
      </p>
    }
    @if (sectionError(); as sectionError) {
      <pre
        [attr.data-section-error]="frameId()"
        class="absolute inset-x-0 top-0 m-0 bg-et-surface-background p-4 font-mono text-sm whitespace-pre-wrap text-red-400"
        >{{ sectionError }}</pre>
    }
    @if (markedRect(); as rect) {
      <div
        [style.left.px]="rect.left"
        [style.top.px]="rect.top"
        [style.width.px]="rect.width"
        [style.height.px]="rect.height"
        class="pointer-events-none absolute outline-4 -outline-offset-4 outline-et-tone-brand-fill"
      ></div>
    }
    @for (block of dataBlocks(); track $index) {
      <div
        [style.left.px]="block.rect.left"
        [style.top.px]="block.rect.top"
        [style.width.px]="block.rect.width"
        [style.height.px]="block.rect.height"
        class="pointer-events-none absolute outline-2 outline-offset-4 outline-et-tone-brand-fill outline-dashed"
        data-set-outline
      ></div>
      <span
        [style.left.px]="block.rect.left"
        [style.top.px]="block.rect.top"
        class="pointer-events-none absolute z-10 block w-fit -translate-y-full rounded-sm bg-et-tone-brand-fill px-1.5 py-0.5 text-xs whitespace-nowrap text-et-tone-brand-on-fill"
        data-set-badge
        >Serverdaten · {{ block.name }}</span
      >
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [FrameViewportDirective],
  host: { class: 'relative block', '[attr.data-ready]': '(ready() && !isPlacing()) || null' },
})
export class DesignComponentSiteComponent {
  private appRef = inject(ApplicationRef);
  private environment = inject(EnvironmentInjector);

  private injector = inject(Injector);
  private frames = injectDesignFrames();
  private destroyRef = inject(DestroyRef);
  private renderer = injectRenderer();
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  public file = input.required<string>();
  public linkedPageId = input<string | null>(null);
  public templateError = input<string | null>(null);
  public frameId = input.required<string>();
  public direction = input.required<Direction>();
  public palette = input<PaletteColors | null>(null);
  public typography = input<Pairing | null>(null);
  public spacing = input<SpacingScale | null>(null);
  public page = input<StartPage | null>(null);
  /** Whether the product builds on the SDK: its palette is then registered as SDK themes. */
  public sdkBase = input(false);
  public marked = input<string | null>(null);
  /** The attribute of the Baustein to show alone, out of the page it is placed on. */
  public alone = input<string | null>(null);
  /** The id of the section to crop the page to: the page stays laid out as a whole, only that section's box shows. */
  public crop = input<string | null>(null);
  public parts = input<readonly PartRecord[]>([]);
  public dataSets = input<readonly ProductDataSet[]>([]);
  public imageUrls = input<Readonly<Record<string, string>>>({});
  public icons = input<SiteIcons | null>(null);
  public logo = input<string | null>(null);
  public device = input.required<FrameDevice>();
  public width = input.required<number>();
  private host = viewChild.required<ElementRef<HTMLElement>>('host');
  private viewport = viewChild.required('viewport', { read: ViewContainerRef });
  protected isPart = computed(() => isPartAlone(this.alone()));
  /** The width the page is laid out at: a part's frame is only as wide as the part. */
  protected pageWidth = computed(() => (this.isPart() ? DESIGN_DEVICES[this.device()].width : this.width()));
  private data = computed<StudioData>(() =>
    Object.assign(Object.create(null), Object.fromEntries(this.dataSets().map(({ id, rows }) => [id, rows]))),
  );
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
  private ref: ComponentRef<unknown> | null = null;
  private type: Type<unknown> | null = null;
  /** The file of the component mounted now; it trails `file` while the next one loads. */
  public mountedFile: string | null = null;
  /** The file this frame shows, drawn or as its error; it trails `file` while the next one loads. */
  public shownFile = signal<string | null>(null);
  private mounts$ = new Subject<{ file: string; source: string; refusal: string | null }>();
  protected error = signal<string | null>(null);
  private hasRuntimeError = false;
  private mountingSince = 0;
  private placings$ = new Subject<{ error: unknown; text: string } | null>();
  /** Whether the error shown still waits for its place in the html. */
  protected isPlacing = signal(false);
  protected ready = signal(false);
  protected freePage = signal(false);
  protected aloneMissing = signal(false);
  private cropped = signal<SectionCrop | null>(null);
  protected cropMissing = computed(() => !!this.crop() && this.ready() && !this.error() && !this.cropped());
  protected cropBox = computed(() => (this.crop() && !this.error() ? this.cropped() : null));
  protected cropShift = computed(() => (this.crop() ? `translateY(${-(this.cropBox()?.top ?? 0)}px)` : null));
  private partCut = signal<PartCut | null>(null, { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  /** The size of the part shown alone with its rim; null when the page does not show it on this device, undefined before the page is drawn and on a frame that shows no part alone. */
  public partSize = computed<PartSize | null | undefined>(() => {
    if (!this.isPart() || !this.ready()) return undefined;
    const cut = this.error() ? null : this.partCut();

    return cut && { width: cut.width + 2 * PART_RIM, height: cut.height + 2 * PART_RIM };
  });
  protected partShift = computed(() => {
    if (!this.isPart()) return null;
    const { left, top } = this.partCut() ?? { left: 0, top: 0 };

    return `translate(${PART_RIM - left}px, ${PART_RIM - top}px)`;
  });
  /** The rim of a part at the edge of the page reaches past it: there the colours the part stands on go on. */
  protected partGround = computed(
    () =>
      (this.isPart() &&
        this.partCut()
          ?.grounds.map((color) => `linear-gradient(${color}, ${color})`)
          .join(', ')) ||
      null,
  );
  private partAlone: ReturnType<typeof partAloneIn> | null = null;
  private stopPartWatch: (() => void) | null = null;
  private stopCropWatch: (() => void) | null = null;
  private alone$ = toObservable(this.alone);
  private shownAlone: string | null = null;
  private layoutCount = signal(0);
  public readonly sectionDom = freeSectionDomOf(this.elementRef.nativeElement, () => this.freePage());
  protected sectionError = computed(() => {
    this.layoutCount();

    return this.ready() && !this.error() && !this.alone() && !this.crop()
      ? (this.sectionDom.read()?.error ?? null)
      : null;
  });
  protected markedRect = computed(() => {
    this.layoutCount();

    return this.freePage() ? this.sectionDom.markedRectOf(this.marked()) : null;
  });
  protected dataBlocks = computed(() => {
    this.layoutCount();
    if (!this.freePage()) return [];

    return this.sectionDom
      .dataBlocksOf(this.marked())
      .map((block) => ({ ...block, name: this.dataSets().find((set) => set.id === block.set)?.name ?? block.set }));
  });

  public constructor() {
    effect(() => {
      const file = this.file();
      const refusal = this.templateError();
      this.sdkBase();
      untracked(() => this.mounts$.next({ file, source: this.frames.moduleUrlOf(file), refusal }));
    });
    effect(() => {
      this.data();
      untracked(() => {
        if (this.hasRuntimeError) this.remount();
      });
    });
    const document = inject(DOCUMENT);
    effect((onCleanup) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(frameCssOf(this.frameId(), { themes: this.themes(), style: this.hostStyle() }));
      document.adoptedStyleSheets.push(sheet);
      onCleanup(() => {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter((other) => other !== sheet);
      });
    });
    const mutations = signalElementMutations(this.elementRef.nativeElement, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    // An update of the page's template rebuilds it without the alone marks, which hides it all; the effect below would
    // set them again only after a frame was painted.
    // eslint-disable-next-line ethlete/no-native-observers -- the signal utility reports in an effect, a frame too late
    const rebuilds = new MutationObserver(() => {
      if (!this.isPart()) this.showAlone();
    });
    rebuilds.observe(this.elementRef.nativeElement, { subtree: true, childList: true });
    this.destroyRef.onDestroy(() => rebuilds.disconnect());
    effect(() => {
      mutations();
      this.alone();
      this.crop();
      untracked(() => {
        this.showCurrentPage();
        this.showAlone();
        this.showCrop();
      });
    });
    effect(() => {
      this.hostStyle();
      if (this.isPart()) afterNextRender(() => this.measurePart(), { injector: this.injector });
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
        tap(() => {
          this.mountingSince = Date.now();
          this.frames.settle(this.frameId(), false);
        }),
        switchMap(({ file, source, refusal }) =>
          (refusal === null ? importDesign$(source) : throwError(() => new Error(refusal))).pipe(
            map(componentOf),
            switchMap((type) => this.renamedAlone$({ file, type }).pipe(map(() => this.create(type, file)))),
            catchError((error: unknown) => {
              this.unmount();
              this.fail(error, false);
              this.shownFile.set(file);

              return of(null);
            }),
            switchMap(() => painted$()),
          ),
        ),
        tap(() => {
          this.ready.set(true);
          this.frames.settle(this.frameId(), true);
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
    const unregister = this.frames.register({
      file: () => this.file(),
      folders: () => this.folders(),
      contains: (node) => this.host().nativeElement.contains(node),
      fail: (error, inChangeDetection) => this.fail(error, inChangeDetection),
      remount: () => this.remount(),
      hasRuntimeError: () => this.hasRuntimeError,
    });
    merge(fromEvent(document.fonts, 'loadingdone'), fromEvent(this.elementRef.nativeElement, 'load', { capture: true }))
      .pipe(
        tap(() => this.showAlone()),
        takeUntilDestroyed(),
      )
      .subscribe();
    merge(
      fromEvent(this.elementRef.nativeElement, 'transitionend'),
      fromEvent(this.elementRef.nativeElement, 'animationend'),
    )
      .pipe(
        filter(() => this.isPart()),
        tap(() => this.showAlone()),
        takeUntilDestroyed(),
      )
      .subscribe();
    const stopObserving = observeBorderBoxes([this.elementRef.nativeElement], () =>
      this.layoutCount.update((count) => count + 1),
    );
    const unlisten = holdFreePageNavigation(this.elementRef.nativeElement, this.renderer);
    this.destroyRef.onDestroy(() => {
      stopObserving();
      for (const stop of unlisten) stop();
      this.stopCropWatch?.();
      this.stopPartWatch?.();
      this.frames.settle(this.frameId(), true);
      unregister();
      this.unmount();
    });
  }

  /** The name of the free page section under a canvas point, with the SDK component it writes directly there. */
  public sectionAt(point: { x: number; y: number }) {
    const page = this.page();
    const section = renderedSectionAt(this.sectionDom, point);

    if (!page || !section) return null;

    return [sectionLabelOf(page, section), sdkNameAtIn(this.elementRef.nativeElement, point)]
      .filter(Boolean)
      .join(' · ');
  }

  /** The part under a canvas point, the innermost one: a button in a card beats the card. */
  public partIdAt(point: { x: number; y: number }) {
    return partIdAtIn(this.elementRef.nativeElement, point);
  }

  private remount() {
    const file = this.file();
    this.mounts$.next({ file, source: this.frames.moduleUrlOf(file), refusal: this.templateError() });
  }

  private fail(error: unknown, inChangeDetection: boolean) {
    if (inChangeDetection && this.ref) this.appRef.detachView(this.ref.hostView);
    const compiled = error instanceof DesignCompileError ? error.file : null;
    this.hasRuntimeError = !compiled && this.templateError() === null;
    if (this.hasRuntimeError) {
      this.frames.reportRuntimeError({
        file: this.file(),
        folders: this.folders(),
        since: this.mountingSince,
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
    markCurrentPage(this.host().nativeElement, { pageId, name: this.page()?.name ?? '', renderer: this.renderer });
  }

  /** Emits once `next` may replace the page: at once, or when it lacks the Baustein shown now, with its new attribute; a page that places it no more takes this frame away instead. */
  private renamedAlone$(next: { file: string; type: Type<unknown> }) {
    const shown = this.shownAlone;
    if (!shown || shown !== this.alone() || isPlacedIn(shown, next)) return of(null);

    return this.alone$.pipe(
      filter((alone) => alone !== shown),
      take(1),
    );
  }

  private showAlone() {
    const alone = this.alone();
    if (!alone || !this.ref || !this.type) return;
    if (this.isPart()) {
      this.showPart(alone);

      return;
    }
    const isRenamed = !!this.shownAlone && this.shownAlone !== alone;
    // The page with the new name is still on its way: until it mounts, the old page keeps the Baustein on the canvas.
    if (isRenamed && !isPlacedIn(alone, { file: this.file(), type: this.type })) return;
    const isShown = showBausteinAlone(this.host().nativeElement, { attribute: alone, renderer: this.renderer });
    this.shownAlone = isShown ? alone : null;
    this.aloneMissing.set(!isShown);
  }

  private showPart(alone: string) {
    const host = this.host().nativeElement;
    this.partAlone ??= partAloneIn(host, this.renderer);
    const target = this.partAlone.show(alone);
    this.measurePart();
    this.stopPartWatch?.();
    this.stopPartWatch = observeBorderBoxes(target ? [host, target] : [host], () =>
      target ? this.measurePart() : this.showAlone(),
    );
  }

  private measurePart() {
    this.partCut.set(this.partAlone?.cut() ?? null);
  }

  private showCrop() {
    const section = this.crop();
    const host = this.host().nativeElement;
    this.stopCropWatch?.();
    this.stopCropWatch = null;
    if (!section || !this.ref) return;
    const target = croppedSectionOf(host, { section, renderer: this.renderer });
    const measure = () => this.cropped.set(target && cropOf(host, target));
    measure();
    this.stopCropWatch = observeBorderBoxes(target ? [host, target] : [host], measure);
  }

  private folders() {
    return [folderOf(this.file()), ...this.bausteinFolders()];
  }

  private bausteinFolders() {
    return this.type ? bausteinFoldersIn(this.file(), this.type) : [];
  }

  private unmount() {
    this.aloneMissing.set(false);
    this.shownAlone = null;
    this.stopPartWatch?.();
    this.stopPartWatch = null;
    this.partAlone?.clear();
    this.partCut.set(null);
    this.stopCropWatch?.();
    this.stopCropWatch = null;
    this.cropped.set(null);
    if (!this.ref) return;
    const ref = this.ref;
    this.ref = null;
    this.mountedFile = null;
    this.appRef.detachView(ref.hostView);
    try {
      ref.destroy();
    } catch (error) {
      console.error(error);
    }
    ref.location.nativeElement.remove();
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

  private create(type: Type<unknown>, file: string) {
    this.unmount();
    this.type = type;
    this.guardDestroy(type);
    this.error.set(null);
    this.placings$.next(null);
    this.hasRuntimeError = false;
    const hasThemes = this.sdkBase();
    const elementInjector = Injector.create({
      providers: [
        ...(hasThemes ? provideFrameThemes(this.themes) : []),
        provideFrameOverlays(this.elementRef.nativeElement, () => this.ref?.injector),
        { provide: INTERNAL_APPLICATION_ERROR_HANDLER, useValue: (error: unknown) => this.fail(error, false) },
        { provide: STUDIO_PARTS, useValue: this.parts },
        { provide: STUDIO_DATA, useValue: this.data },
        { provide: STUDIO_ASSETS, useValue: studioAssetsOf(this.file, this.imageUrls) },
        {
          provide: STUDIO_BRAND,
          useValue: studioBrandOf({
            direction: this.direction,
            typography: this.typography,
            icons: this.icons,
            logo: this.logo,
          }),
        },
        { provide: STUDIO_FRAME, useValue: { device: this.device, width: this.pageWidth } },
      ],
      parent: this.isPart() ? this.viewport().injector : this.injector,
    });
    const ref = this.withGuardedDestroyCallbacks(() =>
      createComponent(type, {
        environmentInjector: this.environment,
        elementInjector,
        directives: hasThemes ? FRAME_THEME_DIRECTIVES : [],
      }),
    );
    this.ref = ref;
    this.mountedFile = file;
    const element = ref.location.nativeElement as HTMLElement;
    this.freePage.set(element.hasAttribute('data-free-body'));
    this.host().nativeElement.replaceChildren(element);
    ref.changeDetectorRef.detectChanges();
    this.appRef.attachView(ref.hostView);
    this.showCurrentPage();
    this.showAlone();
    this.showCrop();
    this.shownFile.set(file);
  }
}
