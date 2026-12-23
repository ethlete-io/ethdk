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
import { headingFontOf, siteStyleOf } from './direction-theme';
import { Direction } from './studio-bridge';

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
        <span [style.font-family]="headingFont()" class="text-xl font-bold text-et-tone-text">{{
          direction().sample.brand
        }}</span>
        <div class="ml-auto flex items-center gap-(--space-5)">
          @for (label of direction().sample.nav; track label) {
            <span class="text-sm text-et-surface-text-muted">{{ label }}</span>
          }
        </div>
      </div>
      <div class="flex max-w-2xl flex-col items-start gap-(--space-3)" etSiteSection="Kopfbereich">
        <span
          [style.font-family]="headingFont()"
          class="text-[4.4rem] leading-[1.1] font-bold"
          etSiteSection="Überschrift"
          >{{ direction().sample.headline }}</span
        >
        <span class="text-lg text-et-surface-text-muted" etSiteSection="Unterzeile">{{
          direction().sample.subline
        }}</span>
        <button class="mt-2" et-button type="button" tabindex="-1" etSiteSection="Button">
          {{ direction().sample.button }}
        </button>
      </div>
      <div class="mt-auto grid grid-cols-3 gap-(--space-4)" etSiteSection="Karten">
        @for (card of direction().sample.cards; track $index) {
          <div
            class="flex flex-col gap-(--space-1) rounded-(--et-radius-lg) border border-et-surface-border bg-et-surface-next-background p-(--space-4)"
          >
            <span [style.font-family]="headingFont()" class="text-lg font-semibold">{{ card.title }}</span>
            <span class="text-sm text-et-surface-text-muted">{{ card.text }}</span>
          </div>
        }
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, SiteSectionDirective],
  host: { class: 'flex flex-col' },
})
export class DirectionSiteComponent {
  public direction = input.required<Direction>();
  private sections = viewChildren(SiteSectionDirective);

  protected themeStyle = computed(() =>
    siteStyleOf(this.direction(), { palette: null, typography: null, spacing: null }),
  );
  protected headingFont = computed(() => headingFontOf(this.direction()));

  /** The innermost marked section of the sample site under a viewport point, e.g. "Überschrift". */
  public sectionAt(point: { x: number; y: number }) {
    return sectionNameAt(this.sections(), point);
  }
}
