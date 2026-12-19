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
import {
  CanvasBridge,
  CanvasContent,
  CanvasInput,
  CanvasInputMode,
  CanvasMeasure,
  CanvasPointerInput,
  CanvasView,
  CoveredText,
  CoveredTextReport,
  publishCanvasBridge,
} from '../app/canvas-bridge';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { injectRenderer } from '@ethlete/core';
import { filter, from, fromEvent, map, merge, Subject, switchMap, tap } from 'rxjs';
import { FRAME_MIN_H, observeBorderBoxes, sectionTopInFrameOf } from '../app/canvas-layout';
import { DirectionSiteComponent } from '../app/direction-site.component';
import { PageSiteComponent } from '../app/page-site.component';
import { FrameViewportDirective } from './frame-viewport';

const EMPTY: CanvasContent = {
  frames: [],
  selectedId: null,
  scrolls: {},
  parts: [],
  images: {},
  dataSets: [],
  revision: null,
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
const CURRENT_PAGE_FRAME = /^page:(desktop|phone)$/u;

const renderInputsOf = (content: CanvasContent) => {
  const frames = content.frames.filter((frame) => frame.page && CURRENT_PAGE_FRAME.test(frame.id));
  if (frames.length !== 2) return null;

  return [
    content.images,
    content.dataSets,
    ...frames.flatMap((frame) => [
      frame.id,
      frame.page,
      frame.parts ?? content.parts,
      frame.direction,
      frame.palette,
      frame.typography,
      frame.spacing,
      frame.icons,
      frame.logo,
    ]),
  ];
};

const sameInputs = (a: readonly unknown[] | null, b: readonly unknown[] | null) =>
  !!a && !!b && a.length === b.length && a.every((value, index) => value === b[index]);

@Component({
  selector: 'et-canvas-frames',
  template: `
    <div #layer class="absolute top-0 left-0 origin-top-left">
      @for (frame of content().frames; track frame.id) {
        <div
          #frameBox
          [style.left.px]="frame.x"
          [style.top.px]="frame.y"
          [style.width.px]="frame.w"
          [style.height.px]="frame.h"
          [class.outline-2]="frame.selectId === content().selectedId || frame.id === inputMode().operating"
          [class.outline-et-tone-brand-fill]="
            frame.selectId === content().selectedId || frame.id === inputMode().operating
          "
          [attr.data-frame-box]="frame.id"
          [attr.data-operating]="frame.id === inputMode().operating || null"
          class="@container absolute overflow-hidden rounded-lg contain-layout border border-et-surface-border bg-et-surface-background"
          etFrameViewport
        >
          <div
            #frameScroll
            [attr.data-frame-scroll]="frame.id"
            [class.overflow-hidden]="frame.id !== inputMode().operating"
            [class.overflow-x-hidden]="frame.id === inputMode().operating"
            [class.overflow-y-auto]="frame.id === inputMode().operating"
            (scroll)="frameScrolled(frame.id, $event)"
            class="h-full"
          >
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
  private frameBoxes = viewChildren('frameBox', { read: ElementRef<HTMLElement> });
  private frameScrolls = viewChildren('frameScroll', { read: ElementRef<HTMLElement> });
  private siteElements = viewChildren('site', { read: ElementRef<HTMLElement> });
  private sites = viewChildren<DirectionSiteComponent | PageSiteComponent>('site');
  protected readonly FRAME_MIN_H = FRAME_MIN_H;
  protected content = signal<CanvasContent>(EMPTY);
  protected inputMode = signal<CanvasInputMode>({ operating: null, cursor: 'default' });
  private scale = 1;
  private measured: ((measure: CanvasMeasure) => void) | null = null;
  private input: ((input: CanvasInput) => void) | null = null;
  private pointerHeld = false;
  private coveredTextReported: ((report: CoveredTextReport) => void) | null = null;
  private mounted$ = new Subject<void>();
  private scan: {
    inputs: unknown[];
    revision: number | null;
    measured: Omit<CoveredTextReport, 'revision'> | null;
  } | null = null;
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
    setInputMode: (mode) => this.setInputMode(mode),
    onInput: (callback) => {
      this.input = callback;
    },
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
    coveredTextOf: (sections) => {
      const expected = JSON.stringify(sections);
      const current = this.currentPageSites();

      return current?.every(({ site }) => JSON.stringify(site.page().sections) === expected)
        ? this.coveredTextOfSites(current)
        : null;
    },
    onCoveredText: (callback) => {
      this.coveredTextReported = callback;
    },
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
          filter((event) => event.key === 'Escape'),
          tap((event) => {
            event.preventDefault();
            this.input?.({ type: 'escape' });
          }),
          takeUntilDestroyed(),
        )
        .subscribe();
    }

    this.mounted$
      .pipe(
        map(() => ({ inputs: renderInputsOf(this.content()), revision: this.content().revision })),
        tap(({ inputs, revision }) => {
          if (inputs) return;
          this.scan = null;
          this.coveredTextReported?.({ revision, sections: null, coveredText: [] });
        }),
        filter(
          (mount): mount is { inputs: NonNullable<typeof mount.inputs>; revision: number | null } =>
            !!mount.inputs && !!this.currentPageSites(),
        ),
        filter(({ inputs, revision }) => {
          const scan = this.scan;
          if (!scan || !sameInputs(inputs, scan.inputs)) return true;
          if (scan.revision !== revision) {
            scan.revision = revision;
            if (scan.measured) this.coveredTextReported?.({ ...scan.measured, revision });
          }

          return false;
        }),
        tap(({ inputs, revision }) => (this.scan = { inputs, revision, measured: null })),
        switchMap(({ inputs }) =>
          from(document.fonts.ready).pipe(
            filter(() => sameInputs(inputs, renderInputsOf(this.content()))),
            map(() => this.currentPageSites()),
            filter((current): current is NonNullable<typeof current> => !!current),
            map((current) => ({
              sections: current[0]?.site.page().sections ?? [],
              coveredText: this.coveredTextOfSites(current),
            })),
          ),
        ),
        tap((measured) => {
          if (!this.scan) return;
          this.scan.measured = measured;
          this.coveredTextReported?.({ ...measured, revision: this.scan.revision });
        }),
        takeUntilDestroyed(),
      )
      .subscribe();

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

  protected frameScrolled(frameId: string, event: Event) {
    if (frameId !== this.inputMode().operating || !(event.target instanceof HTMLElement)) return;

    this.input?.({ type: 'frame-scroll', frameId, top: event.target.scrollTop });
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
      const frameId = ref.nativeElement.dataset['frameScroll'] ?? '';
      if (frameId !== this.inputMode().operating) ref.nativeElement.scrollTop = content.scrolls[frameId] ?? 0;
    }
    this.measured?.({ heights: null, sectionTops: this.sectionTops() });
    this.mounted$.next();
  }

  private setInputMode(mode: CanvasInputMode) {
    this.inputMode.set(mode);
    this.renderer.setStyle(this.layer().nativeElement.ownerDocument.documentElement, { cursor: mode.cursor });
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

  private currentPageSites() {
    const current = this.pageSites().filter(({ element }) => CURRENT_PAGE_FRAME.test(element.dataset['frameId'] ?? ''));
    const { clientWidth, clientHeight } = this.layer().nativeElement.ownerDocument.documentElement;
    const laidOut = current.every(({ element }) => !!element.parentElement?.clientHeight);

    return clientWidth >= 10 && clientHeight >= 10 && current.length === 2 && laidOut ? current : null;
  }

  private coveredTextOfSites(current: { element: HTMLElement }[]) {
    return current.flatMap(({ element }) =>
      element.parentElement
        ? coveredTextIn({
            site: element,
            scroll: element.parentElement,
            layer: this.layer().nativeElement,
            renderer: this.renderer,
            device: element.dataset['frameId'] === 'page:phone' ? 'phone' : 'desktop',
          })
        : [],
    );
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

/* eslint-disable ethlete/no-dom-query -- hit testing traverses product-authored DOM with no Angular directives to inject. */
const MEDIA_PLACEHOLDER = '[data-media]';
const SAMPLE_X = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 0.95];

const coverNameOf = (cover: Element, source: Element) => {
  const section = cover.closest('[data-section-id]');
  let branch = cover;
  while (branch.parentElement && branch.parentElement !== section && !branch.parentElement.contains(source)) {
    branch = branch.parentElement;
  }
  const className = (section?.contains(source) ? branch : cover).classList[0];

  return className ? `.${className}` : cover.localName;
};

type Span = { start: number; end: number };

const TOLERANCE = 2;

const scrolls = (overflow: string) => overflow === 'auto' || overflow === 'scroll';

const snapAxisOf = (snapType: string, axis: 'x' | 'y') =>
  snapType.split(' ').some((part) => part === axis || part === 'both' || part === (axis === 'x' ? 'inline' : 'block'));

const snapAlignOf = (style: CSSStyleDeclaration, axis: 'x' | 'y') => {
  const [block = 'none', inline = block] = style.scrollSnapAlign.split(' ');

  return axis === 'x' ? inline : block;
};

const scrollPaddingOf = (scroller: Element, style: CSSStyleDeclaration) => (axis: 'x' | 'y') => {
  const size = axis === 'x' ? scroller.clientWidth : scroller.clientHeight;
  const lengthOf = (value: string) =>
    value.endsWith('%') ? (Number.parseFloat(value) / 100) * size : Number.parseFloat(value) || 0;

  return axis === 'x'
    ? { start: lengthOf(style.scrollPaddingLeft), end: lengthOf(style.scrollPaddingRight) }
    : { start: lengthOf(style.scrollPaddingTop), end: lengthOf(style.scrollPaddingBottom) };
};

const reachableShiftOf = ({
  text,
  port,
  range,
  snap,
}: {
  text: Span;
  port: Span;
  range: Span;
  snap: { item: Span; align: string; snapport: Span } | null;
}) => {
  const fits = (shift: number) =>
    text.start + shift >= port.start - TOLERANCE && text.end + shift <= port.end + TOLERANCE;
  const clamp = (shift: number) => Math.min(range.end, Math.max(range.start, shift));
  if (snap) {
    const { item, align, snapport } = snap;
    const target =
      align === 'end'
        ? snapport.end - item.end
        : align === 'center'
          ? (snapport.start + snapport.end) / 2 - (item.start + item.end) / 2
          : snapport.start - item.start;
    const shift = clamp(target);

    return fits(shift) ? shift : null;
  }
  const shift = clamp(Math.min(port.end - text.end, Math.max(port.start - text.start, 0)));

  return fits(shift) ? shift : null;
};

const solidColor = (color: string) => {
  if (color === 'transparent') return false;
  const alpha = color.match(/(?:\/\s*|^rgba\([^)]*,\s*)([\d.]+%?)\)$/u)?.[1];

  return !alpha || (alpha.endsWith('%') ? Number.parseFloat(alpha) >= 100 : Number(alpha) >= 1);
};

const coveredTextIn = ({
  site,
  scroll,
  layer,
  renderer,
  device,
}: {
  site: HTMLElement;
  scroll: HTMLElement;
  layer: HTMLElement;
  renderer: NonNullable<ReturnType<typeof injectRenderer>>;
  device: CoveredText['device'];
}) => {
  const doc = site.ownerDocument;
  const width = doc.documentElement.clientWidth;
  const height = doc.documentElement.clientHeight;
  const box = scroll.parentElement;
  if (!box || width < 10 || height < 10 || !scroll.clientHeight) return [];

  const walker = doc.createTreeWalker(site, NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  const leaves = new Map<Element, { sectionId: string; text: string; rects: DOMRect[] }[]>();
  const css = new Map<Element, CSSStyleDeclaration>();
  const styleOf = (element: Element) => {
    const style = css.get(element) ?? getComputedStyle(element);
    css.set(element, style);

    return style;
  };
  const hasOpacity = (element: Element, section: Element) => {
    for (let ancestor: Element | null = element; ancestor && ancestor !== section; ancestor = ancestor.parentElement) {
      if (Number(styleOf(ancestor).opacity) < 1) return false;
    }

    return true;
  };
  const snapItemOf = ({
    source,
    scroller,
    axis,
  }: {
    source: Element;
    scroller: Element;
    axis: 'x' | 'y';
  }): { item: Span; align: string } | null => {
    for (let element: Element | null = source; element && element !== scroller; element = element.parentElement) {
      const align = snapAlignOf(styleOf(element), axis);
      if (align !== 'none') {
        const rect = element.getBoundingClientRect();

        return {
          item: axis === 'x' ? { start: rect.left, end: rect.right } : { start: rect.top, end: rect.bottom },
          align,
        };
      }
    }

    return null;
  };
  const clipperOf = (source: Element, rects: DOMRect[]) => {
    const shift = { x: 0, y: 0 };
    let skipStatic = false;
    for (let element: Element | null = source; element && element !== site; element = element.parentElement) {
      const style = styleOf(element);
      if (style.position === 'fixed') return null;
      if (skipStatic && style.position === 'static' && style.transform === 'none') continue;
      skipStatic = false;
      const clipsX = style.overflowX !== 'visible' && style.textOverflow === 'clip';
      const clipsY = style.overflowY !== 'visible';
      if (clipsX || clipsY) {
        const edge = element.getBoundingClientRect();
        if (edge.width < TOLERANCE || edge.height < TOLERANCE) return null;
        const factor = element instanceof HTMLElement && element.offsetWidth ? edge.width / element.offsetWidth : 1;
        const axes = [
          { axis: 'x' as const, clips: clipsX, overflow: style.overflowX },
          { axis: 'y' as const, clips: clipsY, overflow: style.overflowY },
        ];
        for (const { axis, clips, overflow } of axes) {
          if (!clips) continue;
          const spans = rects.map((rect) =>
            axis === 'x'
              ? { start: rect.left + shift.x, end: rect.right + shift.x }
              : { start: rect.top + shift.y, end: rect.bottom + shift.y },
          );
          const outer = axis === 'x' ? { start: edge.left, end: edge.right } : { start: edge.top, end: edge.bottom };
          if (!scrolls(overflow)) {
            if (spans.some(({ start, end }) => start < outer.start - TOLERANCE || end > outer.end + TOLERANCE)) {
              return element;
            }
            continue;
          }
          const scrolled = (axis === 'x' ? element.scrollLeft : element.scrollTop) * factor;
          const room =
            (axis === 'x' ? element.scrollWidth - element.clientWidth : element.scrollHeight - element.clientHeight) *
            factor;
          const portStart = outer.start + (axis === 'x' ? element.clientLeft : element.clientTop) * factor;
          const port = {
            start: portStart,
            end: portStart + (axis === 'x' ? element.clientWidth : element.clientHeight) * factor,
          };
          const snapItem = snapAxisOf(style.scrollSnapType, axis)
            ? snapItemOf({ source, scroller: element, axis })
            : null;
          const padding = scrollPaddingOf(element, style)(axis);
          const reach = reachableShiftOf({
            text: {
              start: Math.min(...spans.map(({ start }) => start)),
              end: Math.max(...spans.map(({ end }) => end)),
            },
            port,
            range: { start: scrolled - room, end: scrolled },
            snap: snapItem && {
              ...snapItem,
              snapport: { start: port.start + padding.start * factor, end: port.end - padding.end * factor },
            },
          });
          if (reach === null) return element;
          shift[axis] += reach;
        }
      }
      if (style.position === 'absolute') skipStatic = true;
    }

    return null;
  };
  const found = new Map<string, CoveredText>();
  const savedScroll = scroll.scrollTop;
  const savedTransform = layer.style.transform;
  const scale = Math.min(1, (width - 2) / box.offsetWidth);
  const tile = Math.max(1, Math.floor((height - 2) / scale));
  const lastScroll = scroll.scrollHeight - scroll.clientHeight;
  let checkedThrough = 0;
  try {
    for (let scrollTop = 0; ; scrollTop = Math.min(lastScroll, scrollTop + scroll.clientHeight)) {
      scroll.scrollTop = scrollTop;
      renderer.setStyle(layer, {
        transform: `translate(${1 - box.offsetLeft * scale}px, ${1 - box.offsetTop * scale}px) scale(${scale})`,
      });
      leaves.clear();
      walker.currentNode = site;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const source = node.parentElement;
        const raw = node.textContent ?? '';
        const text = raw.trim();
        if (!source || !text || source.closest(`style, script, svg, ${MEDIA_PLACEHOLDER}`)) continue;
        const section = source.closest<HTMLElement>('[data-section-id]');
        if (!section?.dataset['sectionId'] || !hasOpacity(source, section)) continue;
        const style = styleOf(source);
        if (style.visibility !== 'visible' || !solidColor(style.color)) continue;
        range.setStart(node, raw.length - raw.trimStart().length);
        range.setEnd(node, raw.trimEnd().length);
        const rects = Array.from(range.getClientRects()).filter(({ width, height }) => width >= 2 && height >= 2);
        if (!rects.length) continue;
        if (clipperOf(source, rects)) {
          const shortText = text.replace(/\s+/gu, ' ').slice(0, 100);
          found.set(JSON.stringify([section.dataset['sectionId'], shortText, 'cut']), {
            sectionId: section.dataset['sectionId'],
            device,
            text: shortText,
            cut: true,
          });
        }
        const texts = leaves.get(source) ?? [];
        texts.push({ sectionId: section.dataset['sectionId'], text: text.replace(/\s+/gu, ' ').slice(0, 100), rects });
        leaves.set(source, texts);
      }

      for (let top = checkedThrough - scrollTop; top < scroll.clientHeight; top += tile) {
        const dy = top * scale;
        renderer.setStyle(layer, {
          transform: `translate(${1 - box.offsetLeft * scale}px, ${1 - box.offsetTop * scale - dy}px) scale(${scale})`,
        });
        for (const [source, texts] of leaves) {
          for (const { sectionId, text, rects } of texts) {
            for (const rect of rects) {
              const y = rect.top + rect.height / 2 - dy;
              if (y < 1 || y >= 1 + Math.min(tile, scroll.clientHeight - top) * scale) continue;
              let previous: Element | undefined;
              for (const fraction of SAMPLE_X) {
                const x = rect.left + rect.width * fraction;
                const stack = doc.elementsFromPoint(x, y);
                const sourceIndex = stack.indexOf(source);
                const blocker = stack.slice(0, Math.max(0, sourceIndex)).find((candidate) => {
                  if (candidate.contains(source) || !site.contains(candidate)) return false;
                  const placeholder = candidate.closest(MEDIA_PLACEHOLDER);
                  if (placeholder && placeholder !== candidate) return false;
                  if (!hasOpacity(candidate, site)) return false;
                  const style = styleOf(candidate);
                  if (
                    solidColor(style.backgroundColor) ||
                    (placeholder === candidate && style.backgroundImage !== 'none')
                  ) {
                    return true;
                  }
                  if (
                    candidate instanceof HTMLImageElement &&
                    candidate.complete &&
                    candidate.naturalWidth &&
                    candidate.src.startsWith('data:image/jpeg;')
                  )
                    return true;

                  return leaves
                    .get(candidate)
                    ?.some(({ rects }) =>
                      rects.some(
                        (bounds) =>
                          x > bounds.left && x < bounds.right && y + dy > bounds.top && y + dy < bounds.bottom,
                      ),
                    );
                });
                if (blocker && previous === blocker) {
                  const cover = coverNameOf(blocker, source);
                  found.set(JSON.stringify([sectionId, text, cover]), { sectionId, device, text, cover });
                  break;
                }
                previous = blocker;
              }
            }
          }
        }
      }
      checkedThrough = scrollTop + scroll.clientHeight;
      if (scrollTop >= lastScroll) break;
    }
  } finally {
    renderer.setStyle(layer, { transform: savedTransform });
    scroll.scrollTop = savedScroll;
  }

  return [...found.values()];
};
/* eslint-enable ethlete/no-dom-query */
