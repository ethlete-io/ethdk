import { Component } from '@angular/core';
import { ColorTheme, SurfaceTheme } from '@ethlete/core';

export const surfaceThemes: SurfaceTheme[] = [
  {
    name: 'dark',
    type: 'dark',
    elevation: 0,
    isDefault: true,
    background: '23 19 15',
    color: '243 233 220',
    colorMuted: '185 171 152',
    colorSubtle: '155 145 131',
    border: '72 64 56',
  },
  {
    name: 'dark-elevated',
    type: 'dark',
    elevation: 1,
    background: '40 33 27',
    color: '243 233 220',
    colorMuted: '192 179 161',
    colorSubtle: '163 153 139',
    border: '82 73 64',
    colorThemeVariants: { success: 'success-light', error: 'error-light' },
  },
  {
    name: 'dark-elevated-2',
    type: 'dark',
    elevation: 2,
    background: '60 51 42',
    color: '243 233 220',
    colorMuted: '200 188 171',
    colorSubtle: '172 162 148',
    border: '96 86 76',
    colorThemeVariants: {
      brand: 'brand-light',
      'brand-tertiary': 'brand-tertiary-light',
      success: 'success-light',
      error: 'error-light',
    },
  },
];

export const colorThemes: ColorTheme[] = [
  {
    name: 'brand',
    isDefault: true,
    primary: {
      color: {
        default: '224 161 72',
        hover: '230 176 100',
        focus: '230 176 100',
        active: '196 138 58',
        disabled: '103 76 38',
      },
      onColor: { default: '23 19 15' },
    },
  },
  {
    name: 'brand-light',
    primary: {
      color: {
        default: '238 190 122',
        hover: '242 202 146',
        focus: '242 202 146',
        active: '224 161 72',
        disabled: '110 86 52',
      },
      onColor: { default: '23 19 15' },
    },
  },
  {
    name: 'brand-secondary',
    primary: {
      color: {
        default: '243 233 220',
        hover: '248 241 232',
        focus: '248 241 232',
        active: '214 203 189',
        disabled: '96 90 82',
      },
      onColor: { default: '23 19 15' },
    },
  },
  {
    name: 'brand-tertiary',
    primary: {
      color: {
        default: '196 183 165',
        hover: '208 197 181',
        focus: '208 197 181',
        active: '170 157 140',
        disabled: '88 80 70',
      },
      onColor: { default: '23 19 15' },
    },
  },
  {
    name: 'brand-tertiary-light',
    primary: {
      color: {
        default: '214 203 188',
        hover: '224 215 202',
        focus: '224 215 202',
        active: '196 183 165',
        disabled: '92 85 76',
      },
      onColor: { default: '23 19 15' },
    },
  },
  {
    name: 'success',
    type: 'success',
    primary: {
      color: {
        default: '96 190 130',
        hover: '118 200 148',
        focus: '118 200 148',
        active: '78 166 110',
        disabled: '40 78 54',
      },
      onColor: { default: '23 19 15' },
    },
  },
  {
    name: 'success-light',
    primary: {
      color: {
        default: '138 212 164',
        hover: '158 220 180',
        focus: '158 220 180',
        active: '110 196 142',
        disabled: '50 86 62',
      },
      onColor: { default: '23 19 15' },
    },
  },
  {
    name: 'warning',
    type: 'warning',
    primary: {
      color: {
        default: '230 196 92',
        hover: '236 208 122',
        focus: '236 208 122',
        active: '204 172 74',
        disabled: '96 82 40',
      },
      onColor: { default: '23 19 15' },
    },
  },
  {
    name: 'error',
    type: 'error',
    primary: {
      color: {
        default: '236 128 112',
        hover: '240 148 134',
        focus: '240 148 134',
        active: '222 110 94',
        disabled: '104 52 44',
      },
      onColor: { default: '23 19 15' },
    },
  },
  {
    name: 'error-light',
    primary: {
      color: {
        default: '244 164 150',
        hover: '247 180 168',
        focus: '247 180 168',
        active: '236 136 120',
        disabled: '110 62 54',
      },
      onColor: { default: '23 19 15' },
    },
  },
];

const rgb = (value: string) => 'rgb(' + value + ')';

@Component({
  selector: 'et-hoerbar-colors-board',
  template: `
    @for (surface of SURFACES; track surface.name) {
      <section
        [style.background]="RGB(surface.background)"
        [style.color]="RGB(surface.color)"
        class="grid gap-2 p-4 rounded-[8px]"
      >
        <strong>{{ surface.name }}</strong>
        <span [style.color]="RGB(surface.colorMuted ?? surface.color)">Gedämpft</span>
        <div class="flex flex-wrap gap-2">
          @for (theme of THEMES; track theme.name) {
            <span
              [style.background]="RGB(theme.primary.color.default)"
              [style.color]="RGB(theme.primary.onColor.default)"
              class="py-1 px-[10px] rounded-full text-[12px]"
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
  `,
})
export default class DirectionComponent {
  protected readonly RGB = rgb;
  protected readonly SURFACES = surfaceThemes;
  protected readonly THEMES = colorThemes;
}

export const switches = {} as const;
