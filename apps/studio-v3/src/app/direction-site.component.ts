import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { fontStackOf, headingFontOf, siteStyleOf, toneStyleOf } from './direction-theme';
import { Direction, Pairing, PaletteColors, SpacingScale } from './studio-bridge';

@Component({
  selector: 'et-direction-site',
  template: `
    <div
      [style]="themeStyle()"
      class="et-color--inherited et-surface--direction flex h-full flex-col gap-(--space-6) bg-et-surface-background px-(--space-7) py-(--space-6) text-et-surface-text"
    >
      <div class="flex items-center gap-(--space-5)">
        <span
          [style.font-family]="headingFont()"
          [style.font-weight]="headingWeight()"
          class="text-xl font-bold text-et-tone-text"
          >{{ direction().sample.brand }}</span
        >
        <span class="ml-auto text-sm text-et-surface-text-muted">Angebot</span>
        <span class="text-sm text-et-surface-text-muted">Über uns</span>
        <span class="text-sm text-et-surface-text-muted">Kontakt</span>
      </div>
      <div class="flex max-w-2xl flex-col items-start gap-(--space-3)">
        <span
          [style.font-family]="headingFont()"
          [style.font-weight]="headingWeight()"
          class="text-[4.4rem] leading-[1.1] font-bold"
          >{{ direction().sample.headline }}</span
        >
        <span class="text-lg text-et-surface-text-muted">{{ direction().sample.subline }}</span>
        <button class="pointer-events-none mt-2" et-button type="button" tabindex="-1">
          {{ direction().sample.button }}
        </button>
        @if (badges().length) {
          <div class="mt-2 flex gap-(--space-2)">
            @for (badge of badges(); track badge.label) {
              <span
                [style]="badge.style"
                class="rounded-full bg-(--et-tone-fill-rest) px-3 py-1 text-sm text-(--et-tone-on-fill-rest)"
                >{{ badge.label }}</span
              >
            }
          </div>
        }
      </div>
      <div class="mt-auto grid grid-cols-3 gap-(--space-4)">
        @for (card of direction().sample.cards; track $index) {
          <div
            class="flex flex-col gap-(--space-1) rounded-(--et-radius-lg) border border-et-surface-border bg-et-surface-next-background p-(--space-4)"
          >
            <span
              [style.font-family]="headingFont()"
              [style.font-weight]="headingWeight()"
              class="text-lg font-semibold"
              >{{ card.title }}</span
            >
            <span class="text-sm text-et-surface-text-muted">{{ card.text }}</span>
          </div>
        }
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
  host: { class: 'block h-full' },
})
export class DirectionSiteComponent {
  public direction = input.required<Direction>();
  public palette = input<PaletteColors | null>(null);
  public typography = input<Pairing | null>(null);
  public spacing = input<SpacingScale | null>(null);

  protected themeStyle = computed(() =>
    siteStyleOf(this.direction(), {
      palette: this.palette(),
      typography: this.typography(),
      spacing: this.spacing(),
    }),
  );
  protected badges = computed(() => {
    const palette = this.palette();
    if (!palette) return [];

    return [
      { label: 'Akzent', fill: palette.accent },
      { label: 'Erfolg', fill: palette.success },
      { label: 'Hinweis', fill: palette.warning },
      { label: 'Fehler', fill: palette.danger },
    ].map((badge) => ({ label: badge.label, style: toneStyleOf(badge.fill) }));
  });
  protected headingFont = computed(() => {
    const heading = this.typography()?.heading;

    return heading ? fontStackOf(heading) : headingFontOf(this.direction());
  });
  protected headingWeight = computed(() => this.typography()?.heading.weight ?? null);
}
