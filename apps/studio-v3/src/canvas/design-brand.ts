import {
  booleanAttribute,
  Component,
  computed,
  inject,
  InjectionToken,
  input,
  Signal,
  ViewEncapsulation,
} from '@angular/core';
import { fontStackOf, headingFontOf } from '../app/direction-theme';
import { maskOf } from '../app/direction-site.component';
import { Direction, Pairing, SiteIcons } from '../app/studio-bridge';
import { sizedLogoOf } from './logo-url';

type StudioBrand = {
  readonly icons: Signal<SiteIcons | null>;
  readonly logoUrl: Signal<string | null>;
  readonly name: Signal<string>;
  readonly headingFont: Signal<string | null>;
  readonly headingWeight: Signal<number | null>;
};

export const STUDIO_BRAND = new InjectionToken<StudioBrand>('STUDIO_BRAND');

const injectStudioBrand = () => inject(STUDIO_BRAND, { optional: true });

/** `<studio-icon name="…">`: the product's adopted icon `name` as a mask in the current text colour; `partIcon` of the part around it swaps it, or with `none` hides it unless it is `iconOnly` there. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- the free page markup names this element
  selector: 'studio-icon',
  template: '',
  encapsulation: ViewEncapsulation.None,
  host: { '[style]': 'mask()', '[style.display]': "hidden() ? 'none' : null" },
})
export class StudioIconComponent {
  private brand = injectStudioBrand();
  public name = input.required<string>();
  public partIcon = input<string>();
  public iconOnly = input(false, { transform: booleanAttribute });
  protected hidden = computed(() => this.partIcon() === 'none' && !this.iconOnly());
  protected mask = computed(() => {
    const swap = this.partIcon();

    return maskOf(this.brand?.icons()?.svgs[swap && swap !== 'none' ? swap : this.name()]);
  });
}

/** `<studio-logo>`: the product's adopted logo, or the brand name in the heading face while none is adopted. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- the free page markup names this element
  selector: 'studio-logo',
  template: `
    @if (brand?.logoUrl(); as url) {
      <img [src]="url" [alt]="brand?.name() ?? ''" />
    } @else {
      <span>{{ brand?.name() }}</span>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    '[style.--studio-logo-font]': 'brand?.headingFont()',
    '[style.--studio-logo-weight]': 'brand?.headingWeight()',
  },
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

    return svg ? `data:image/svg+xml;utf8,${encodeURIComponent(sizedLogoOf(svg))}` : null;
  }),
  name: computed(() => frame.direction().sample.brand),
  headingFont: computed(() => {
    const heading = frame.typography()?.heading;

    return heading ? fontStackOf(heading) : headingFontOf(frame.direction());
  }),
  headingWeight: computed(() => frame.typography()?.heading.weight ?? null),
});
