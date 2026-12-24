import { Component, computed, input, viewChildren, ViewEncapsulation } from '@angular/core';
import { sectionNameAt, SiteSectionDirective } from './site-section.directive';
import { darkerOf, rgbOf, siteStyleOf, toneStyleOf } from './direction-theme';
import { logoDrawingFor } from './logo-drawing';
import { FoundationView } from './canvas-layout';
import { Direction, Pairing } from './studio-bridge';

const HEADER_HEIGHT_PX = 32;
const FAVICON_SIZES_PX = [32, 16];

@Component({
  selector: 'et-logo-view',
  template: `
    <div
      [style]="style()"
      class="et-color--inherited et-surface--direction flex flex-1 flex-col gap-6 bg-et-surface-background p-6 text-et-surface-text"
    >
      @if (url()) {
        <div class="flex gap-6">
          <div class="flex h-[20rem] min-w-0 flex-1 p-6" etSiteSection="Logo">
            <img [src]="pageUrl()" class="h-full w-full object-contain" alt="Logo" />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-4">
          @for (ground of grounds(); track ground.name) {
            <div
              [etSiteSection]="ground.name"
              [style.background-color]="ground.color"
              [style.color]="ground.ink"
              class="flex flex-col gap-2 rounded-xl border-2 border-et-surface-border p-4"
            >
              <span class="text-[3rem] font-semibold">{{ ground.name }}</span>
              <div class="flex h-[10rem] px-4 py-2">
                <img [src]="ground.src" class="h-full w-full object-contain" alt="Logo" />
              </div>
            </div>
          }
        </div>
        <div class="flex flex-wrap items-end gap-12">
          <div class="flex flex-col gap-3" etSiteSection="Kopfzeile">
            <img
              [src]="pageUrl()"
              [style.height.px]="HEADER_HEIGHT_PX"
              class="w-auto max-w-full self-start"
              alt="Logo"
            />
            <span class="text-[3rem] font-semibold">Kopfzeile {{ HEADER_HEIGHT_PX }} px</span>
          </div>
          @for (size of FAVICON_SIZES_PX; track size) {
            <div [etSiteSection]="'Favicon ' + size + ' px'" class="flex flex-col gap-3">
              <img
                [src]="smallUrl()"
                [style.width.px]="size"
                [style.height.px]="size"
                class="object-contain"
                alt="Logo"
              />
              <span class="text-[3rem] font-semibold">Favicon {{ size }} px</span>
            </div>
          }
        </div>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SiteSectionDirective],
  host: { class: 'flex flex-col' },
})
export class LogoViewComponent {
  public view = input.required<FoundationView>();
  public direction = input.required<Direction>();
  public typography = input<Pairing | null>(null);
  public logo = input<string | null>(null);
  private sections = viewChildren(SiteSectionDirective);

  protected readonly HEADER_HEIGHT_PX = HEADER_HEIGHT_PX;
  protected readonly FAVICON_SIZES_PX = FAVICON_SIZES_PX;
  protected style = computed(() =>
    siteStyleOf(this.direction(), { palette: this.view().ground, typography: this.typography(), spacing: null }),
  );
  protected url = computed(() => dataUrlOf(this.logo()));
  protected smallUrl = computed(() => dataUrlOf(this.view().drawings?.small) ?? this.url());
  private drawingOn = computed(() =>
    logoDrawingFor({ main: this.logo(), inverse: this.view().drawings?.inverse ?? null }),
  );
  protected grounds = computed(() => {
    const { background, primary, text } = { ...this.direction().colors, ...this.view().ground };
    const labelled = ({ name, color }: { name: string; color: string }) => ({
      name,
      color,
      ink: toneStyleOf(color)['--et-tone-on-fill-rest'],
      src: dataUrlOf(this.drawingOn()([rgbOf(color)])),
    });

    return [
      labelled({ name: 'Hintergrund', color: background }),
      {
        ...labelled({ name: 'Fläche', color: this.view().ground?.surface ?? background }),
        color: this.style()['--et-surface-next-background'],
        ink: text,
      },
      labelled({ name: 'Primär', color: primary }),
      labelled({ name: 'Dunkel', color: darkerOf(background, text) }),
    ];
  });

  protected pageUrl = computed(() => this.grounds()[0]?.src ?? this.url());

  public sectionAt(point: { x: number; y: number }) {
    return sectionNameAt(this.sections(), point);
  }
}

const dataUrlOf = (svg: string | null | undefined) =>
  svg ? `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` : null;
