import { DOCUMENT, NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  CSP_NONCE,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  resource,
  signal,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { DomSanitizer } from '@angular/platform-browser';
import { BANNER_TYPES, BannerComponent, ButtonComponent, FORM_FIELD_IMPORTS, INPUT_IMPORTS } from '@ethlete/components';
import {
  injectColorThemes,
  injectRenderer,
  signalHostElementDimensions,
  ɵProvideColorThemes,
  ɵProvideSurfaceThemes,
} from '@ethlete/core';
import { cssThemeName, themeCss } from '@ethlete/core/design/theme-css';
import { DirectionThemes, loadCellThemes, loadPartThemes } from './direction-themes';
import { scaleBoardOf, SPACING_FACTORS } from './foundation-board.mjs';
import { clampedRadiusLabel, spacingExampleStepsOf, spacingMeasureLabel } from './foundation-example.mjs';
import { ownThemeEntryOf } from './foundation-board.component';
import { PartSummary } from './sketch.types';

export type FoundationExampleKind = 'colours' | 'scale' | 'type' | 'icons';

export type FoundationDirectionExample = {
  kind: FoundationExampleKind;
  scale: Record<string, string>;
  ownScale: Record<string, string>;
  themes: DirectionThemes | null;
  icons?: { name: string; data: string }[];
};

/** The example cards a merged foundations part gets, from the tokens it declares itself. */
export const foundationExampleKindsOf = (part: PartSummary): FoundationExampleKind[] => {
  if (!part.part.startsWith('foundations/')) return [];

  const own = Object.keys(part.ownScale ?? {});
  const kinds: FoundationExampleKind[] = [];

  if (ownThemeEntryOf(part)) kinds.push('colours');
  if (own.some((name) => !name.startsWith('--et-font-family'))) kinds.push('scale');
  if (own.some((name) => name.startsWith('--et-font-family'))) kinds.push('type');

  return kinds;
};

/** The text of every foundation example card. Product-neutral: every product shows the same copy. */
export const FOUNDATION_EXAMPLE_COPY = {
  colours: {
    heading: 'Neue Nachricht',
    text: 'Deine Anfrage ist eingegangen und wird bis morgen bearbeitet.',
    muted: 'Zuletzt aktualisiert vor 5 Minuten',
    primary: 'Öffnen',
    secondary: 'Später',
    banners: {
      success: { heading: 'Gespeichert', description: 'Die Änderung ist übernommen.' },
      warning: { heading: 'Fast voll', description: 'Nur noch wenig Platz frei.' },
      error: { heading: 'Fehlgeschlagen', description: 'Die Änderung wurde nicht gespeichert.' },
    },
  },
  type: {
    heading: 'Ein kurzer Artikel',
    text: 'Ein Absatz Fließtext zeigt, wie die Schrift über mehrere Zeilen läuft: Wortabstände, Zeilenhöhe und Grauwert. Erst im Zusammenhang wird sichtbar, ob sie sich angenehm liest.',
    subheading: 'Ein Zwischentitel',
    quote: '„Gute Schrift fällt nicht auf, sie wird gelesen.“',
    source: 'Beispieltext, Ausgabe 1',
  },
  scale: {
    items: ['Erster Eintrag', 'Zweiter Eintrag', 'Dritter Eintrag'],
    label: 'Name',
    action: 'Speichern',
  },
} as const;

@Component({
  selector: 'et-foundation-example-card',
  template: `
    @if (kind() === 'colours') {
      <div class="flex flex-col gap-space-3">
        <h4
          class="m-0 font-(family-name:--et-font-family-heading,var(--et-font-family)) text-[2rem] font-semibold text-et-surface-text"
        >
          {{ COPY.colours.heading }}
        </h4>
        <p class="m-0 text-ui-md text-et-surface-text">{{ COPY.colours.text }}</p>
        <p class="m-0 text-ui-sm text-et-surface-text-muted">{{ COPY.colours.muted }}</p>
        <div class="flex gap-space-2">
          <button et-button type="button">{{ COPY.colours.primary }}</button>
          <button et-button variant="outline" type="button">{{ COPY.colours.secondary }}</button>
        </div>
        @for (banner of BANNERS; track banner.type) {
          <et-banner [type]="banner.type" [heading]="banner.heading" [description]="banner.description" />
        }
      </div>
    } @else if (kind() === 'type') {
      <article class="flex flex-col gap-space-3 text-et-surface-text">
        <h4
          class="m-0 font-(family-name:--et-font-family-heading,var(--et-font-family)) text-[2.8rem] leading-tight font-semibold"
        >
          {{ COPY.type.heading }}
        </h4>
        <p class="m-0 text-[1.6rem] leading-normal">{{ COPY.type.text }}</p>
        <h5
          class="m-0 font-(family-name:--et-font-family-heading,var(--et-font-family)) text-[2rem] leading-snug font-semibold"
        >
          {{ COPY.type.subheading }}
        </h5>
        <blockquote class="m-0 border-l-2 border-et-surface-border pl-space-3 text-[1.8rem] leading-normal italic">
          {{ COPY.type.quote }}
        </blockquote>
        <p class="m-0 text-[1.4rem] leading-normal text-et-surface-text-muted">{{ COPY.type.source }}</p>
      </article>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BannerComponent, ButtonComponent],
})
export class FoundationExampleCardComponent {
  public kind = input.required<FoundationExampleKind>();

  protected readonly COPY = FOUNDATION_EXAMPLE_COPY;

  protected readonly BANNERS = [
    { type: BANNER_TYPES.SUCCESS, ...FOUNDATION_EXAMPLE_COPY.colours.banners.success },
    { type: BANNER_TYPES.WARNING, ...FOUNDATION_EXAMPLE_COPY.colours.banners.warning },
    { type: BANNER_TYPES.ERROR, ...FOUNDATION_EXAMPLE_COPY.colours.banners.error },
  ];
}

@Component({
  selector: 'et-foundation-scale-example',
  template: `
    @if (scale()['--et-spacing'] !== undefined) {
      <div [style.--et-spacing]="scale()['--et-spacing']" class="relative mr-28">
        <span
          #spacingUnit
          class="pointer-events-none invisible absolute h-0 w-(--et-spacing)"
          aria-hidden="true"
        ></span>
        <div class="bg-et-surface-border">
          <ng-container *ngTemplateOutlet="measure; context: { step: 'padding', caption: 'Innenabstand' }" />
          <ul class="m-0 list-none p-0">
            @for (item of COPY.items; track item; let last = $last) {
              <li>
                <span class="block bg-et-surface-background py-space-2 text-ui-sm text-et-surface-text">{{
                  item
                }}</span>
                @if (!last) {
                  <ng-container *ngTemplateOutlet="measure; context: { step: 'entryGap', caption: 'Eintragslücke' }" />
                }
              </li>
            }
          </ul>
          <ng-container *ngTemplateOutlet="measure; context: { step: 'padding', caption: 'Innenabstand' }" />
        </div>
        <et-form-field>
          <et-label>{{ COPY.label }}</et-label>
          <et-input [formField]="exampleForm.name" />
        </et-form-field>
        <ng-container *ngTemplateOutlet="measure; context: { step: 'fieldGap', caption: 'Feld–Knopf' }" />
        <button et-button type="button">{{ COPY.action }}</button>
      </div>
    }
    <ng-template #measure let-step="step" let-caption="caption">
      <div
        #spacingMeasure
        [attr.data-spacing-measure]="step"
        [style.height]="'calc(var(--et-spacing) * ' + spacingSteps()[step] + ')'"
        class="relative"
      >
        <span class="absolute inset-y-0 left-full ml-1 w-2 border-y border-et-tone-fill" aria-hidden="true">
          <span class="absolute inset-y-0 left-1/2 border-l border-et-tone-fill"></span>
        </span>
        @if (spacingLabels()[step]; as label) {
          <span
            class="absolute top-1/2 left-full ml-4 -translate-y-1/2 text-ui-xs leading-tight whitespace-nowrap text-et-surface-text-muted"
          >
            <span class="block">{{ caption }}</span>
            <span class="block tabular-nums">{{ label }}</span>
          </span>
        }
      </div>
    </ng-template>
    @if (radii().length) {
      <div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-space-4">
        @for (radius of radii(); track radius.step) {
          <figure [attr.data-radius-measure]="radius.step" class="m-0 flex flex-col items-center gap-space-2">
            <div
              [style.--et-example-radius]="radius.value"
              class="relative aspect-square w-full max-w-28 [--et-example-circle:min(100%,calc(var(--et-example-radius)*2))]"
              aria-hidden="true"
            >
              <div class="absolute inset-0 rounded-(--et-example-radius) bg-et-surface-border"></div>
              <div
                class="absolute top-0 left-0 aspect-square w-(--et-example-circle) rounded-full border border-dashed border-et-tone-fill"
              >
                <span class="absolute top-0 left-1/2 h-1/2 border-l border-et-tone-fill"></span>
              </div>
              <div
                #radiusSample
                [attr.data-radius-step]="radius.step"
                class="absolute inset-0 rounded-(--et-example-radius) border border-et-tone-fill"
              ></div>
            </div>
            <figcaption class="text-center text-ui-xs text-et-surface-text-muted tabular-nums">
              {{ radius.step }} · {{ radius.px ?? radius.value }}
              @if (clampedRadii()[radius.step]; as usedRadius) {
                <span class="block">r = {{ usedRadius }}</span>
              }
            </figcaption>
          </figure>
        }
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ButtonComponent, FORM_FIELD_IMPORTS, INPUT_IMPORTS, FormField, NgTemplateOutlet],
  host: { class: 'flex flex-col gap-space-6' },
})
export class FoundationScaleExampleComponent {
  private document = inject(DOCUMENT);
  public scale = input.required<Record<string, string>>();
  public spacingFactors = input<number[]>();

  private spacingUnit = viewChild<ElementRef<HTMLElement>>('spacingUnit');
  private spacingMeasures = viewChildren<ElementRef<HTMLElement>>('spacingMeasure');
  private radiusSamples = viewChildren<ElementRef<HTMLElement>>('radiusSample');
  private rootPx = signal(16);
  private dimensions = signalHostElementDimensions();

  protected readonly COPY = FOUNDATION_EXAMPLE_COPY.scale;
  protected exampleForm = form(signal({ name: '' }));
  protected spacingSteps = computed<Record<string, number>>(() =>
    spacingExampleStepsOf(this.spacingFactors() ?? SPACING_FACTORS),
  );
  protected spacingLabels = signal<Record<string, string | null>>({});
  protected radii = computed(() => scaleBoardOf(this.scale(), this.rootPx()).radius);
  protected clampedRadii = signal<Record<string, string | null>>({});

  constructor() {
    afterRenderEffect({
      read: () => {
        this.dimensions();
        this.scale();
        this.spacingSteps();
        const unit = this.spacingUnit()?.nativeElement;
        const measures = this.spacingMeasures();
        const root = getComputedStyle(this.document.documentElement).fontSize;
        this.rootPx.set(Number.parseFloat(root) || 16);

        if (unit) {
          const width = getComputedStyle(unit).width;
          this.spacingLabels.set(
            Object.fromEntries(
              measures.map(({ nativeElement }) => [
                nativeElement.dataset['spacingMeasure'],
                spacingMeasureLabel(width, getComputedStyle(nativeElement).height),
              ]),
            ),
          );
        }

        this.clampedRadii.set(
          Object.fromEntries(
            this.radiusSamples().map(({ nativeElement }) => {
              const { borderTopLeftRadius, width } = getComputedStyle(nativeElement);

              return [nativeElement.dataset['radiusStep'], clampedRadiusLabel(borderTopLeftRadius, width)];
            }),
          ),
        );
      },
    });
  }
}

@Component({
  selector: 'et-foundation-example',
  template: `
    @if (scope(); as scope) {
      <div #themeScope [style]="scale()" class="flex flex-wrap items-start gap-space-6" data-product-scope>
        @if (scaleExample(); as ownScale) {
          <section
            [class]="scope.defaultSurface.className"
            class="w-lg max-w-full font-(family-name:--et-font-family) bg-et-surface-background p-space-4 text-et-surface-text shadow-[0_0_0_1px_var(--et-surface-border)]"
            data-foundation-example
          >
            <ng-container
              *ngComponentOutlet="
                SCALE_CARD;
                inputs: { scale: ownScale, spacingFactors: part()?.spacingFactors };
                injector: scope.injector
              "
            />
          </section>
        }
        @if (iconExample(); as icons) {
          <section
            [class]="scope.defaultSurface.className"
            class="w-lg max-w-full bg-et-surface-background p-space-4 text-et-surface-text shadow-[0_0_0_1px_var(--et-surface-border)]"
            data-foundation-example
            data-foundation-icons
          >
            <div class="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-space-3">
              @for (icon of icons; track icon.name) {
                <figure [attr.data-icon]="icon.name" class="m-0 flex min-w-0 flex-col items-center gap-space-1">
                  <span [style.width.px]="24" [style.height.px]="24" [innerHTML]="icon.html" class="flex"></span>
                  <figcaption
                    class="max-w-full text-center font-code text-ui-xs wrap-break-word text-et-surface-text-muted"
                  >
                    {{ icon.name }}
                  </figcaption>
                </figure>
              }
            </div>
          </section>
        }
        @for (surface of scope.surfaces; track surface.name) {
          @for (kind of themedKinds(); track kind) {
            <section
              [class]="surface.className"
              class="flex w-sm flex-col gap-space-2 rounded-md font-(family-name:--et-font-family) bg-et-surface-background p-space-4 text-et-surface-text shadow-[0_0_0_1px_var(--et-surface-border)]"
              data-foundation-example
            >
              @if (surface.name) {
                <span class="text-ui-xs text-et-surface-text-muted">{{ surface.name }}</span>
              }
              <ng-container *ngComponentOutlet="CARD; inputs: { kind }; injector: scope.injector" />
            </section>
          }
        }
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [NgComponentOutlet],
  host: { class: 'mb-space-4 block' },
})
export class FoundationExampleComponent {
  private parentInjector = inject(Injector);
  private renderer = injectRenderer();
  private nonce = inject(CSP_NONCE, { optional: true });
  private studioColors = injectColorThemes();
  private sanitizer = inject(DomSanitizer);
  public part = input<PartSummary | null>(null);
  public direction = input<FoundationDirectionExample | null>(null);

  private themeScope = viewChild<ElementRef<HTMLElement>>('themeScope');

  protected readonly CARD = FoundationExampleCardComponent;
  protected readonly SCALE_CARD = FoundationScaleExampleComponent;
  protected scale = computed(() => this.direction()?.scale ?? this.part()?.scale ?? {});

  private kinds = computed(() => {
    const direction = this.direction();
    const part = this.part();

    return direction ? [direction.kind] : part ? foundationExampleKindsOf(part) : [];
  });

  protected scaleExample = computed(() =>
    this.kinds().includes('scale') ? (this.direction()?.ownScale ?? this.part()?.ownScale ?? {}) : null,
  );
  protected themedKinds = computed(() => this.kinds().filter((kind) => kind !== 'scale' && kind !== 'icons'));
  protected iconExample = computed(() => {
    const icons = this.kinds().includes('icons') ? (this.direction()?.icons ?? []) : [];

    return icons.length
      ? icons.map((icon) => ({ name: icon.name, html: this.sanitizer.bypassSecurityTrustHtml(icon.data) }))
      : null;
  });

  private partThemes = resource({
    params: () => (this.kinds().length ? this.part()?.themes : undefined),
    loader: ({ params }) => (this.kinds().includes('scale') ? loadCellThemes(params) : loadPartThemes(params)),
  });

  private hasDirection = computed(() => !!this.direction());
  private themes = computed(() => {
    const direction = this.direction();

    return direction ? direction.themes : this.partThemes.hasValue() ? this.partThemes.value() : null;
  });

  protected scope = computed(() => {
    if (!this.kinds().length) return null;

    const direction = this.hasDirection();
    const themes = this.themes();
    const surfaceThemes = themes?.surfaceThemes ?? [];
    const colorThemes = themes?.colorThemes ?? [];

    if (!direction && !surfaceThemes.length) return null;

    const css = themes ? themeCss({ surfaceThemes, colorThemes }).replaceAll(':root', ':scope') : '';
    const fallbackColors = this.studioColors.filter(
      ({ type }) => type && !colorThemes.some((color) => color.type === type),
    );
    const surfaceOf = (surface: (typeof surfaceThemes)[number] | undefined) => ({
      name: surface?.name ?? '',
      className: surface ? `et-surface--${cssThemeName(surface.name)}` : '',
    });
    const defaultSurface = surfaceOf(surfaceThemes.find(({ isDefault }) => isDefault) ?? surfaceThemes[0]);
    const surfaces = direction ? [defaultSurface] : surfaceThemes.map(surfaceOf);

    return {
      css: css ? `@scope {\n${css}\n}` : '',
      injector: Injector.create({
        providers: [
          ...(surfaceThemes.length ? [ɵProvideSurfaceThemes(surfaceThemes)] : []),
          ...(colorThemes.length ? [ɵProvideColorThemes([...colorThemes, ...fallbackColors])] : []),
        ],
        parent: this.parentInjector,
      }),
      defaultSurface,
      surfaces,
    };
  });

  constructor() {
    effect((onCleanup) => {
      const element = this.themeScope()?.nativeElement;
      const css = this.scope()?.css;

      if (!element || !css) return;

      const style = this.renderer.createElement('style');

      if (this.nonce) this.renderer.setAttribute(style, 'nonce', this.nonce);
      this.renderer.setTextContent(style, css);
      this.renderer.insertBefore(element, style, element.firstChild);
      onCleanup(() => this.renderer.removeChild(element, style));
    });
  }
}
