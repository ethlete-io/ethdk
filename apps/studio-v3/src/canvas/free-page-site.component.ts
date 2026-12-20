/* eslint-disable ethlete/no-dom-query -- a free page lives in its own iframe document; no Angular query reaches into it */
import { DOCUMENT } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { injectRenderer } from '@ethlete/core';
import { observeBorderBoxes, rectHolds } from '../app/canvas-layout';
import { siteStyleOf } from '../app/direction-theme';
import { sectionLabelOf } from '../app/explorer-tree';
import { freePageAtViewportOf, freePageDocumentOf, freePageWithAssetUrlsOf } from '../app/free-page';
import { Direction, Pairing, PaletteColors, SpacingScale, StartPage } from '../app/studio-bridge';
import {
  eventCopyOf,
  FORWARDED_EVENTS,
  fontFacesOf,
  freeSectionIdOf,
  isMouseEvent,
  LocalRect,
} from './free-page-frame';

/** The screen height a free page's `vh` lengths resolve against, per frame device. */
export const FREE_PAGE_VIEWPORT_H = { desktop: 800, phone: 844 } as const;

/** A free page in a canvas frame: its own sandboxed document, as wide as the frame and as tall as its content, scripts off. */
@Component({
  selector: 'et-free-page-site',
  template: `
    <iframe
      #page
      [class.pointer-events-none]="!operating()"
      class="block w-full border-0"
      sandbox="allow-same-origin"
      title="Seite"
      data-free-page
    ></iframe>
    @if (markedRect(); as rect) {
      <div
        [style.left.px]="rect.left"
        [style.top.px]="rect.top"
        [style.width.px]="rect.width"
        [style.height.px]="rect.height"
        class="pointer-events-none absolute outline-4 -outline-offset-4 outline-et-tone-brand-fill"
      ></div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'relative block', '[attr.data-ready]': 'ready() || null' },
})
export class FreePageSiteComponent {
  private renderer = injectRenderer();
  private document = inject(DOCUMENT);
  private hostRef = inject<ElementRef<HTMLElement>>(ElementRef);
  public page = input.required<StartPage>();
  public direction = input.required<Direction>();
  public palette = input<PaletteColors | null>(null);
  public typography = input<Pairing | null>(null);
  public spacing = input<SpacingScale | null>(null);
  public marked = input<string | null>(null);
  public assetUrls = input<Readonly<Record<string, string>>>({});
  public device = input<'desktop' | 'phone'>('desktop');
  public width = input.required<number>();
  public operating = input(false);
  public fit = input(false);

  private frame = viewChild.required<ElementRef<HTMLIFrameElement>>('page');
  private fontFaces = fontFacesOf(this.document);
  private loaded = signal(0);
  protected ready = signal(false);
  private viewportH = computed(() => (this.fit() ? 0 : FREE_PAGE_VIEWPORT_H[this.device()]));
  private source = computed(() => {
    const free = this.page().free ?? { html: '', css: '' };
    const style = siteStyleOf(this.direction(), {
      palette: this.palette(),
      typography: this.typography(),
      spacing: this.spacing(),
    });

    return freePageDocumentOf(
      freePageAtViewportOf(freePageWithAssetUrlsOf(free, this.assetUrls()), {
        width: this.width(),
        height: this.viewportH(),
      }),
      { rootStyle: style, fontFaces: this.fontFaces },
    );
  });
  protected markedRect = computed((): LocalRect | null => {
    this.loaded();
    const id = this.marked();
    const element = id ? this.sectionElementsOf().find((section) => freeSectionIdOf(section) === id) : null;
    if (!element) return null;
    const { left, top, width, height } = element.getBoundingClientRect();

    return { left, top, width, height };
  });

  public constructor() {
    const host = this.hostRef.nativeElement;
    let stopWatching = () => undefined as void;
    inject(DestroyRef).onDestroy(() => stopWatching());

    effect(() => {
      const source = this.source();
      const frame = this.frame().nativeElement;
      untracked(() => {
        stopWatching();
        this.ready.set(false);
        this.renderer.setStyle(frame, { height: `${this.viewportH()}px` });
        const unlisten = this.renderer.listen(frame, 'load', () => {
          unlisten();
          stopWatching = this.watch(frame, host);
        });
        this.renderer.setProperty(frame, 'srcdoc', source);
      });
    });
  }

  /** The name of the page section under a canvas point. */
  public sectionAt(point: { x: number; y: number }) {
    const id = this.sectionIdAt(point);
    const section = id ? this.page().sections.find((candidate) => candidate.id === id) : undefined;

    return section ? sectionLabelOf(this.page(), section) : null;
  }

  /** The id of the page section under a canvas point: the outermost `data-section` there. */
  public sectionIdAt(point: { x: number; y: number }) {
    const { scale, rect } = this.placement();
    const doc = this.frame().nativeElement.contentDocument;
    if (!doc || !scale) return null;
    const ids = new Set(this.page().sections.map(({ id }) => id));
    const local = { x: (point.x - rect.left) / scale, y: (point.y - rect.top) / scale };
    for (let at = doc.elementFromPoint(local.x, local.y); at; at = at.parentElement) {
      const id = freeSectionIdOf(at);
      if (id && ids.has(id)) return id;
    }
    const hit = this.sectionElementsOf().find((element) => rectHolds(element.getBoundingClientRect(), local));

    return hit ? freeSectionIdOf(hit) : null;
  }

  public partIdAt(): string | null {
    return null;
  }

  public sectionRectOf(id: string) {
    return this.sectionElementsOf()
      .filter((element) => freeSectionIdOf(element) === id)
      .map((element) => this.canvasRectOf(element.getBoundingClientRect()));
  }

  public sectionTopsOf() {
    return Object.fromEntries(
      this.sectionElementsOf().map((element): [string, number] => [
        freeSectionIdOf(element) ?? '',
        this.canvasRectOf(element.getBoundingClientRect()).top,
      ]),
    );
  }

  /** The top-level sections of the page, in document order: the `data-section` elements no other one holds. */
  public sectionElementsOf(): HTMLElement[] {
    const doc = this.frame().nativeElement.contentDocument;
    if (!doc) return [];
    const ids = new Set(this.page().sections.map(({ id }) => id));

    return [...doc.querySelectorAll<HTMLElement>('[data-section]')].filter(
      (element) => ids.has(freeSectionIdOf(element) ?? '') && !element.parentElement?.closest('[data-section]'),
    );
  }

  private placement() {
    const frame = this.frame().nativeElement;
    const rect = frame.getBoundingClientRect();

    return { rect, scale: frame.offsetWidth ? rect.width / frame.offsetWidth : 0 };
  }

  private canvasRectOf(local: { left: number; right: number; top: number; bottom: number }) {
    const { rect, scale } = this.placement();

    return {
      left: rect.left + local.left * scale,
      right: rect.left + local.right * scale,
      top: rect.top + local.top * scale,
      bottom: rect.top + local.bottom * scale,
    };
  }

  private watch(frame: HTMLIFrameElement, host: HTMLElement) {
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win) return () => undefined;
    const fit = () => {
      const height = Math.max(this.viewportH(), doc.documentElement.scrollHeight);
      if (frame.offsetHeight !== height) this.renderer.setStyle(frame, { height: `${height}px` });
      this.loaded.update((count) => count + 1);
    };
    const stopObserving = observeBorderBoxes([doc.documentElement, doc.body].filter(Boolean), fit);
    const unlisten = [
      this.renderer.listen(doc, 'load', fit),
      this.renderer.listen(doc, 'click', (event) => {
        const target = event.target as Partial<Element> | null;
        if (target?.closest?.('a[href], form')) event.preventDefault();
      }),
      ...FORWARDED_EVENTS.map((type) => this.renderer.listen(doc, type, (event) => this.forward(event, host))),
    ];
    fit();
    void doc.fonts.ready.then(() => {
      fit();
      this.ready.set(true);
    });

    return () => {
      stopObserving();
      for (const stop of unlisten) stop();
    };
  }

  private forward(event: Event, host: HTMLElement) {
    if (event.type === 'keydown' && (event as KeyboardEvent).key !== 'Escape') return;
    const { rect, scale } = this.placement();
    const point = isMouseEvent(event)
      ? { x: rect.left + event.clientX * scale, y: rect.top + event.clientY * scale }
      : { x: 0, y: 0 };
    const copy = eventCopyOf(event, point);
    if (!copy) return;
    host.dispatchEvent(copy);
    if (copy.defaultPrevented) event.preventDefault();
  }
}
