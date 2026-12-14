import { Component } from '@angular/core';
import type { ColorTheme, SurfaceTheme } from '@ethlete/core';

/** Auf allen Flächen liest das Logo-Orange als Text zu schwach: dort tritt das dunklere Rost-Orange an seine Stelle. */
const readableBrand = { brand: 'brand-deep' };

export const surfaceThemes: SurfaceTheme[] = [
  {
    name: 'light-sunken',
    type: 'light',
    elevation: -1,
    background: '229 224 209',
    color: '31 61 43',
    colorMuted: '70 92 76',
    colorSubtle: '90 110 96',
    border: '178 182 166',
    colorThemeVariants: readableBrand,
  },
  {
    name: 'light',
    type: 'light',
    elevation: 0,
    isDefault: true,
    background: '246 243 236',
    color: '31 61 43',
    colorMuted: '80 102 86',
    colorSubtle: '100 118 104',
    border: '196 199 186',
    colorThemeVariants: readableBrand,
  },
  {
    name: 'light-elevated',
    type: 'light',
    elevation: 1,
    background: '230 225 208',
    color: '31 61 43',
    colorMuted: '70 92 76',
    colorSubtle: '90 110 96',
    border: '176 181 162',
    colorThemeVariants: readableBrand,
  },
  {
    name: 'light-elevated-2',
    type: 'light',
    elevation: 2,
    background: '210 204 182',
    color: '31 61 43',
    colorMuted: '60 80 66',
    colorSubtle: '78 98 84',
    border: '156 162 140',
    colorThemeVariants: readableBrand,
  },
];

export const colorThemes: ColorTheme[] = [
  {
    name: 'brand',
    isDefault: true,
    primary: {
      color: {
        default: '232 105 44',
        hover: '214 94 36',
        focus: '214 94 36',
        active: '205 90 34',
        disabled: '240 188 159',
      },
      onColor: { default: '0 0 0' },
    },
  },
  {
    name: 'brand-deep',
    primary: {
      color: { default: '120 46 8', hover: '104 40 7', focus: '104 40 7', active: '88 34 6', disabled: '214 184 166' },
      onColor: { default: '255 255 255' },
    },
  },
  {
    name: 'info',
    primary: {
      color: { default: '34 66 94', hover: '28 56 80', focus: '28 56 80', active: '22 46 66', disabled: '168 184 198' },
      onColor: { default: '255 255 255' },
    },
  },
  {
    name: 'success',
    type: 'success',
    primary: {
      color: { default: '18 76 44', hover: '14 64 37', focus: '14 64 37', active: '11 52 30', disabled: '160 190 172' },
      onColor: { default: '255 255 255' },
    },
  },
  {
    name: 'warning',
    type: 'warning',
    primary: {
      color: { default: '96 62 0', hover: '82 53 0', focus: '82 53 0', active: '68 44 0', disabled: '206 190 160' },
      onColor: { default: '255 255 255' },
    },
  },
  {
    name: 'error',
    type: 'error',
    primary: {
      color: {
        default: '130 24 44',
        hover: '112 20 38',
        focus: '112 20 38',
        active: '94 17 32',
        disabled: '216 168 176',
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
      <section
        [style.background]="rgb(surface.background)"
        [style.color]="rgb(surface.color)"
        [style.border-color]="rgb(surface.border ?? surface.color)"
        class="grid gap-[8px] rounded-[8px] border p-[16px]"
      >
        <strong>{{ surface.name }}</strong>
        <span [style.color]="rgb(surface.colorMuted ?? surface.color)">Gedämpft</span>
        <div class="flex flex-wrap gap-[8px]">
          @for (theme of themes; track theme.name) {
            <span
              [style.background]="rgb(theme.primary.color.default)"
              [style.color]="rgb(theme.primary.onColor.default)"
              class="rounded-[999px] px-[10px] py-[4px] text-[12px]"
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
  protected readonly rgb = rgb;
  protected readonly surfaces = surfaceThemes;
  protected readonly themes = colorThemes;
}

export const switches = {} as const;
