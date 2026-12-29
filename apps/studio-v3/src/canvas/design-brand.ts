import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  InjectionToken,
  input,
  Signal,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { fontStackOf, headingFontOf } from '../app/direction-theme';
import { logoDrawingFor } from '../app/logo-drawing';
import { maskOf } from '../app/svg-mask';
import { Direction, Pairing, SiteIcons } from '../app/studio-state';
import { groundsUnder } from './logo-ground';
import { sizedLogoOf } from './logo-url';

type StudioBrand = {
  readonly icons: Signal<SiteIcons | null>;
  readonly logo: Signal<string | null>;
  readonly logoInverse: Signal<string | null>;
  /** Reads as another value whenever a place on the page may have another ground. */
  readonly groundChanges: () => unknown;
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
  host: { class: 'et-icon', '[style]': 'mask()' },
})
export class StudioIconComponent {
  private brand = injectStudioBrand();
  public name = input.required<string>();
  protected mask = computed(() => maskOf(this.brand?.icons()?.svgs[this.name()]));
}

/** `<studio-logo>`: the drawing of the product's adopted logo that reads on the ground behind it, or the brand name in the heading face while none is adopted. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- the free page markup names this element
  selector: 'studio-logo',
  template: `
    @if (url(); as url) {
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
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private drawingOn = computed(() =>
    logoDrawingFor({ main: this.brand?.logo() ?? null, inverse: this.brand?.logoInverse() ?? null }),
  );
  private grounds = signal<ReturnType<typeof groundsUnder>>([]);
  protected url = computed(() => {
    const svg = this.drawingOn()(this.grounds());

    return svg ? `data:image/svg+xml;utf8,${encodeURIComponent(sizedLogoOf(svg))}` : null;
  });

  public constructor() {
    afterRenderEffect({
      read: () => {
        if (!this.brand?.logo() || !this.brand.logoInverse()) return;
        this.brand.groundChanges();
        this.grounds.set(groundsUnder(this.elementRef.nativeElement));
      },
    });
  }
}

/** The brand a canvas site provides to its design: adopted icon SVGs, the logo in its drawings, the brand name and the heading face. */
export const studioBrandOf = (frame: {
  direction: Signal<Direction>;
  typography: Signal<Pairing | null>;
  icons: Signal<SiteIcons | null>;
  logo: Signal<string | null>;
  logoInverse: Signal<string | null>;
  groundChanges: () => unknown;
}): StudioBrand => ({
  icons: frame.icons,
  logo: frame.logo,
  logoInverse: frame.logoInverse,
  groundChanges: frame.groundChanges,
  name: computed(() => frame.direction().sample.brand),
  headingFont: computed(() => {
    const heading = frame.typography()?.heading;

    return heading ? fontStackOf(heading) : headingFontOf(frame.direction());
  }),
  headingWeight: computed(() => frame.typography()?.heading.weight ?? null),
});
