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
import { injectRenderer } from '@ethlete/core';
import { cssThemeName, themeCss } from '@ethlete/core/design/theme-css';
import { directionThemeInjector, loadPartThemes } from './direction-themes';
import { ownThemeEntryOf } from './foundation-board.component';
import { PartSummary } from './sketch.types';

export type FoundationExampleKind = 'colours' | 'scale';

@Component({
  selector: 'et-foundation-example-card',
  template: `
    @if (kind() === 'colours') {
      <div class="flex flex-col gap-space-3">
        <h4 class="m-0 text-ui-lg font-ui-medium text-et-surface-text">Neue Saiten eingetroffen</h4>
        <p class="m-0 text-ui-md text-et-surface-text">
          Die Lieferung liegt bereit und kann ab morgen abgeholt werden.
        </p>
        <p class="m-0 text-ui-sm text-et-surface-text-muted">Zuletzt aktualisiert vor 5 Minuten</p>
        <div class="flex gap-space-2">
          <button et-button type="button">Abholen</button>
          <button et-button variant="outline" type="button">Später</button>
        </div>
        @for (banner of BANNERS; track banner.type) {
          <et-banner [type]="banner.type" [heading]="banner.heading" [description]="banner.description" />
        }
      </div>
    } @else {
      <div class="flex flex-col gap-[var(--et-spacing,0.5rem)]">
        <ul class="m-0 flex list-none flex-col gap-[var(--et-spacing,0.5rem)] p-0">
          @for (item of ITEMS; track item) {
            <li
              class="rounded-[var(--et-radius-md,0.25rem)] bg-et-surface-border p-[var(--et-spacing,0.5rem)] text-ui-md text-et-surface-text"
            >
              {{ item }}
            </li>
          }
        </ul>
        <et-form-field>
          <et-label>Name</et-label>
          <et-input [formField]="exampleForm.name" />
        </et-form-field>
        <button et-button type="button">Speichern</button>
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BannerComponent, ButtonComponent, FORM_FIELD_IMPORTS, INPUT_IMPORTS, FormField],
})
export class FoundationExampleCardComponent {
  public kind = input.required<FoundationExampleKind>();

  protected readonly BANNERS = [
    { type: BANNER_TYPES.SUCCESS, heading: 'Gespeichert', description: 'Die Änderung ist übernommen.' },
    { type: BANNER_TYPES.WARNING, heading: 'Fast voll', description: 'Nur noch zwei Termine frei.' },
    { type: BANNER_TYPES.ERROR, heading: 'Fehlgeschlagen', description: 'Die Zahlung wurde abgelehnt.' },
  ];

  protected readonly ITEMS = ['Erster Eintrag', 'Zweiter Eintrag', 'Dritter Eintrag'];

  protected exampleForm = form(signal({ name: '' }));
}

@Component({
  selector: 'et-foundation-example',
  template: `
    @if (scope(); as scope) {
      <div #themeScope [style]="scope.scale" class="flex flex-wrap items-start gap-space-6" data-product-scope>
        @for (surface of scope.surfaces; track surface.name) {
          @for (kind of kinds(); track kind) {
            <section
              [class]="surface.className"
              class="flex w-sm flex-col gap-space-2 rounded-md bg-et-surface-background p-space-4 text-et-surface-text shadow-[0_0_0_1px_var(--et-surface-border)]"
              data-foundation-example
            >
              <span class="text-ui-xs text-et-surface-text-muted">{{ surface.name }}</span>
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
  public part = input.required<PartSummary>();

  private themeScope = viewChild<ElementRef<HTMLElement>>('themeScope');

  protected readonly CARD = FoundationExampleCardComponent;

  protected kinds = computed(() => {
    const part = this.part();
    const kinds: FoundationExampleKind[] = [];

    if (ownThemeEntryOf(part)) kinds.push('colours');
    if (Object.keys(part.ownScale ?? {}).length) kinds.push('scale');

    return kinds;
  });

  private themes = resource({
    params: () => this.part().themes,
    loader: ({ params }) => loadPartThemes(params),
  });

  protected scope = computed(() => {
    const themes = this.themes.hasValue() ? this.themes.value() : null;
    const surfaceThemes = themes?.surfaceThemes ?? [];

    if (!themes || !surfaceThemes.length) return null;

    const css = themeCss({ surfaceThemes, colorThemes: themes.colorThemes ?? [] }).replaceAll(':root', ':scope');

    return {
      css: `@scope {\n${css}\n}`,
      scale: Object.entries(this.part().scale ?? {})
        .map(([name, value]) => `${name}: ${value}`)
        .join('; '),
      injector: directionThemeInjector(themes, this.parentInjector),
      surfaces: surfaceThemes.map((surface) => ({
        name: surface.name,
        className: `et-surface--${cssThemeName(surface.name)}`,
      })),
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
