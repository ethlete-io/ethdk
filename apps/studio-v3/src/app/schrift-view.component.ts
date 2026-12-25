import { Component, computed, input, viewChildren, ViewEncapsulation } from '@angular/core';
import { sectionNameAt, SiteSectionDirective } from './site-section.directive';
import { fontStackOf, siteStyleOf, TYPE_SCALE } from './direction-theme';
import { Direction, Pairing, PaletteColors } from './studio-state';
import { facesOfDirection, TypeFaceComponent } from './type-face.component';

const GLYPHS = ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '0123456789', 'ÄÖÜ äöü ß'];
const STEPS = TYPE_SCALE.map(([step, rem]) => ({ step, px: rem * 10 }));

@Component({
  selector: 'et-schrift-view',
  template: `
    <div
      [style]="style()"
      [style.background-color]="colors().background"
      [style.color]="colors().text"
      class="flex flex-1 flex-col gap-4 p-6"
    >
      <div class="grid grid-cols-2 gap-8">
        @for (face of faces(); track face.role) {
          <et-type-face [face]="face" [lines]="GLYPHS" [etSiteSection]="face.role" />
        }
      </div>
      <div class="flex flex-col">
        @for (step of STEPS; track step.step) {
          <div
            [etSiteSection]="'Größe ' + step.step"
            class="grid grid-cols-2 items-center gap-8 border-t border-(--et-surface-border) py-3"
          >
            @for (face of faces(); track face.role; let first = $first) {
              <div class="flex min-w-0 items-center gap-4">
                @if (first) {
                  <span class="w-[10rem] shrink-0 text-2xl leading-tight">{{ step.step }}<br />{{ step.px }} px</span>
                }
                <span
                  [style.font-family]="face.family"
                  [style.font-weight]="face.weight"
                  [style.font-size.px]="step.px"
                  class="min-w-0 leading-tight wrap-anywhere"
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
  imports: [SiteSectionDirective, TypeFaceComponent],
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
    if (!typography) return facesOfDirection(this.direction());

    return [
      { role: 'Überschrift', face: typography.heading },
      { role: 'Text', face: typography.body },
    ].map(({ role, face }) => ({ role, name: face.font, family: fontStackOf(face), weight: face.weight }));
  });

  public sectionAt(point: { x: number; y: number }) {
    return sectionNameAt(this.sections(), point);
  }
}
