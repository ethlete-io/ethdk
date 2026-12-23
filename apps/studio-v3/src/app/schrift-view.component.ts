import { Component, computed, input, viewChildren, ViewEncapsulation } from '@angular/core';
import { sectionNameAt, SiteSectionDirective } from './direction-site.component';
import { fontStackOf, headingFontOf, siteStyleOf, TYPE_SCALE } from './direction-theme';
import { Direction, Pairing, PaletteColors } from './studio-bridge';

const GLYPHS = ['ABCDEFGHIJKLM', 'NOPQRSTUVWXYZ', 'abcdefghijklm', 'nopqrstuvwxyz', '0123456789', 'ÄÖÜ äöü ß'];
const STEPS = TYPE_SCALE.map(([step, rem]) => ({ step, px: rem * 10 }));

@Component({
  selector: 'et-schrift-view',
  template: `
    <div
      [style]="style()"
      [style.background-color]="colors().background"
      [style.color]="colors().text"
      class="flex flex-1 flex-col gap-6 p-8"
    >
      <div class="grid grid-cols-2 gap-8">
        @for (face of faces(); track face.role) {
          <div [etSiteSection]="face.role" class="flex flex-col gap-3">
            <span class="text-[2rem] text-(--et-surface-text-muted)">{{ face.role }} · {{ face.weight }}</span>
            <div [style.font-family]="face.family" [style.font-weight]="face.weight" class="flex flex-col gap-3">
              <span class="text-[5.6rem] leading-tight">{{ face.name }}</span>
              <div class="flex flex-col text-[3.2rem] leading-snug">
                @for (line of GLYPHS; track line) {
                  <span>{{ line }}</span>
                }
              </div>
            </div>
          </div>
        }
      </div>
      <div class="flex flex-col">
        @for (step of STEPS; track step.step) {
          <div
            [etSiteSection]="'Größe ' + step.step"
            class="grid grid-cols-2 items-center gap-8 border-t border-(--et-surface-border) py-1"
          >
            @for (face of faces(); track face.role; let first = $first) {
              <div class="flex items-center gap-4">
                @if (first) {
                  <span class="w-[10rem] shrink-0 text-[2rem] leading-none">{{ step.step }}<br />{{ step.px }} px</span>
                }
                <span
                  [style.font-family]="face.family"
                  [style.font-weight]="face.weight"
                  [style.font-size.px]="step.px"
                  class="leading-tight whitespace-nowrap"
                  >Abcdefg 123</span
                >
              </div>
            }
          </div>
        }
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SiteSectionDirective],
  host: { class: 'flex flex-col' },
})
export class SchriftViewComponent {
  public direction = input.required<Direction>();
  public palette = input<PaletteColors | null>(null);
  public typography = input<Pairing | null>(null);
  private sections = viewChildren(SiteSectionDirective);

  protected readonly GLYPHS = GLYPHS;
  protected readonly STEPS = STEPS;
  protected colors = computed(() => this.palette() ?? this.direction().colors);
  protected style = computed(() =>
    siteStyleOf(this.direction(), { palette: this.palette(), typography: this.typography(), spacing: null }),
  );
  protected faces = computed(() => {
    const typography = this.typography();
    const { fonts } = this.direction();

    if (!typography) {
      return [
        { role: 'Überschrift', name: fonts.heading, family: headingFontOf(this.direction()), weight: 700 },
        { role: 'Text', name: fonts.body, family: this.style()['font-family'], weight: 400 },
      ];
    }

    return [
      { role: 'Überschrift', face: typography.heading },
      { role: 'Text', face: typography.body },
    ].map(({ role, face }) => ({ role, name: face.font, family: fontStackOf(face), weight: face.weight }));
  });

  public sectionAt(point: { x: number; y: number }) {
    return sectionNameAt(this.sections(), point);
  }
}
