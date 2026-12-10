import { NgComponentOutlet } from '@angular/common';
import {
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
  ViewEncapsulation,
} from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { BANNER_TYPES, BannerComponent, ButtonComponent, FORM_FIELD_IMPORTS, INPUT_IMPORTS } from '@ethlete/components';
import { injectColorThemes, injectRenderer, ɵProvideColorThemes, ɵProvideSurfaceThemes } from '@ethlete/core';
import { cssThemeName, themeCss } from '@ethlete/core/design/theme-css';
import { DirectionThemes, loadPartThemes } from './direction-themes';
import { ownThemeEntryOf } from './foundation-board.component';
import { PartSummary } from './sketch.types';

export type FoundationExampleKind = 'colours' | 'scale' | 'type';

export type FoundationDirectionExample = {
  kind: FoundationExampleKind;
  scale: Record<string, string>;
  themes: DirectionThemes | null;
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
    } @else {
      <div class="flex flex-col gap-[var(--et-spacing,0.5rem)]">
        <ul class="m-0 flex list-none flex-col gap-[var(--et-spacing,0.5rem)] p-0">
          @for (item of COPY.scale.items; track item) {
            <li
              class="rounded-[var(--et-radius-md,0.25rem)] bg-et-surface-border p-[var(--et-spacing,0.5rem)] text-ui-md text-et-surface-text"
            >
              {{ item }}
            </li>
          }
        </ul>
        <et-form-field>
          <et-label>{{ COPY.scale.label }}</et-label>
          <et-input [formField]="exampleForm.name" />
        </et-form-field>
        <button et-button type="button">{{ COPY.scale.action }}</button>
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BannerComponent, ButtonComponent, FORM_FIELD_IMPORTS, INPUT_IMPORTS, FormField],
})
export class FoundationExampleCardComponent {
  public kind = input.required<FoundationExampleKind>();

  protected readonly COPY = FOUNDATION_EXAMPLE_COPY;

  protected readonly BANNERS = [
    { type: BANNER_TYPES.SUCCESS, ...FOUNDATION_EXAMPLE_COPY.colours.banners.success },
    { type: BANNER_TYPES.WARNING, ...FOUNDATION_EXAMPLE_COPY.colours.banners.warning },
    { type: BANNER_TYPES.ERROR, ...FOUNDATION_EXAMPLE_COPY.colours.banners.error },
  ];

  protected exampleForm = form(signal({ name: '' }));
}

@Component({
  selector: 'et-foundation-example',
  template: `
    @if (scope(); as scope) {
      <div #themeScope [style]="scale()" class="flex flex-wrap items-start gap-space-6" data-product-scope>
        @for (surface of scope.surfaces; track surface.name) {
          @for (kind of kinds(); track kind) {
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
  public part = input<PartSummary | null>(null);
  public direction = input<FoundationDirectionExample | null>(null);

  private themeScope = viewChild<ElementRef<HTMLElement>>('themeScope');

  protected readonly CARD = FoundationExampleCardComponent;
  protected scale = computed(() => this.direction()?.scale ?? this.part()?.scale ?? {});

  protected kinds = computed(() => {
    const direction = this.direction();
    const part = this.part();

    return direction ? [direction.kind] : part ? foundationExampleKindsOf(part) : [];
  });

  private partThemes = resource({
    params: () => this.part()?.themes,
    loader: ({ params }) => loadPartThemes(params),
  });

  private hasDirection = computed(() => !!this.direction());
  private themes = computed(() => {
    const direction = this.direction();

    return direction ? direction.themes : this.partThemes.hasValue() ? this.partThemes.value() : null;
  });

  protected scope = computed(() => {
    const direction = this.hasDirection();
    const themes = this.themes();
    const surfaceThemes = themes?.surfaceThemes ?? [];
    const colorThemes = themes?.colorThemes ?? [];

    if (!direction && !surfaceThemes.length) return null;

    const css = themes ? themeCss({ surfaceThemes, colorThemes }).replaceAll(':root', ':scope') : '';
    const fallbackColors = this.studioColors.filter(
      ({ type }) => type && !colorThemes.some((color) => color.type === type),
    );
    const surfaces = (
      direction ? [surfaceThemes.find(({ isDefault }) => isDefault) ?? surfaceThemes[0]] : surfaceThemes
    ).map((surface) => ({
      name: surface?.name ?? '',
      className: surface ? `et-surface--${cssThemeName(surface.name)}` : '',
    }));

    return {
      css: css ? `@scope {\n${css}\n}` : '',
      injector: Injector.create({
        providers: [
          ...(surfaceThemes.length ? [ɵProvideSurfaceThemes(surfaceThemes)] : []),
          ...(colorThemes.length ? [ɵProvideColorThemes([...colorThemes, ...fallbackColors])] : []),
        ],
        parent: this.parentInjector,
      }),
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
