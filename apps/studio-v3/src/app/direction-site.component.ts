import {
  Component,
  computed,
  Directive,
  ElementRef,
  inject,
  input,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { fontStackOf, headingFontOf, siteStyleOf, toneStyleOf } from './direction-theme';
import { Direction, Pairing, PaletteColors, SiteIcons, SpacingScale } from './studio-bridge';

const NAV = [
  { label: 'Angebot', icon: 'bag' },
  { label: 'Über uns', icon: 'info' },
  { label: 'Kontakt', icon: 'mail' },
];

export const maskOf = (svg: string | undefined): Record<string, string> | null =>
  svg
    ? {
        'mask-image': `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`,
        'mask-size': 'contain',
        'mask-repeat': 'no-repeat',
        'mask-position': 'center',
      }
    : null;

@Directive({ selector: '[etSiteSection]' })
export class SiteSectionDirective {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  public name = input.required<string>({ alias: 'etSiteSection' });

  public contains(point: { x: number; y: number }) {
    const box = this.host.nativeElement.getBoundingClientRect();

    return point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;
  }
}

/** The innermost marked section under a viewport point, e.g. "Überschrift". */
export const sectionNameAt = (sections: readonly SiteSectionDirective[], point: { x: number; y: number }) =>
  sections
    .filter((section) => section.contains(point))
    .at(-1)
    ?.name() ?? null;

@Component({
  selector: 'et-direction-site',
  template: `
    <div
      [style]="themeStyle()"
      class="et-color--inherited et-surface--direction flex flex-1 flex-col gap-(--space-6) bg-et-surface-background px-(--space-7) py-(--space-6) text-et-surface-text"
    >
      <div class="flex items-center gap-(--space-5)" etSiteSection="Navigation">
        @if (logoUrl(); as url) {
          <img [src]="url" [alt]="direction().sample.brand" class="h-[3.2rem] w-auto" />
        } @else {
          <span
            [style.font-family]="headingFont()"
            [style.font-weight]="headingWeight()"
            class="text-xl font-bold text-et-tone-text"
            >{{ direction().sample.brand }}</span
          >
        }
        <div class="ml-auto flex items-center gap-(--space-5)">
          @for (item of nav(); track item.label) {
            <span class="flex items-center gap-[0.5em] text-sm text-et-surface-text-muted">
              @if (item.icon; as icon) {
                <span [style]="icon" class="size-[1.2em] shrink-0 bg-current"></span>
              }
              {{ item.label }}
            </span>
          }
        </div>
      </div>
      <div class="flex max-w-2xl flex-col items-start gap-(--space-3)" etSiteSection="Kopfbereich">
        <span
          [style.font-family]="headingFont()"
          [style.font-weight]="headingWeight()"
          class="text-[4.4rem] leading-[1.1] font-bold"
          etSiteSection="Überschrift"
          >{{ direction().sample.headline }}</span
        >
        <span class="text-lg text-et-surface-text-muted" etSiteSection="Unterzeile">{{
          direction().sample.subline
        }}</span>
        <button class="pointer-events-none mt-2" et-button type="button" tabindex="-1" etSiteSection="Button">
          {{ direction().sample.button }}
          @if (buttonIcon(); as icon) {
            <span [style]="icon" class="size-[1.2em] shrink-0 bg-current"></span>
          }
        </button>
        @if (badges().length) {
          <div class="mt-2 flex gap-(--space-2)" etSiteSection="Farbmarken">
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
      <div class="mt-auto grid grid-cols-3 gap-(--space-4)" etSiteSection="Karten">
        @for (card of direction().sample.cards; track $index) {
          <div
            class="flex flex-col gap-(--space-1) rounded-(--et-radius-lg) border border-et-surface-border bg-et-surface-next-background p-(--space-4)"
          >
            @if (cardIcons()[$index]; as icon) {
              <span [style]="icon" class="mb-(--space-2) size-[2.4rem] shrink-0 bg-current text-et-tone-text"></span>
            }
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
      @if (logoUrl(); as url) {
        <div
          class="flex justify-center border-t border-et-surface-border pt-(--space-7) pb-(--space-5)"
          etSiteSection="Logo"
        >
          <img [src]="url" [alt]="direction().sample.brand" class="h-[12rem] w-auto max-w-full" />
        </div>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, SiteSectionDirective],
  host: { class: 'flex flex-col' },
})
export class DirectionSiteComponent {
  public direction = input.required<Direction>();
  public palette = input<PaletteColors | null>(null);
  public typography = input<Pairing | null>(null);
  public spacing = input<SpacingScale | null>(null);
  public icons = input<SiteIcons | null>(null);
  public logo = input<string | null>(null);
  private sections = viewChildren(SiteSectionDirective);

  protected themeStyle = computed(() =>
    siteStyleOf(this.direction(), {
      palette: this.palette(),
      typography: this.typography(),
      spacing: this.spacing(),
    }),
  );
  protected nav = computed(() =>
    NAV.map((item) => ({ label: item.label, icon: maskOf(this.icons()?.svgs[item.icon]) })),
  );
  protected logoUrl = computed(() => {
    const svg = this.logo();

    return svg ? `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` : null;
  });
  protected buttonIcon = computed(() => maskOf(this.icons()?.svgs['arrow-right']));
  protected cardIcons = computed(() => {
    const icons = this.icons();

    return icons ? icons.cardIcons.map((name) => maskOf(icons.svgs[name])) : [];
  });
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

  /** The innermost marked section of the sample site under a viewport point, e.g. "Überschrift". */
  public sectionAt(point: { x: number; y: number }) {
    return sectionNameAt(this.sections(), point);
  }
}
