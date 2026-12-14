import { Component } from '@angular/core';
import type { ColorTheme, SurfaceTheme } from '@ethlete/core';

export const surfaceThemes: SurfaceTheme[] = [
  {
    name: 'dark-sunken',
    type: 'dark',
    elevation: -1,
    background: '14 12 20',
    color: '247 241 230',
    colorMuted: '189 184 178',
    colorSubtle: '154 149 146',
    border: '51 49 54',
  },
  {
    name: 'dark',
    type: 'dark',
    elevation: 0,
    isDefault: true,
    background: '22 19 31',
    color: '247 241 230',
    colorMuted: '191 186 180',
    colorSubtle: '157 152 150',
    border: '58 55 63',
  },
  {
    name: 'dark-elevated',
    type: 'dark',
    elevation: 1,
    background: '36 32 43',
    color: '247 241 230',
    colorMuted: '194 189 183',
    colorSubtle: '163 157 155',
    border: '70 65 73',
  },
  {
    name: 'dark-elevated-2',
    type: 'dark',
    elevation: 2,
    background: '49 46 55',
    color: '247 241 230',
    colorMuted: '198 192 186',
    colorSubtle: '168 163 160',
    border: '81 77 83',
  },
];

export const colorThemes: ColorTheme[] = [
  {
    name: 'brand',
    isDefault: true,
    primary: {
      color: {
        default: '255 138 76',
        hover: '255 152 97',
        focus: '255 152 97',
        active: '217 117 65',
        disabled: '115 67 49',
      },
      onColor: { default: '0 0 0' },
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
        disabled: '32 75 57',
      },
      onColor: { default: '0 0 0' },
    },
  },
  {
    name: 'warning',
    type: 'warning',
    primary: {
      color: {
        default: '210 167 34',
        hover: '215 178 61',
        focus: '215 178 61',
        active: '179 142 29',
        disabled: '97 78 32',
      },
      onColor: { default: '0 0 0' },
    },
  },
  {
    name: 'error',
    type: 'error',
    primary: {
      color: {
        default: '214 58 72',
        hover: '219 82 94',
        focus: '219 82 94',
        active: '182 49 61',
        disabled: '99 35 47',
      },
      onColor: { default: '255 255 255' },
    },
  },
];

const rgb = (value: string) => `rgb(${value})`;

@Component({
  selector: 'et-hoerbar-colors-board',
  template: `
    @for (surface of surfaces; track surface.name) {
      <section [style.background]="rgb(surface.background)" [style.color]="rgb(surface.color)" class="surface">
        <strong>{{ surface.name }}</strong>
        <span [style.color]="rgb(surface.colorMuted ?? surface.color)">Gedämpft</span>
        <div class="chips">
          @for (theme of themes; track theme.name) {
            <span
              [style.background]="rgb(theme.primary.color.default)"
              [style.color]="rgb(theme.primary.onColor.default)"
              class="chip"
              >{{ theme.name }}</span
            >
          }
        </div>
      </section>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 12px;
    }
    .surface {
      display: grid;
      gap: 8px;
      padding: 16px;
      border-radius: 8px;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .chip {
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
    }
  `,
})
export default class DirectionComponent {
  protected readonly rgb = rgb;
  protected readonly surfaces = surfaceThemes;
  protected readonly themes = colorThemes;
}

export const switches = {} as const;
