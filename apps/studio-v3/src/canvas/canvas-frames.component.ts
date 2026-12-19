import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ApplicationRef,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';
import { CanvasBridge, CanvasContent, publishCanvasBridge, CanvasMeasure, CanvasView } from '../app/canvas-bridge';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { injectRenderer } from '@ethlete/core';
import { fromEvent, tap } from 'rxjs';
import { FRAME_MIN_H, observeBorderBoxes, sectionTopInFrameOf } from '../app/canvas-layout';
import { DirectionSiteComponent } from '../app/direction-site.component';
import { PageSiteComponent } from '../app/page-site.component';
import { FrameViewportDirective } from './frame-viewport';

const EMPTY: CanvasContent = { frames: [], selectedId: null, scrolls: {}, parts: [], images: {}, dataSets: [] };

@Component({
  selector: 'et-canvas-frames',
  template: `
    <div #layer class="absolute top-0 left-0 origin-top-left">
      @for (frame of content().frames; track frame.id) {
        <div
          [style.left.px]="frame.x"
          [style.top.px]="frame.y"
          [style.width.px]="frame.w"
          [style.height.px]="frame.h"
          [class.outline-2]="frame.selectId === content().selectedId"
          [class.outline-et-tone-brand-fill]="frame.selectId === content().selectedId"
          [attr.data-frame-box]="frame.id"
          class="@container absolute overflow-hidden rounded-lg contain-layout border border-et-surface-border bg-et-surface-background"
          etFrameViewport
        >
          <div #frameScroll [attr.data-frame-scroll]="frame.id" class="h-full overflow-hidden">
            @if (frame.page; as page) {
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
                [attr.data-scroll]="content().scrolls[frame.id] ?? 0"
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
          </div>
        </div>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [DirectionSiteComponent, FrameViewportDirective, PageSiteComponent],
  host: { class: 'block' },
})
export class CanvasFramesComponent {
  private appRef = inject(ApplicationRef);
  private renderer = injectRenderer();
  private layer = viewChild.required<ElementRef<HTMLElement>>('layer');
  private frameScrolls = viewChildren('frameScroll', { read: ElementRef<HTMLElement> });
  private siteElements = viewChildren('site', { read: ElementRef<HTMLElement> });
  private sites = viewChildren<DirectionSiteComponent | PageSiteComponent>('site');
  protected readonly FRAME_MIN_H = FRAME_MIN_H;
  protected content = signal<CanvasContent>(EMPTY);
  private scale = 1;
  private measured: ((measure: CanvasMeasure) => void) | null = null;
  private pageSites = computed(() => {
    const elements = this.siteElements();

    return this.sites().flatMap((site, index) => {
      const element = elements[index]?.nativeElement;

      return site instanceof PageSiteComponent && element ? [{ site, element }] : [];
    });
  });

  public readonly bridge: CanvasBridge = {
    setView: (view) => this.setView(view),
    setContent: (content) => this.setContent(content),
    onMeasure: (callback) => {
      this.measured = callback;
    },
    sectionIdAt: (frameId, point) => this.pageSiteOf(frameId)?.sectionIdAt(point) ?? null,
    sectionNameAt: (frameId, point) => this.siteOf(frameId)?.sectionAt(point) ?? null,
    partIdAt: (frameId, point) => this.pageSiteOf(frameId)?.partIdAt(point) ?? null,
    sectionTopOf: (frameId, sectionId) => this.pageSiteOf(frameId)?.sectionTopsOf()[sectionId] ?? null,
    sectionRectsOf: (sectionId) =>
      this.pageSites().flatMap(({ site }) =>
        site.sectionRectOf(sectionId).map(({ left, right, top, bottom }) => ({ left, right, top, bottom })),
      ),
  };

  public constructor() {
    const document = inject(DOCUMENT);
    const win = document.defaultView;
    afterNextRender(() => {
      if (win) publishCanvasBridge(win, this.bridge);
    });
    if (win) {
      // eslint-disable-next-line ethlete/prefer-scroll-state -- the canvas document must never scroll: Studio's chips and pins assume its origin
      fromEvent(win, 'scroll')
        .pipe(
          tap(() => win.scrollTo(0, 0)),
          takeUntilDestroyed(),
        )
        .subscribe();
    }

    effect((onCleanup) => {
      const elements = this.siteElements().map((ref) => ref.nativeElement);
      const sections = this.pageSites().flatMap(({ site }) => site.sectionElements());
      onCleanup(
        observeBorderBoxes([...elements, ...sections], () =>
          this.measured?.({
            heights: Object.fromEntries(
              elements.map((element) => [element.dataset['frameId'] ?? '', element.offsetHeight]),
            ),
            sectionTops: this.sectionTops(),
          }),
        ),
      );
    });
  }

  private setView({ tx, ty, scale }: CanvasView) {
    const rescaled = this.scale !== (scale || 1);
    this.scale = scale || 1;
    this.renderer.setStyle(this.layer().nativeElement, { transform: `translate(${tx}px, ${ty}px) scale(${scale})` });
    if (rescaled) this.measured?.({ heights: null, sectionTops: this.sectionTops() });
  }

  private setContent(content: CanvasContent) {
    this.content.set(content);
    this.appRef.tick();
    for (const ref of this.frameScrolls()) {
      ref.nativeElement.scrollTop = content.scrolls[ref.nativeElement.dataset['frameScroll'] ?? ''] ?? 0;
    }
    this.measured?.({ heights: null, sectionTops: this.sectionTops() });
  }

  private siteOf(frameId: string) {
    const index = this.siteElements().findIndex((ref) => ref.nativeElement.dataset['frameId'] === frameId);

    return index < 0 ? null : (this.sites()[index] ?? null);
  }

  private pageSiteOf(frameId: string) {
    const site = this.siteOf(frameId);

    return site instanceof PageSiteComponent ? site : null;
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
            Object.entries(site.sectionTopsOf()).map(([id, value]) => [
              id,
              sectionTopInFrameOf({ section: value, site: top, scale: this.scale, border }),
            ]),
          ),
        ];
      }),
    );
  }
}
