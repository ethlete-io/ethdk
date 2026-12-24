import { Component, computed, input, viewChildren, ViewEncapsulation } from '@angular/core';
import { sectionNameAt, SiteSectionDirective } from './direction-site.component';
import { siteStyleOf, toneStyleOf } from './direction-theme';
import { Direction, Pairing, PaletteColors, SpacingScale } from './studio-bridge';

const STEP_COUNT = 7;
const RADII = [
  { name: 'klein', token: '--et-radius-sm' },
  { name: 'mittel', token: '--et-radius-md' },
  { name: 'groß', token: '--et-radius-lg' },
];
const BOXES = [0, 1, 2];

const format = (px: number) => Math.round(px * 100) / 100 + ' px';

@Component({
  selector: 'et-abstaende-view',
  template: `
    <div
      [style]="style()"
      [style.background-color]="colors().background"
      [style.color]="colors().text"
      class="flex flex-1 flex-col gap-10 p-8"
    >
      <div class="flex flex-wrap items-end gap-6">
        @if (base(); as base) {
          <div class="flex flex-col items-center gap-2" etSiteSection="Basis">
            <div [style]="fill()" [style.width.px]="base.px" [style.height.px]="base.px" [class]="FILLED"></div>
            <span class="text-2xl font-semibold">Basis</span>
            <span class="text-2xl">{{ base.value }}</span>
          </div>
        }
        @for (step of steps(); track $index) {
          <div [etSiteSection]="'Stufe ' + ($index + 1)" class="flex flex-col items-center gap-2">
            <div [style]="fill()" [style.width.px]="step.px" [style.height.px]="step.px" [class]="FILLED"></div>
            <span class="text-2xl font-semibold">{{ $index + 1 }}</span>
            <span class="text-2xl">{{ step.value }}</span>
          </div>
        }
      </div>
      <div class="grid grid-cols-3 gap-8">
        @for (radius of radii(); track radius.name) {
          <div [etSiteSection]="'Radius ' + radius.name" class="flex flex-col gap-2">
            <div
              [style.border-radius]="radius.css"
              class="h-[18rem] border-4 border-(--et-surface-text) bg-(--et-surface-next-background)"
            ></div>
            <span class="text-2xl font-semibold">{{ radius.name }}</span>
            <span class="text-2xl">{{ radius.value }}</span>
          </div>
        }
      </div>
      <div [style]="spaced()" class="flex flex-col gap-2" etSiteSection="Anwendung">
        <div [style]="fill()" [class]="FILLED" class="flex gap-(--space-4) rounded-(--et-radius-lg) p-(--space-6)">
          @for (box of BOXES; track box) {
            <div class="h-[8rem] flex-1 rounded-(--et-radius-md) bg-(--et-surface-background)"></div>
          }
        </div>
        <div class="flex gap-8 text-2xl">
          <span>Innenabstand 6</span>
          <span>Lücke 4</span>
        </div>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SiteSectionDirective],
  host: { class: 'flex flex-col' },
})
export class AbstaendeViewComponent {
  public direction = input.required<Direction>();
  public palette = input<PaletteColors | null>(null);
  public typography = input<Pairing | null>(null);
  public spacing = input<SpacingScale | null>(null);
  private sections = viewChildren(SiteSectionDirective);

  protected readonly BOXES = BOXES;
  protected readonly FILLED = 'bg-(--et-tone-fill-rest)';
  protected colors = computed(() => this.palette() ?? this.direction().colors);
  protected style = computed(() => this.styleWith(null));
  protected spaced = computed(() => this.styleWith(this.spacing()));
  protected fill = computed(() => {
    const style = this.style();
    const readable = style['--et-tone-text-rest'] === style['--et-tone-fill-rest'];

    const { primary = this.direction().colors.primary, text = this.direction().colors.text } = this.colors();

    return toneStyleOf(readable ? primary : text);
  });
  protected base = computed(() => {
    const spacing = this.spacing();

    return spacing && { px: spacing.base, value: format(spacing.base) };
  });
  protected steps = computed(() =>
    Array.from({ length: this.spacing()?.steps.length ?? STEP_COUNT }, (_, index) => {
      const value = this.spaced()[`--space-${index + 1}`] ?? '0px';

      return { px: parseFloat(value), value: format(parseFloat(value)) };
    }),
  );
  protected radii = computed(() =>
    RADII.map(({ name, token }) => {
      const css = this.spaced()[token] ?? '0px';

      return { name, css, value: format(parseFloat(css)) };
    }),
  );

  public sectionAt(point: { x: number; y: number }) {
    return sectionNameAt(this.sections(), point);
  }

  private styleWith(spacing: SpacingScale | null) {
    return siteStyleOf(this.direction(), { palette: this.palette(), typography: this.typography(), spacing });
  }
}
