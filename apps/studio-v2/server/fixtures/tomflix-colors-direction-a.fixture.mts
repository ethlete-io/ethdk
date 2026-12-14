import { Component } from '@angular/core';
import type { ColorTheme, SurfaceTheme } from '@ethlete/core';

export const surfaceThemes: SurfaceTheme[] = [
  {
    name: 'dark-sunken',
    type: 'dark',
    elevation: -1,
    background: '8 2 4',
    color: '244 232 222',
    colorMuted: '188 176 169',
    colorSubtle: '154 142 138',
    border: '46 34 37',
  },
  {
    name: 'dark',
    type: 'dark',
    elevation: 0,
    isDefault: true,
    background: '27 13 17',
    color: '244 232 222',
    colorMuted: '190 177 171',
    colorSubtle: '157 144 140',
    border: '64 48 52',
  },
  {
    name: 'dark-elevated',
    type: 'dark',
    elevation: 1,
    background: '46 28 33',
    color: '244 232 222',
    colorMuted: '193 181 174',
    colorSubtle: '162 150 145',
    border: '86 66 70',
  },
  {
    name: 'dark-elevated-2',
    type: 'dark',
    elevation: 2,
    background: '68 47 52',
    color: '244 232 222',
    colorMuted: '196 184 177',
    colorSubtle: '168 155 150',
    border: '108 86 90',
    colorThemeVariants: { brand: 'brand-on-elevated' },
  },
  {
    name: 'light',
    type: 'light',
    elevation: 0,
    background: '244 232 222',
    color: '27 13 17',
    colorMuted: '88 68 68',
    colorSubtle: '112 92 90',
    border: '214 198 188',
    colorThemeVariants: { brand: 'brand-on-light' },
  },
];

export const colorThemes: ColorTheme[] = [
  {
    name: 'brand',
    isDefault: true,
    primary: {
      color: {
        default: '236 106 76',
        hover: '238 124 97',
        focus: '238 124 97',
        active: '201 90 65',
        disabled: '111 50 41',
      },
      onColor: { default: '27 13 17' },
    },
  },
  {
    name: 'brand-secondary',
    primary: {
      color: {
        default: '244 232 222',
        hover: '245 235 226',
        focus: '245 235 226',
        active: '207 197 189',
        disabled: '114 101 99',
      },
      onColor: { default: '27 13 17' },
    },
  },
  {
    name: 'brand-on-elevated',
    primary: {
      color: {
        default: '244 140 116',
        hover: '246 156 134',
        focus: '246 156 134',
        active: '240 128 104',
        disabled: '120 64 54',
      },
      onColor: { default: '27 13 17' },
    },
  },
  {
    name: 'brand-on-light',
    primary: {
      color: {
        default: '178 62 38',
        hover: '160 54 32',
        focus: '160 54 32',
        active: '142 46 28',
        disabled: '214 170 156',
      },
      onColor: { default: '244 232 222' },
    },
  },
  {
    name: 'success',
    type: 'success',
    primary: {
      color: {
        default: '46 160 96',
        hover: '71 171 115',
        focus: '71 171 115',
        active: '39 136 82',
        disabled: '35 72 49',
      },
      onColor: { default: '0 0 0' },
    },
  },
  {
    name: 'warning',
    type: 'warning',
    primary: {
      color: {
        default: '222 160 40',
        hover: '226 171 66',
        focus: '226 171 66',
        active: '189 136 34',
        disabled: '105 72 26',
      },
      onColor: { default: '0 0 0' },
    },
  },
  {
    name: 'error',
    type: 'error',
    primary: {
      color: {
        default: '196 40 92',
        hover: '206 58 106',
        focus: '206 58 106',
        active: '168 34 79',
        disabled: '100 31 53',
      },
      onColor: { default: '255 255 255' },
    },
  },
];

const rgb = (value: string) => `rgb(${value})`;

@Component({
  selector: 'et-colors-board',
  template: `
    <header class="head">
      <span class="word">word</span>
      <span class="sub">Farben</span>
    </header>
    <section class="surfaces">
      @for (surface of surfaces; track surface.name) {
        <article
          [style.background]="rgb(surface.background)"
          [style.color]="rgb(surface.color)"
          [style.border-color]="rgb(surface.border)"
          class="surface"
        >
          <header class="row">
            <strong>{{ surface.name }}</strong>
            <code>{{ surface.background }}</code>
          </header>
          <p class="title">Der dritte Mann</p>
          <p [style.color]="rgb(surface.colorMuted ?? surface.color)">1949 · Film · 104 Min.</p>
          <p [style.color]="rgb(surface.colorSubtle ?? surface.color)">Zuletzt gesehen vor 3 Wochen</p>
          <div class="chips">
            @for (theme of baseThemes; track theme.name) {
              @let drawn = drawnOn(surface, theme);
              <span
                [style.background]="rgb(drawn.primary.color.default)"
                [style.color]="rgb(drawn.primary.onColor.default)"
                class="chip"
                >{{ drawn.name }}</span
              >
            }
          </div>
          <div class="tints">
            @let accent = drawnOn(surface, brand);
            <span
              [style.color]="rgb(accent.primary.color.default)"
              [style.border-color]="rgb(accent.primary.color.default)"
              class="tint"
              >Merken</span
            >
            <span [style.color]="rgb(accent.primary.color.default)" class="tint-text">Alle anzeigen →</span>
          </div>
        </article>
      }
    </section>
    <section class="states">
      <div class="state">
        <span></span>
        @for (k of keys; track k) {
          <span class="label">{{ k }}</span>
        }
      </div>
      @for (theme of themes; track theme.name) {
        <div class="state">
          <span class="label">{{ theme.name }}</span>
          @for (k of keys; track k) {
            <span [style.background]="rgb(theme.primary.color[k] ?? theme.primary.color.default)" class="swatch"></span>
          }
        </div>
      }
    </section>
  `,

  styles: `
    :host {
      display: grid;
      gap: 24px;
      padding: 40px;
      font-family: 'Fraunces', serif;
      background: var(--studio-placeholder-background, var(--et-surface-background));
      color: var(--studio-placeholder-text, var(--et-surface-text));
    }
    :is(a, button, summary, [tabindex]:not([tabindex='-1'])):not([class^='et-'], [class*=' et-']):hover {
      filter: brightness(0.92);
    }
    :is(a, button, summary, [tabindex]:not([tabindex='-1'])):not([class^='et-'], [class*=' et-']):focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 2px;
    }
    :is(a, button, summary, [tabindex]:not([tabindex='-1'])):not([class^='et-'], [class*=' et-']):active {
      filter: brightness(0.84);
    }
    :host .head {
      display: flex;
      align-items: baseline;
      gap: 16px;
    }
    :host .word {
      font-size: 48px;
      font-weight: 900;
      letter-spacing: -0.03em;
      display: inline-flex;
      align-items: baseline;
    }
    :host .o {
      font-size: 0.56em;
      margin: 0 0.04em;
    }
    :host .sub {
      font-size: 20px;
      font-style: italic;
      color: var(--studio-placeholder-text-muted, var(--et-surface-text-muted));
    }
    :host .surfaces {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
    }
    :host .surface {
      display: grid;
      gap: 6px;
      padding: 18px;
      border-radius: 10px;
      border: 1px solid;
    }
    :host .surface p {
      margin: 0;
      font-size: 14px;
    }
    :host .surface .title {
      font-size: 20px;
      font-weight: 900;
    }
    :host .row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      font-size: 13px;
    }
    :host code {
      font-size: 11px;
    }
    :host .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }
    :host .tints {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-top: 4px;
      font-size: 14px;
      font-weight: 600;
    }
    :host .tint {
      padding: 4px 12px;
      border: 2px solid;
      border-radius: 999px;
    }
    :host .chip {
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
    }
    :host .states {
      display: grid;
      gap: 8px;
    }
    :host .state {
      display: grid;
      grid-template-columns: 140px repeat(5, 1fr);
      gap: 6px;
      align-items: stretch;
    }
    :host .label {
      font-size: 14px;
      font-weight: 600;
      align-self: center;
    }
    :host .swatch {
      height: 32px;
      border-radius: 6px;
    }
  `,
})
export default class DirectionComponent {
  protected readonly rgb = rgb;
  protected readonly surfaces = surfaceThemes;
  protected readonly themes = colorThemes;
  protected readonly brand = colorThemes.find((t) => t.isDefault) ?? (colorThemes[0] as ColorTheme);
  protected readonly baseThemes = colorThemes.filter((t) => !t.name.startsWith('brand-on-'));

  protected drawnOn(surface: SurfaceTheme, theme: ColorTheme): ColorTheme {
    const name = surface.colorThemeVariants?.[theme.name] ?? theme.name;
    return colorThemes.find((t) => t.name === name) ?? theme;
  }
  protected readonly keys = ['default', 'hover', 'focus', 'active', 'disabled'] as const;
}

export const switches = {} as const;
