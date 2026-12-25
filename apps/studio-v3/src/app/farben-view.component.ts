import { Component, computed, input, viewChildren, ViewEncapsulation } from '@angular/core';
import { CardComponent } from '@ethlete/components';
import { sectionNameAt, SiteSectionDirective } from './site-section.directive';
import { completeColorsOf, drawnMaterialOf, materialVarsOf, siteStyleOf, toneStyleOf } from './direction-theme';
import { farbenThemesOf } from './farben-themes';
import { FoundationView } from './canvas-layout';
import { Direction, Pairing, PaletteColors } from './studio-state';

type Role = Exclude<keyof PaletteColors, 'material' | 'themes'>;

const FILLS: readonly { role: Role; name: string; class: string }[] = [
  { role: 'primary', name: 'Primär', class: 'col-span-3 h-64' },
  { role: 'accent', name: 'Akzent', class: 'col-span-3 h-64' },
  { role: 'success', name: 'Erfolg', class: 'col-span-2 h-36' },
  { role: 'warning', name: 'Hinweis', class: 'col-span-2 h-36' },
  { role: 'danger', name: 'Fehler', class: 'col-span-2 h-36' },
];

@Component({
  selector: 'et-farben-view',
  template: `
    @if (themes(); as preview) {
      <div
        [style]="preview.ground"
        class="flex flex-1 flex-col gap-6 bg-(--et-surface-background) p-6 text-2xl text-(--et-surface-text)"
      >
        @if (preview.surfaces.length) {
          <section class="grid gap-3">
            <h2 class="m-0 text-3xl font-semibold">Flächen</h2>
            <div class="grid grid-cols-3 gap-3">
              @for (surface of preview.surfaces; track surface.name) {
                <et-card [style]="surface.style" [etSiteSection]="surface.label" class="min-w-0 gap-2 p-4 text-2xl">
                  <h3 class="m-0 text-2xl font-semibold break-words">{{ surface.label }}</h3>
                  <span>Text</span>
                  <span class="text-(--et-surface-text-muted)">Gedämpft</span>
                  <div class="flex flex-wrap gap-x-4 gap-y-2">
                    <span class="flex items-center gap-2">
                      <span class="size-6 bg-(--et-surface-border)" aria-hidden="true"></span>
                      Rand
                    </span>
                    @if (surface.tint; as tint) {
                      <span class="flex items-center gap-2">
                        <span [style.background-color]="tint" class="size-6" aria-hidden="true"></span>
                        Tönung
                      </span>
                    }
                  </div>
                </et-card>
              }
            </div>
          </section>
        }
        @if (preview.colors.length) {
          <section class="grid gap-3">
            <h2 class="m-0 text-3xl font-semibold">Farben</h2>
            <div class="grid grid-cols-5 gap-3 text-(--et-surface-text-muted)">
              @for (state of preview.states; track state.key) {
                <span>{{ state.label }}</span>
              }
            </div>
            @for (color of preview.colors; track color.name) {
              <section [etSiteSection]="color.label" class="grid gap-1">
                <h3 class="m-0 text-2xl font-semibold break-words">{{ color.label }}</h3>
                <div class="grid grid-cols-5 gap-3">
                  @for (state of color.states; track state.key) {
                    <span
                      [style.background-color]="state.fill"
                      [style.color]="state.text"
                      [style.outline-color]="state.ring"
                      [class.outline-2]="state.ring"
                      [class.opacity-(--et-button-disabled-opacity)]="state.key === 'disabled'"
                      class="px-3 py-2 outline-offset-3"
                      >Text</span
                    >
                  }
                </div>
              </section>
            }
          </section>
        }
        <section [class.invisible]="!material()" class="grid gap-3">
          <h2 class="m-0 text-3xl font-semibold">Material</h2>
          <div class="relative grid auto-cols-fr grid-flow-col p-4">
            @for (color of preview.colors; track color.name) {
              <span [style.background-color]="color.states[0]?.fill" class="h-24" aria-hidden="true"></span>
            }
            @if (material(); as panel) {
              <div [style]="panel.style" class="absolute inset-x-12 inset-y-6 border p-3" etSiteSection="Material">
                {{ panel.values }}
              </div>
            }
          </div>
        </section>
      </div>
    } @else {
      @let colors = shown();
      <div
        [style]="groundStyle()"
        [style.background-color]="colors.background"
        [style.color]="colors.text"
        class="flex flex-1 flex-col gap-6 p-6"
        etSiteSection="Hintergrund"
      >
        <div class="grid grid-cols-2 gap-6">
          <div class="flex flex-col justify-between gap-4 py-2">
            <div class="flex items-baseline justify-between gap-3">
              <span class="text-2xl font-semibold">Hintergrund</span>
              <span class="text-2xl">{{ colors.background }}</span>
            </div>
            <div class="flex flex-col gap-2">
              <div class="flex items-baseline justify-between gap-3" etSiteSection="Text">
                <span class="text-2xl font-semibold">Text</span>
                <span class="text-2xl">{{ colors.text }}</span>
              </div>
              @if (colors.textMuted; as muted) {
                <div
                  [style.color]="muted"
                  class="flex items-baseline justify-between gap-3"
                  etSiteSection="Gedämpfter Text"
                >
                  <span class="text-2xl">Gedämpft</span>
                  <span class="text-2xl">{{ muted }}</span>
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
                <span class="text-2xl">{{ surface }}</span>
              </div>
              <div class="flex items-baseline justify-between gap-3" etSiteSection="Text">
                <span class="text-2xl font-semibold">Text</span>
              </div>
              @if (colors.textMuted; as muted) {
                <div [style.color]="muted" etSiteSection="Gedämpfter Text">
                  <span class="text-2xl">Gedämpft</span>
                </div>
              }
              <div class="flex flex-col gap-2" etSiteSection="Rahmen">
                <div [style.background-color]="colors.border" class="h-3 rounded-full"></div>
                <div class="flex items-baseline justify-between gap-3">
                  <span class="text-2xl font-semibold">Rahmen</span>
                  <span class="text-2xl">{{ colors.border }}</span>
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
              <span class="text-2xl font-semibold">{{ fill.name }}</span>
              <span class="text-2xl">{{ fill.value }}</span>
            </div>
          }
          @if (material(); as panel) {
            <div
              [style]="panel.style"
              class="absolute top-4 left-1/2 flex w-120 -translate-x-1/2 flex-col gap-1 rounded-xl border p-4"
              etSiteSection="Material"
            >
              <span class="text-2xl font-semibold">Material</span>
              <span class="text-2xl">{{ panel.values }}</span>
            </div>
          }
        </div>
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [CardComponent, SiteSectionDirective],
  host: { class: 'flex flex-col' },
})
export class FarbenViewComponent {
  public view = input.required<FoundationView>();
  public direction = input.required<Direction>();
  public palette = input<PaletteColors | null>(null);
  public typography = input<Pairing | null>(null);
  private sections = viewChildren(SiteSectionDirective);

  protected themes = computed(() => {
    const themes = this.palette()?.themes;

    return themes ? farbenThemesOf(themes) : null;
  });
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
    const material = drawnMaterialOf(palette);
    if (!palette || !material) return null;
    const colors = completeColorsOf(this.direction(), palette);
    const vars = materialVarsOf(colors);

    return {
      style: {
        'background-color': vars['--material-surface'],
        'border-color': vars['--material-edge'],
        'backdrop-filter': `blur(${vars['--material-blur']})`,
        color: colors.text,
      },
      values: `Deckkraft ${Math.round(material.alpha * 100)} % · Unschärfe ${material.blur} px · Kante ${Math.round(material.edge * 100)} %`,
    };
  });

  public sectionAt(point: { x: number; y: number }) {
    return sectionNameAt(this.sections(), point);
  }
}
