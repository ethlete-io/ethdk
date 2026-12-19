import { Component, computed, ElementRef, input, viewChildren, ViewEncapsulation } from '@angular/core';
import { sectionNameAt, SiteSectionDirective } from './direction-site.component';
import { fontStackOf, headingFontOf, siteStyleOf } from './direction-theme';
import { sectionLabelOf } from './explorer-tree';
import { innermostPartOf, rectHolds } from './canvas-layout';
import { FreeHeading, FreeNode, freeTreeOf, scopedCssOf } from './free-section';
import { FreeSectionComponent } from './free-section.component';
import {
  Direction,
  PageSection,
  Pairing,
  PaletteColors,
  PartRecord,
  ProductDataSet,
  SiteIcons,
  SpacingScale,
  StartPage,
} from './studio-bridge';

type SectionView = { id: string; name: string; nodes: readonly FreeNode[]; css: string; scope: string };

const sectionViewOf = ({
  name,
  section,
  scope,
  heading,
}: {
  name: string;
  section: PageSection;
  scope: string;
  heading: FreeHeading;
}): SectionView => {
  try {
    return {
      id: section.id,
      name,
      nodes: freeTreeOf(section.html),
      css: scopedCssOf(section.css, { scope: '[data-studio-section=' + JSON.stringify(scope) + ']', heading }),
      scope,
    };
  } catch {
    return { id: section.id, name, nodes: [], css: '', scope };
  }
};

let siteInstances = 0;

@Component({
  selector: 'et-page-site',
  template: `
    <div
      [style]="themeStyle()"
      class="et-color--inherited et-surface--direction @container flex flex-1 flex-col bg-et-surface-background text-et-surface-text"
    >
      @for (section of sections(); track section.id) {
        <div
          #sectionBox
          [class.outline-4]="section.id === marked()"
          [attr.data-section-id]="section.id"
          class="flex flex-col -outline-offset-4 outline-et-tone-brand-fill"
        >
          <et-free-section
            [etSiteSection]="section.name"
            [nodes]="section.nodes"
            [sectionScope]="section.scope"
            [css]="section.css"
            [parts]="parts()"
            [icons]="icons()"
            [logoUrl]="logoUrl()"
            [images]="images()"
            [dataSets]="dataSets()"
            [dataMarked]="section.id === marked()"
            [brand]="direction().sample.brand"
            [headingFont]="headingFont()"
            [headingWeight]="headingWeight()"
          />
        </div>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [FreeSectionComponent, SiteSectionDirective],
  host: { class: 'flex flex-col' },
})
export class PageSiteComponent {
  public page = input.required<StartPage>();
  public direction = input.required<Direction>();
  public palette = input<PaletteColors | null>(null);
  public typography = input<Pairing | null>(null);
  public spacing = input<SpacingScale | null>(null);
  public icons = input<SiteIcons | null>(null);
  public logo = input<string | null>(null);
  public marked = input<string | null>(null);
  public parts = input<readonly PartRecord[]>([]);
  public images = input<Readonly<Record<string, string>>>({});
  public dataSets = input<readonly ProductDataSet[]>([]);
  private siteSections = viewChildren(SiteSectionDirective);
  private freeSections = viewChildren(FreeSectionComponent);
  private sectionBoxes = viewChildren('sectionBox', { read: ElementRef<HTMLElement> });
  private readonly SITE_INSTANCE = 'site-' + ++siteInstances;

  protected themeStyle = computed(() =>
    siteStyleOf(this.direction(), {
      palette: this.palette(),
      typography: this.typography(),
      spacing: this.spacing(),
    }),
  );
  protected logoUrl = computed(() => {
    const svg = this.logo();

    return svg ? `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` : null;
  });
  protected headingFont = computed(() => {
    const heading = this.typography()?.heading;

    return heading ? fontStackOf(heading) : headingFontOf(this.direction());
  });
  protected headingWeight = computed(() => this.typography()?.heading.weight ?? null);
  protected sections = computed(() =>
    this.page().sections.map((section) =>
      sectionViewOf({
        name: sectionLabelOf(this.page(), section),
        section,
        scope: [this.SITE_INSTANCE, section.id].join('-'),
        heading: { font: this.headingFont(), weight: this.headingWeight() },
      }),
    ),
  );

  /** The part under a viewport point, the innermost one: a button in a card beats the card. */
  public partIdAt(point: { x: number; y: number }) {
    const hits = this.freeSections()
      .flatMap((section) => section.partHosts())
      .map((part) => ({ partId: part.partId(), rect: part.rect() }));

    return innermostPartOf(hits, point);
  }

  /** The name of the page section under a viewport point. */
  public sectionAt(point: { x: number; y: number }) {
    return sectionNameAt(this.siteSections(), point);
  }

  public sectionRectOf(id: string) {
    return this.sectionBoxes()
      .filter((ref) => ref.nativeElement.dataset['sectionId'] === id)
      .map((ref) => ref.nativeElement.getBoundingClientRect());
  }

  public sectionElements() {
    return this.sectionBoxes().map((ref) => ref.nativeElement);
  }

  public sectionTopsOf() {
    return Object.fromEntries(
      this.sectionBoxes().map((ref): [string, number] => [
        ref.nativeElement.dataset['sectionId'] ?? '',
        ref.nativeElement.getBoundingClientRect().top,
      ]),
    );
  }

  public sectionIdAt(point: { x: number; y: number }) {
    const box = this.sectionBoxes()
      .map((ref) => ref.nativeElement)
      .find((element) => {
        const rect = element.getBoundingClientRect();

        return rectHolds(rect, point);
      });

    return box?.dataset['sectionId'] ?? null;
  }
}
