import { Component, computed, input, viewChildren, ViewEncapsulation } from '@angular/core';
import { sectionNameAt, SiteSectionDirective } from './site-section.directive';
import { maskOf } from './svg-mask';
import { siteStyleOf } from './direction-theme';
import { FoundationView } from './canvas-layout';
import { Direction, Pairing, PaletteColors, SiteIcons } from './studio-bridge';

const SIZES = [16, 24, 40];
const COMPARED = ['arrow-right', 'mail', 'heart', 'star', 'user', 'search', 'calendar', 'home'];

@Component({
  selector: 'et-icons-view',
  template: `
    <div
      [style]="groundStyle()"
      [style.background-color]="colors().background"
      [style.color]="colors().text"
      class="flex flex-1 flex-col gap-8 p-8"
    >
      @if (view().set; as set) {
        <div class="flex items-baseline justify-between gap-4" etSiteSection="Iconset">
          <span class="text-2xl font-bold">{{ set.name }}</span>
          <span class="text-2xl">{{ set.style }}</span>
        </div>
      }
      <div class="flex flex-col gap-5" etSiteSection="Größen">
        @for (row of sizes(); track row.size) {
          <div [etSiteSection]="row.size + ' px'" class="flex items-center gap-4">
            <span class="w-28 shrink-0 text-2xl">{{ row.size }} px</span>
            <div class="grid flex-1 grid-cols-8 place-items-center">
              @for (icon of row.icons; track icon.name) {
                <span
                  [style]="icon.mask"
                  [style.width.px]="row.size"
                  [style.height.px]="row.size"
                  class="bg-current"
                ></span>
              }
            </div>
          </div>
        }
      </div>
      <div class="grid grid-cols-4 gap-x-3 gap-y-6" etSiteSection="Icons">
        @for (icon of tiles(); track icon.name) {
          <div [etSiteSection]="icon.name" class="flex min-w-0 flex-col items-center gap-2">
            <span [style]="icon.mask" class="size-16 bg-current"></span>
            <span class="max-w-full text-center text-2xl wrap-anywhere">{{ icon.name }}</span>
          </div>
        }
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SiteSectionDirective],
  host: { class: 'flex flex-col' },
})
export class IconsViewComponent {
  public view = input.required<FoundationView>();
  public direction = input.required<Direction>();
  public typography = input<Pairing | null>(null);
  public icons = input<SiteIcons | null>(null);
  private sections = viewChildren(SiteSectionDirective);

  protected colors = computed<Partial<PaletteColors>>(() => this.view().ground ?? this.direction().colors);
  protected groundStyle = computed(() =>
    siteStyleOf(this.direction(), {
      palette: this.view().ground,
      typography: this.typography(),
      spacing: null,
    }),
  );
  protected tiles = computed(() =>
    Object.entries(this.icons()?.svgs ?? {}).map(([name, svg]) => ({ name, mask: maskOf(svg) })),
  );
  protected sizes = computed(() => {
    const compared = COMPARED.flatMap((name) => this.tiles().filter((icon) => icon.name === name));

    return SIZES.map((size) => ({ size, icons: compared }));
  });

  public sectionAt(point: { x: number; y: number }) {
    return sectionNameAt(this.sections(), point);
  }
}
