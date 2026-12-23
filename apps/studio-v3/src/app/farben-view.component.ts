import { Component, computed, input, viewChildren, ViewEncapsulation } from '@angular/core';
import { sectionNameAt, SiteSectionDirective } from './direction-site.component';
import { materialVarsOf, siteStyleOf, toneStyleOf } from './direction-theme';
import { FoundationView } from './canvas-layout';
import { Direction, Pairing, PaletteColors } from './studio-bridge';

type Role = Exclude<keyof PaletteColors, 'material'>;

const FILLS: readonly { role: Role; name: string; class: string }[] = [
  { role: 'primary', name: 'Primär', class: 'col-span-3 h-56' },
  { role: 'accent', name: 'Akzent', class: 'col-span-3 h-56' },
  { role: 'success', name: 'Erfolg', class: 'col-span-2 h-36' },
  { role: 'warning', name: 'Hinweis', class: 'col-span-2 h-36' },
  { role: 'danger', name: 'Fehler', class: 'col-span-2 h-36' },
];

@Component({
  selector: 'et-farben-view',
  template: `
    @let colors = shown();
    <div [style]="groundStyle()" class="flex flex-1 flex-col bg-et-surface-background p-6 text-et-surface-text">
      <div
        [style.background-color]="colors.background"
        [style.color]="colors.text"
        class="flex flex-1 flex-col gap-6 rounded-2xl p-6"
        etSiteSection="Hintergrund"
      >
        <div class="grid grid-cols-2 gap-6">
          <div class="flex flex-col justify-between gap-4 py-2">
            <div class="flex items-baseline justify-between gap-3">
              <span class="text-2xl font-semibold">Hintergrund</span>
              <span class="text-lg">{{ colors.background }}</span>
            </div>
            <div class="flex flex-col gap-2">
              <div class="flex items-baseline justify-between gap-3" etSiteSection="Text">
                <span class="text-4xl font-semibold">Text</span>
                <span class="text-lg">{{ colors.text }}</span>
              </div>
              @if (colors.textMuted; as muted) {
                <div
                  [style.color]="muted"
                  class="flex items-baseline justify-between gap-3"
                  etSiteSection="Gedämpfter Text"
                >
                  <span class="text-3xl">Gedämpft</span>
                  <span class="text-lg">{{ muted }}</span>
                </div>
              }
            </div>
          </div>
          @if (colors.surface; as surface) {
            <div
              [style.background-color]="surface"
              [style.border-color]="colors.border"
              class="flex flex-col gap-3 rounded-xl border-4 p-5"
              etSiteSection="Fläche"
            >
              <div class="flex items-baseline justify-between gap-3">
                <span class="text-2xl font-semibold">Fläche</span>
                <span class="text-lg">{{ surface }}</span>
              </div>
              <div class="flex items-baseline justify-between gap-3" etSiteSection="Text">
                <span class="text-4xl font-semibold">Text</span>
              </div>
              @if (colors.textMuted; as muted) {
                <div [style.color]="muted" etSiteSection="Gedämpfter Text">
                  <span class="text-3xl">Gedämpft</span>
                </div>
              }
              <div class="flex flex-col gap-2" etSiteSection="Rahmen">
                <div [style.background-color]="colors.border" class="h-3 rounded-full"></div>
                <div class="flex items-baseline justify-between gap-3">
                  <span class="text-2xl font-semibold">Rahmen</span>
                  <span class="text-lg">{{ colors.border }}</span>
                </div>
              </div>
            </div>
          }
        </div>
        <div [class.flex-1]="!shown().surface" class="relative grid grid-cols-6 gap-4">
          @for (fill of fills(); track fill.role) {
            <div
              [style]="fill.style"
              [class]="fill.class"
              [etSiteSection]="fill.name"
              class="flex flex-col justify-end rounded-xl bg-(--et-tone-fill-rest) p-4 text-(--et-tone-on-fill-rest)"
            >
              <span class="text-3xl font-semibold">{{ fill.name }}</span>
              <span class="text-lg">{{ fill.value }}</span>
            </div>
          }
          @if (material(); as panel) {
            <div
              [style]="panel.style"
              class="absolute top-4 left-1/2 flex w-120 -translate-x-1/2 flex-col gap-1 rounded-xl border p-4"
              etSiteSection="Material"
            >
              <span class="text-2xl font-semibold">Material</span>
              <span class="text-lg">{{ panel.values }}</span>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SiteSectionDirective],
  host: { class: 'flex flex-col' },
})
export class FarbenViewComponent {
  public view = input.required<FoundationView>();
  public direction = input.required<Direction>();
  public palette = input<PaletteColors | null>(null);
  public typography = input<Pairing | null>(null);
  private sections = viewChildren(SiteSectionDirective);

  protected shown = computed<Partial<PaletteColors>>(() => this.palette() ?? this.direction().colors);
  protected groundStyle = computed(() =>
    siteStyleOf(this.direction(), { palette: this.view().ground, typography: this.typography(), spacing: null }),
  );
  protected fills = computed(() =>
    FILLS.flatMap((fill) => {
      const value = this.shown()[fill.role];

      if (!value) return [];

      return [{ ...fill, value, class: this.shown().surface ? fill.class : 'col-span-6', style: toneStyleOf(value) }];
    }),
  );
  protected material = computed(() => {
    const palette = this.palette();
    const material = palette?.material;
    if (!palette || !material) return null;
    const vars = materialVarsOf(palette);

    return {
      style: {
        'background-color': vars['--material-surface'],
        'border-color': vars['--material-edge'],
        'backdrop-filter': `blur(${vars['--material-blur']})`,
        color: palette.text,
      },
      values: `Deckkraft ${Math.round(material.alpha * 100)} % · Unschärfe ${material.blur} px · Kante ${Math.round(material.edge * 100)} %`,
    };
  });

  public sectionAt(point: { x: number; y: number }) {
    return sectionNameAt(this.sections(), point);
  }
}
