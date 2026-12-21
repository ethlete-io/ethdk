/* eslint-disable ethlete/no-dom-query -- a free page's sections are the agent's own markup; no Angular query sees its data-section elements */
import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { injectRenderer } from '@ethlete/core';
import { innermostPartOf, observeBorderBoxes } from '../app/canvas-layout';
import { fontStackOf, headingFontOf, siteStyleOf } from '../app/direction-theme';
import { sectionLabelOf } from '../app/explorer-tree';
import { freePageAtViewportOf, freePageCssOf, freePageWithAssetUrlsOf } from '../app/free-page';
import { FreeNode, freePageNodesOf } from '../app/free-section';
import { FreeSectionComponent } from '../app/free-section.component';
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
import { LocalRect } from './free-page-frame';
import { freeSectionDomOf } from './free-section-dom';

/** The screen height a free page's `vh` lengths resolve against, per frame device. */
export const FREE_PAGE_VIEWPORT_H = { desktop: 800, phone: 844 } as const;

const FREE_ROOT_ATTRIBUTE = 'data-free-root';
const FREE_BODY_ATTRIBUTE = 'data-free-body';

const styleTextOf = (style: Readonly<Record<string, string>>) =>
  Object.entries(style)
    .map(([name, value]) => name + ': ' + value + ';')
    .join(' ');

const attributesOf = (element: Element | null, own: [string, string][]): [string, string][] => [
  ...[...(element?.attributes ?? [])]
    .filter(({ name }) => !/^on/iu.test(name) && name !== 'style')
    .map(({ name, value }): [string, string] => [name, value]),
  ...own,
];

let freePages = 0;

const IN_FLOW_ATTRIBUTE = 'data-studio-in-flow';

const isFixed = (element: Element) => getComputedStyle(element).position === 'fixed';

/** A free page in a canvas frame, rendered live in the canvas document: its own elements as written, its `studio-part`s as SDK components, scripts off. */
@Component({
  selector: 'et-free-page-site',
  template: `
    <et-free-section
      [class.pointer-events-none]="!operating()"
      [nodes]="nodes()"
      [css]="css()"
      [sectionScope]="SCOPE"
      [parts]="parts()"
      [icons]="icons()"
      [logoUrl]="logoUrl()"
      [images]="images()"
      [dataSets]="dataSets()"
      [brand]="direction().sample.brand"
      [headingFont]="headingFont()"
      [headingWeight]="headingWeight()"
      data-free-page
    />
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
  imports: [FreeSectionComponent],
  host: { class: 'relative block', '[attr.data-ready]': 'ready() || null' },
})
export class FreePageSiteComponent {
  private renderer = injectRenderer();
  private document = inject(DOCUMENT);
  private injector = inject(Injector);
  private hostRef = inject<ElementRef<HTMLElement>>(ElementRef);
  public page = input.required<StartPage>();
  public direction = input.required<Direction>();
  public palette = input<PaletteColors | null>(null);
  public typography = input<Pairing | null>(null);
  public spacing = input<SpacingScale | null>(null);
  public marked = input<string | null>(null);
  public assetUrls = input<Readonly<Record<string, string>>>({});
  public parts = input<readonly PartRecord[]>([]);
  public icons = input<SiteIcons | null>(null);
  public logo = input<string | null>(null);
  public images = input<Readonly<Record<string, string>>>({});
  public dataSets = input<readonly ProductDataSet[]>([]);
  public device = input<'desktop' | 'phone'>('desktop');
  public width = input.required<number>();
  public operating = input(false);
  public fit = input(false);

  private section = viewChild.required(FreeSectionComponent);
  private host = this.hostRef.nativeElement;
  public readonly sectionDom = freeSectionDomOf(this.host, () => this.page().sections.map(({ id }) => id));
  protected readonly SCOPE = `free-page-${++freePages}`;
  protected ready = signal(false);
  private layoutCount = signal(0);
  private viewportH = computed(() => (this.fit() ? 0 : FREE_PAGE_VIEWPORT_H[this.device()]));
  private files = computed(() =>
    freePageAtViewportOf(freePageWithAssetUrlsOf(this.page().free ?? { html: '', css: '' }, this.assetUrls()), {
      width: this.width(),
      height: this.viewportH(),
    }),
  );
  protected css = computed(() =>
    freePageCssOf(this.files().css, {
      scope: `[data-studio-section=${JSON.stringify(this.SCOPE)}]`,
      suffix: this.SCOPE,
      viewport: { width: this.width(), height: FREE_PAGE_VIEWPORT_H[this.device()] },
    }),
  );
  protected nodes = computed((): FreeNode[] => {
    const doc = new DOMParser().parseFromString(this.files().html, 'text/html');
    const style = `${styleTextOf(
      siteStyleOf(this.direction(), {
        palette: this.palette(),
        typography: this.typography(),
        spacing: this.spacing(),
      }),
    )} min-height: ${this.viewportH()}px;`;

    return [
      {
        kind: 'raw',
        tag: 'div',
        namespace: null,
        attributes: attributesOf(doc.documentElement, [
          [FREE_ROOT_ATTRIBUTE, ''],
          ['style', style],
        ]),
        children: [
          {
            kind: 'raw',
            tag: 'div',
            namespace: null,
            attributes: attributesOf(doc.body, [[FREE_BODY_ATTRIBUTE, '']]),
            children: freePageNodesOf(doc.body, (message) => console.error(`Seite: ${message}`)),
          },
        ],
      },
    ];
  });
  protected logoUrl = computed(() => {
    const svg = this.logo();

    return svg ? `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` : null;
  });
  protected headingFont = computed(() => {
    const heading = this.typography()?.heading;

    return heading ? fontStackOf(heading) : headingFontOf(this.direction());
  });
  protected headingWeight = computed(() => this.typography()?.heading.weight ?? null);
  protected markedRect = computed((): LocalRect | null => {
    this.layoutCount();

    return this.sectionDom.markedRectOf(this.marked());
  });

  public constructor() {
    const stopObserving = observeBorderBoxes([this.host], () => this.layoutCount.update((count) => count + 1));
    const unlisten = [
      this.renderer.listen(this.host, 'click', (event) => {
        const target = event.target as Partial<Element> | null;
        if (target?.closest?.('a[href], form')) event.preventDefault();
      }),
      this.renderer.listen(this.host, 'submit', (event) => event.preventDefault()),
    ];
    afterNextRender(() => {
      const scroller = this.host.closest<HTMLElement>('[data-frame-scroll]');
      if (scroller) {
        // eslint-disable-next-line ethlete/prefer-scroll-state -- only a count bump: a fixed section moves against the site when its frame scrolls, so its outline is measured again
        unlisten.push(this.renderer.listen(scroller, 'scroll', () => this.layoutCount.update((count) => count + 1)));
      }
    });
    inject(DestroyRef).onDestroy(() => {
      stopObserving();
      for (const stop of unlisten) stop();
    });

    effect(() => {
      this.nodes();
      this.css();
      untracked(() => {
        this.ready.set(false);
        afterNextRender(
          {
            write: () => this.layFixedInFlow(),
            read: () => {
              void this.document.fonts.ready.then(() => this.ready.set(true));
            },
          },
          { injector: this.injector },
        );
      });
    });
  }

  /** The name of the page section under a canvas point. */
  public sectionAt(point: { x: number; y: number }) {
    const id = this.sectionDom.sectionIdAt(point);
    const section = id ? this.page().sections.find((candidate) => candidate.id === id) : undefined;

    return section ? sectionLabelOf(this.page(), section) : null;
  }

  /** The part under a canvas point, the innermost one: a button in a card beats the card. */
  public partIdAt(point: { x: number; y: number }) {
    return innermostPartOf(
      this.section()
        .partHosts()
        .map((part) => ({ partId: part.partId(), rect: part.rect() })),
      point,
    );
  }

  private layFixedInFlow() {
    const body = this.host.querySelector('[data-free-body]');
    if (!body) return;
    for (const element of body.querySelectorAll<HTMLElement>(`[${IN_FLOW_ATTRIBUTE}]`))
      this.renderer.removeAttribute(element, IN_FLOW_ATTRIBUTE);
    if (!this.fit()) return;
    for (const element of [...body.querySelectorAll<HTMLElement>('*')].filter(isFixed)) {
      this.renderer.setAttribute(element, IN_FLOW_ATTRIBUTE, '');
    }
  }
}
