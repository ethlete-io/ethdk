import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ApplicationRef,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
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
  serveCanvasBridge$,
} from '../app/canvas-bridge';
import { shellOriginOf } from '../app/canvas-messages';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { injectOverlayManager } from '@ethlete/components';
import { injectRenderer } from '@ethlete/core';
import { filter, fromEvent, merge, tap } from 'rxjs';
import { FRAME_MIN_H, observeBorderBoxes, sectionTopInFrameOf } from '../app/canvas-layout';
import { DESIGN_FRAME_VH, DESIGN_FRAME_VW } from '../app/design-devices';
import { DirectionSiteComponent } from '../app/direction-site.component';
import { PageSiteComponent } from '../app/page-site.component';
import { DesignComponentSiteComponent } from './design-component-site.component';
import { injectDesignFrames } from './design-frames';
import { FramePartStateDirective } from './frame-part-state';
import { FrameScopeDirective } from './frame-scope';
import { FrameViewportDirective } from './frame-viewport';
import { FrameSectionsRead } from './free-page-frame';
import { FreePageSiteComponent } from './free-page-site.component';
import { publishRoundRender } from './round-render';
import { sectionReachIn } from './section-reach-dom';

const EMPTY: CanvasContent = {
  frames: [],
  selectedId: null,
  parts: [],
  images: {},
  assetUrls: {},
  designImageUrls: {},
  dataSets: [],
};
const FORWARDED_TYPES: readonly CanvasPointerInput['type'][] = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'dblclick',
  'wheel',
];
const HELD_TYPES = ['mousedown', 'mouseup', 'click', 'auxclick', 'contextmenu'];

type FrameSite = DesignComponentSiteComponent | DirectionSiteComponent | PageSiteComponent | FreePageSiteComponent;

const isPageSite = (
  site: FrameSite | null | undefined,
): site is PageSiteComponent | FreePageSiteComponent | DesignComponentSiteComponent =>
  site instanceof PageSiteComponent ||
  site instanceof FreePageSiteComponent ||
  site instanceof DesignComponentSiteComponent;

const sectionsOfSite = (site: PageSiteComponent | FreePageSiteComponent | DesignComponentSiteComponent) =>
  site instanceof PageSiteComponent ? site : site.sectionDom;

const showsItsFile = (site: FrameSite) =>
  !(site instanceof DesignComponentSiteComponent) || site.shownFile() === site.file();

const freeSectionsEntryOf = (
  frameId: string,
  site: FreePageSiteComponent | DesignComponentSiteComponent,
): [string, FrameSectionsRead][] => {
  const read = site.sectionDom.read();
  const file = site instanceof DesignComponentSiteComponent ? site.mountedFile : null;

  return read ? [[frameId, { ...read, file }]] : [];
};

@Component({
  selector: 'et-canvas-frames',
  template: `
    <div #layer class="absolute top-0 left-0 origin-top-left">
      @for (frame of content().frames; track frame.id) {
        <div
          #frameBox
          [style.left.px]="frame.x"
          [style.top.px]="frameTops()[frame.id] ?? frame.y"
          [style.width.px]="frame.w"
          [style.height.px]="frame.h"
          [class.outline-2]="frame.selectId === content().selectedId || frame.id === inputMode().operating"
          [class.outline-et-tone-brand-fill]="
            frame.selectId === content().selectedId || frame.id === inputMode().operating
          "
          [attr.data-frame-box]="frame.id"
          [style.--studio-device]="frame.device ?? 'desktop'"
          [style.--studio-vh.px]="designVhOf(frame.device)"
          [style.--studio-vw.px]="designVwOf(frame.device)"
          [attr.data-operating]="frame.id === inputMode().operating || null"
          [etFramePartState]="frame.state ?? null"
          class="@container absolute box-content overflow-hidden rounded-lg contain-layout border border-et-surface-border bg-et-surface-background"
          etFrameViewport
        >
          <form
            #frameScroll
            [attr.data-frame-scroll]="frame.id"
            [class.overflow-hidden]="frame.id !== inputMode().operating"
            [class.overflow-x-hidden]="frame.id === inputMode().operating"
            [class.overflow-y-auto]="frame.id === inputMode().operating"
            (scroll)="frameScrolled(frame.id, $event)"
            (submit)="$event.preventDefault()"
            class="h-full"
            etFrameScope
          >
            <!-- Stays the first button: disabled, it stops Enter in a field from clicking the page's own first button. -->
            <button type="submit" disabled hidden></button>
            @if (frame.drawing) {
              <div
                [attr.data-drawing]="frame.id"
                class="flex h-full items-center justify-center text-center text-6xl leading-normal whitespace-pre-line text-et-surface-text-muted"
              >
                {{ frame.drawingStep }}
              </div>
            } @else if (frame.page?.component; as component) {
              <et-design-component-site
                #site
                [file]="component.file"
                [linkedPageId]="component.pageId ?? null"
                [templateError]="component.error ?? null"
                [frameId]="frame.id"
                [direction]="frame.direction"
                [palette]="frame.palette"
                [typography]="frame.typography"
                [spacing]="frame.spacing"
                [page]="frame.page ?? null"
                [marked]="frame.marked"
                [alone]="frame.page?.alone ?? null"
                [crop]="frame.page?.crop ?? null"
                [parts]="frame.parts ?? content().parts"
                [dataSets]="content().dataSets"
                [imageUrls]="content().designImageUrls"
                [icons]="frame.icons"
                [logo]="frame.logo"
                [device]="frame.device ?? 'desktop'"
                [width]="frame.w"
                [style.min-height.px]="frame.minH"
                [attr.data-frame-id]="frame.id"
              />
            } @else if (frame.page?.free && frame.page; as page) {
              <et-free-page-site
                #site
                [page]="page"
                [direction]="frame.direction"
                [palette]="frame.palette"
                [typography]="frame.typography"
                [spacing]="frame.spacing"
                [marked]="frame.marked"
                [assetUrls]="content().assetUrls"
                [parts]="frame.parts ?? content().parts"
                [icons]="frame.icons"
                [logo]="frame.logo"
                [images]="content().images"
                [dataSets]="content().dataSets"
                [device]="frame.device ?? 'desktop'"
                [width]="frame.w"
                [fit]="frame.fit"
                [operating]="frame.id === inputMode().operating"
                [style.min-height.px]="frame.minH"
                [attr.data-frame-id]="frame.id"
              />
            } @else if (frame.page; as page) {
              <et-page-site
                #site
                [page]="page"
                [direction]="frame.direction"
                [palette]="frame.palette"
                [typography]="frame.typography"
                [spacing]="frame.spacing"
                [icons]="frame.icons"
                [logo]="frame.logo"
                [marked]="frame.marked"
                [parts]="frame.parts ?? content().parts"
                [images]="content().images"
                [dataSets]="content().dataSets"
                [style.min-height.px]="frame.minH"
                [attr.data-frame-id]="frame.id"
              />
            } @else {
              <et-direction-site
                #site
                [direction]="frame.direction"
                [palette]="frame.palette"
                [typography]="frame.typography"
                [spacing]="frame.spacing"
                [icons]="frame.icons"
                [logo]="frame.logo"
                [style.min-height.px]="FRAME_MIN_H"
                [attr.data-frame-id]="frame.id"
              />
            }
          </form>
        </div>
      }
    </div>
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
    DirectionSiteComponent,
    FramePartStateDirective,
    FrameScopeDirective,
    FrameViewportDirective,
    FreePageSiteComponent,
    PageSiteComponent,
  ],
  host: { class: 'block' },
})
export class CanvasFramesComponent {
  private appRef = inject(ApplicationRef);
  private destroyRef = inject(DestroyRef);
  private renderer = injectRenderer();
  private overlayManager = injectOverlayManager();
  private designFrames = injectDesignFrames();
  private layer = viewChild.required<ElementRef<HTMLElement>>('layer');
  private frameBoxes = viewChildren('frameBox', { read: ElementRef<HTMLElement> });
  private frameScrolls = viewChildren('frameScroll', { read: ElementRef<HTMLElement> });
  private siteElements = viewChildren('site', { read: ElementRef<HTMLElement> });
  private sites = viewChildren<FrameSite>('site');
  private partStates = viewChildren(FramePartStateDirective);
  protected readonly FRAME_MIN_H = FRAME_MIN_H;
  protected content = signal<CanvasContent>(EMPTY);
  protected frameTops = signal<Readonly<Record<string, number>>>(
    {},
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private scrollOffsets: Readonly<Record<string, number>> = {};
  protected inputMode = signal<CanvasInputMode>({ operating: null, cursor: 'default' });
  protected hitSurfaceCursor = computed(() => {
    const { operating, cursor } = this.inputMode();

    return cursor === 'grabbing' || (cursor === 'crosshair' && !operating) ? cursor : null;
  });
  private rootCursor: string | null = null;
  private scale = 1;
  private measured: ((measure: CanvasMeasure) => void) | null = null;
  private input: ((input: CanvasInput) => void) | null = null;
  private stateButtonsChanged: (() => void) | null = null;
  private pointerHeld = false;
  /** The sites a measure counts: a frame that still shows the file before has none. */
  private shownSites = computed(() => {
    const elements = this.siteElements();

    return this.sites().flatMap((site, index) => {
      const element = elements[index]?.nativeElement;

      return element && showsItsFile(site) ? [{ site, element }] : [];
    });
  });
  private pageSites = computed(() =>
    this.shownSites().flatMap(({ site, element }) => (isPageSite(site) ? [{ site, element }] : [])),
  );

  public readonly bridge: CanvasBridge = {
    setView: (view) => this.setView(view),
    setContent: (content) => this.setContent(content),
    setInputMode: (mode) => this.setInputMode(mode),
    onInput: (callback) => {
      this.input = callback;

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
    pointInfoAt: (frameId, point) => {
      const pageSite = this.pageSiteOf(frameId);
      const sections = pageSite ? sectionsOfSite(pageSite) : null;
      const sectionId = sections?.sectionIdAt(point) ?? null;

      return {
        sectionId,
        sectionName: this.siteOf(frameId)?.sectionAt(point) ?? null,
        partId: pageSite?.partIdAt(point) ?? null,
        sectionTop: sectionId === null ? null : (sections?.sectionTopsOf()[sectionId] ?? null),
      };
    },
    sectionRectsOf: (sectionId) =>
      this.pageSites().flatMap(({ site }) =>
        sectionsOfSite(site)
          .sectionRectOf(sectionId)
          .map(({ left, right, top, bottom }) => ({ left, right, top, bottom })),
      ),
    unsettled: () => this.designFrames.unsettled(),
    onUnsettled: (callback) => this.designFrames.watchUnsettled(callback),
    onDesignChange: (callback) => this.designFrames.watchChanges(callback),
    onStateButtons: (callback) => {
      this.stateButtonsChanged = callback;

      return () => {
        if (this.stateButtonsChanged === callback) this.stateButtonsChanged = null;
      };
    },
  };

  public constructor() {
    const document = inject(DOCUMENT);
    const win = document.defaultView;
    let forced = new Set<HTMLElement>();
    effect(() => {
      const buttons = new Set(this.partStates().flatMap((state) => state.forcedButton() ?? []));
      const isNew = [...buttons].some((button) => !forced.has(button));
      forced = buttons;
      if (isNew) this.stateButtonsChanged?.();
    });
    afterNextRender(() => {
      if (!win) return;
      publishRoundRender(win, this.bridge);
      serveCanvasBridge$({ win, bridge: this.bridge, shellOrigin: shellOriginOf(document) })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe();
    });
    if (win) {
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

      merge(...HELD_TYPES.map((type) => fromEvent<MouseEvent>(win, type, { capture: true, passive: false })))
        .pipe(
          filter((event) => !this.operates(event)),
          tap((event) => {
            event.preventDefault();
            event.stopImmediatePropagation();
          }),
          takeUntilDestroyed(),
        )
        .subscribe();

      fromEvent<KeyboardEvent>(win, 'keydown', { capture: true })
        .pipe(
          filter((event) => event.key === 'Escape' && !this.overlayManager.openOverlays().length),
          tap((event) => {
            event.preventDefault();
            this.input?.({ type: 'escape' });
          }),
          takeUntilDestroyed(),
        )
        .subscribe();
    }

    // A part no device shows has no box, so no resize reports it.
    effect(() => {
      if (!Object.keys(this.partSizes()).length) return;
      untracked(() => this.measured?.(this.measureOf({ includeHeights: true })));
    });
    effect((onCleanup) => {
      const elements = this.shownSites().map(({ element }) => element);
      const sections = this.pageSites().flatMap(({ site }) =>
        site instanceof PageSiteComponent
          ? site.sectionElements()
          : site instanceof DesignComponentSiteComponent
            ? site.sectionDom.sectionElementsOf()
            : [],
      );
      onCleanup(
        observeBorderBoxes([...elements, ...sections], () => this.measured?.(this.measureOf({ includeHeights: true }))),
      );
    });
  }

  protected designVhOf(device: 'desktop' | 'phone' | null | undefined) {
    return DESIGN_FRAME_VH[device ?? 'desktop'];
  }

  protected designVwOf(device: 'desktop' | 'phone' | null | undefined) {
    return DESIGN_FRAME_VW[device ?? 'desktop'];
  }

  protected frameScrolled(frameId: string, event: Event) {
    if (frameId !== this.inputMode().operating || !(event.target instanceof HTMLElement)) return;

    this.input?.({ type: 'frame-scroll', frameId, top: event.target.scrollTop });
  }

  private partSizes() {
    return Object.fromEntries(
      this.pageSites().flatMap(({ site, element }) => {
        const size = site instanceof DesignComponentSiteComponent ? site.partSize() : undefined;

        return size === undefined ? [] : [[element.dataset['frameId'] ?? '', size]];
      }),
    );
  }

  private setView({ tx, ty, scale, frameTops = {}, scrolls = {} }: CanvasView) {
    const rescaled = this.scale !== (scale || 1);
    const previousTops = this.frameTops();
    this.frameTops.set(frameTops);
    this.scale = scale || 1;
    this.renderer.setStyle(this.layer().nativeElement, { transform: `translate(${tx}px, ${ty}px) scale(${scale})` });
    if (this.frameTops() !== previousTops) this.appRef.tick();
    this.scrollOffsets = scrolls;
    const scrolled = this.applyScrolls();
    if (rescaled || scrolled) this.measured?.(this.measureOf({ includeReach: scrolled }));
  }

  private setContent(content: CanvasContent) {
    this.content.set(content);
    this.appRef.tick();
    this.applyScrolls();
    this.measured?.(this.measureOf({ includeHeights: true }));
  }

  private applyScrolls() {
    let scrolled = false;
    for (const ref of this.frameScrolls()) {
      const element = ref.nativeElement;
      const frameId = element.dataset['frameScroll'] ?? '';
      const top = this.scrollOffsets[frameId] ?? 0;
      if (frameId === this.inputMode().operating || element.scrollTop === top) continue;
      const previous = element.scrollTop;
      element.scrollTop = top;
      scrolled ||= element.scrollTop !== previous;
    }

    return scrolled;
  }

  private setInputMode(mode: CanvasInputMode) {
    this.inputMode.set(mode);
    const rootCursor = mode.operating && mode.cursor === 'crosshair' ? mode.cursor : null;
    if (rootCursor !== this.rootCursor) {
      this.rootCursor = rootCursor;
      this.renderer.setStyle(this.layer().nativeElement.ownerDocument.documentElement, { cursor: rootCursor });
    }
    this.appRef.tick();
  }

  private operates(event: Event) {
    const operating = this.inputMode().operating;
    const box = operating
      ? this.frameBoxes().find((ref) => ref.nativeElement.dataset['frameBox'] === operating)?.nativeElement
      : null;

    return !!box && event.target instanceof Node && box.contains(event.target);
  }

  private forwardPointer(event: MouseEvent) {
    const wheel = event instanceof WheelEvent ? event : null;
    if (!this.pointerHeld && !wheel?.ctrlKey && this.operates(event)) return;

    if (event.type === 'pointerdown') this.pointerHeld = true;
    if (event.type === 'pointerup' || event.type === 'pointercancel') this.pointerHeld = false;
    if (event.type !== 'pointerdown') event.preventDefault();
    event.stopImmediatePropagation();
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
    });
  }

  private siteOf(frameId: string) {
    const index = this.siteElements().findIndex((ref) => ref.nativeElement.dataset['frameId'] === frameId);

    return index < 0 ? null : (this.sites()[index] ?? null);
  }

  private pageSiteOf(frameId: string) {
    const site = this.siteOf(frameId);

    return isPageSite(site) ? site : null;
  }

  private measureOf({ includeHeights = false, includeReach = false } = {}): CanvasMeasure {
    return {
      heights: includeHeights
        ? Object.fromEntries(
            this.shownSites().map(({ element }) => [
              element.dataset['frameId'] ?? '',
              Math.max(element.offsetHeight, element.scrollHeight),
            ]),
          )
        : null,
      partSizes: this.partSizes(),
      sectionTops: this.sectionTops(),
      reach: includeHeights || includeReach ? this.sectionReach() : null,
      pinned: Object.fromEntries(
        this.pageSites().flatMap(({ site, element }) =>
          site instanceof PageSiteComponent
            ? []
            : [[element.dataset['frameId'] ?? '', site.sectionDom.pinnedSectionsOf()]],
        ),
      ),
      sections: Object.fromEntries(
        this.pageSites().flatMap(({ site, element }) =>
          site instanceof PageSiteComponent ? [] : freeSectionsEntryOf(element.dataset['frameId'] ?? '', site),
        ),
      ),
    };
  }

  private sectionReach() {
    return Object.fromEntries(
      this.pageSites().flatMap(({ site, element }) => {
        const scroller = this.frameScrolls().find((ref) => ref.nativeElement.contains(element))?.nativeElement;
        const reach = scroller ? sectionReachIn(scroller, sectionsOfSite(site).sectionEntriesOf()) : null;

        return reach ? [[element.dataset['frameId'] ?? '', reach]] : [];
      }),
    );
  }

  private sectionTops() {
    return Object.fromEntries(
      this.pageSites().map(({ site, element }) => {
        const top = element.getBoundingClientRect().top;
        const border =
          parseFloat(getComputedStyle(element.parentElement?.parentElement ?? element).borderTopWidth) || 0;

        return [
          element.dataset['frameId'] ?? '',
          Object.fromEntries(
            Object.entries(sectionsOfSite(site).sectionTopsOf()).map(([id, value]) => [
              id,
              sectionTopInFrameOf({ section: value, site: top, scale: this.scale, border }),
            ]),
          ),
        ];
      }),
    );
  }
}
