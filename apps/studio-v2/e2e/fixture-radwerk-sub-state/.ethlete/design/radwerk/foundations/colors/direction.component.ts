import { Component } from '@angular/core';
import type { ColorTheme, SurfaceTheme } from '@ethlete/core';

export const surfaceThemes: SurfaceTheme[] = [
  {
    name: 'light-sunken',
    type: 'light',
    elevation: -1,
    background: '229 236 234',
    color: '19 48 43',
    colorMuted: '72 95 91',
    colorSubtle: '103 123 119',
    border: '195 206 203',
  },
  {
    name: 'light',
    type: 'light',
    elevation: 0,
    isDefault: true,
    background: '238 244 242',
    color: '19 48 43',
    colorMuted: '74 97 93',
    colorSubtle: '107 126 123',
    border: '203 213 210',
  },
  {
    name: 'light-elevated',
    type: 'light',
    elevation: 1,
    background: '225 232 230',
    color: '19 48 43',
    colorMuted: '71 94 90',
    colorSubtle: '101 122 118',
    border: '192 203 200',
  },
  {
    name: 'light-elevated-2',
    type: 'light',
    elevation: 2,
    background: '212 220 218',
    color: '19 48 43',
    colorMuted: '67 91 87',
    colorSubtle: '96 117 113',
    border: '181 192 190',
  },
];

export const colorThemes: ColorTheme[] = [
  {
    name: 'brand',
    isDefault: true,
    primary: {
      color: {
        default: '31 111 92',
        hover: '58 128 112',
        focus: '58 128 112',
        active: '26 94 78',
        disabled: '155 191 182',
      },
      onColor: { default: '255 255 255' },
    },
  },
  {
    name: 'brand-secondary',
    primary: {
      color: {
        default: '255 255 255',
        hover: '255 255 255',
        focus: '255 255 255',
        active: '217 217 217',
        disabled: '245 248 247',
      },
      onColor: { default: '0 0 0' },
    },
  },
  {
    name: 'brand-tertiary',
    primary: {
      color: {
        default: '213 226 222',
        hover: '218 229 226',
        focus: '218 229 226',
        active: '181 192 189',
        disabled: '228 237 234',
      },
      onColor: { default: '0 0 0' },
    },
  },
  {
    name: 'brand-quaternary',
    primary: {
      color: {
        default: '227 239 235',
        hover: '230 241 237',
        focus: '230 241 237',
        active: '193 203 200',
        disabled: '234 242 239',
      },
      onColor: { default: '0 0 0' },
    },
  },
  {
    name: 'brand-5',
    primary: {
      color: {
        default: '70 96 90',
        hover: '92 115 110',
        focus: '92 115 110',
        active: '60 82 77',
        disabled: '171 185 181',
      },
      onColor: { default: '255 255 255' },
    },
  },
  {
    name: 'brand-6',
    primary: {
      color: {
        default: '163 35 27',
        hover: '174 61 54',
        focus: '174 61 54',
        active: '139 30 23',
        disabled: '208 160 156',
      },
      onColor: { default: '255 255 255' },
    },
  },
  {
    name: 'brand-7',
    primary: {
      color: {
        default: '251 233 230',
        hover: '251 236 233',
        focus: '251 236 233',
        active: '213 198 196',
        disabled: '243 240 237',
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
        disabled: '161 210 184',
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
        disabled: '232 210 161',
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
        disabled: '228 170 174',
      },
      onColor: { default: '255 255 255' },
    },
  },
];

const rgb = (value: string) => `rgb(${value})`;

@Component({
  selector: 'et-radwerk-colors-board',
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
