import { Component, computed, inject, InjectionToken, input, Signal, ViewEncapsulation } from '@angular/core';
import { fontStackOf, headingFontOf } from '../app/direction-theme';
import { maskOf } from '../app/direction-site.component';
import { Direction, Pairing, SiteIcons } from '../app/studio-bridge';

type StudioBrand = {
  readonly icons: Signal<SiteIcons | null>;
  readonly logoUrl: Signal<string | null>;
  readonly name: Signal<string>;
  readonly headingFont: Signal<string | null>;
  readonly headingWeight: Signal<number | null>;
};

export const STUDIO_BRAND = new InjectionToken<StudioBrand>('STUDIO_BRAND');

const injectStudioBrand = () => inject(STUDIO_BRAND, { optional: true });

/** `<studio-icon name="…">`: the product's adopted icon `name` as a mask in the current text colour. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- the free page markup names this element
  selector: 'studio-icon',
  template: '',
  encapsulation: ViewEncapsulation.None,
  host: { '[style]': 'mask()' },
  styles: `
    :where(studio-icon) {
      display: inline-block;
      flex-shrink: 0;
      width: var(--studio-icon-size, 1.2em);
      height: var(--studio-icon-size, 1.2em);
      background-color: currentColor;
    }
  `,
})
export class StudioIconComponent {
  private brand = injectStudioBrand();
  public name = input.required<string>();
  protected mask = computed(() => maskOf(this.brand?.icons()?.svgs[this.name()]));
}

/** `<studio-logo>`: the product's adopted logo, or the brand name in the heading face while none is adopted. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- the free page markup names this element
  selector: 'studio-logo',
  template: `
    @if (brand?.logoUrl(); as url) {
      <img [src]="url" [alt]="brand?.name() ?? ''" />
    } @else {
      <span [style.font-family]="brand?.headingFont()" [style.font-weight]="brand?.headingWeight()">{{
        brand?.name()
      }}</span>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  styles: `
    :where(studio-logo) {
      display: inline-flex;
      align-items: center;
      height: calc(var(--spacing, 0.4rem) * 10);
    }
    :where(studio-logo > img) {
      height: 100%;
      width: auto;
      max-width: none;
    }
    :where(studio-logo > span) {
      font-size: var(--text-xl, 2rem);
      line-height: var(--text-xl--line-height, 1.4);
      font-weight: 700;
      color: var(--et-tone-text);
    }
  `,
})
export class StudioLogoComponent {
  protected brand = injectStudioBrand();
}

/** The brand a canvas site provides to its design: adopted icon SVGs, the logo as a URL, the brand name and the heading face. */
export const studioBrandOf = (frame: {
  direction: Signal<Direction>;
  typography: Signal<Pairing | null>;
  icons: Signal<SiteIcons | null>;
  logo: Signal<string | null>;
}): StudioBrand => ({
  icons: frame.icons,
  logoUrl: computed(() => {
    const svg = frame.logo();

    return svg ? `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` : null;
  }),
  name: computed(() => frame.direction().sample.brand),
  headingFont: computed(() => {
    const heading = frame.typography()?.heading;

    return heading ? fontStackOf(heading) : headingFontOf(frame.direction());
  }),
  headingWeight: computed(() => frame.typography()?.heading.weight ?? null),
});
