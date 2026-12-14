import { Component } from '@angular/core';
import type { ColorTheme, SurfaceTheme } from '@ethlete/core';
import { LogoMark } from '@design/foundations/logo';

export const surfaceThemes: SurfaceTheme[] = [
  {
    name: 'dark',
    type: 'dark',
    elevation: 0,
    isDefault: true,
    background: '21 17 14',
    color: '243 232 216',
    colorMuted: '188 178 166',
    colorSubtle: '154 146 135',
    border: '68 60 52',
  },
  {
    name: 'dark-elevated',
    type: 'dark',
    elevation: 1,
    background: '40 34 29',
    color: '243 232 216',
    colorMuted: '194 184 171',
    colorSubtle: '163 154 142',
    border: '84 75 66',
  },
];

export const colorThemes: ColorTheme[] = [
  {
    name: 'brand',
    isDefault: true,
    primary: {
      color: {
        default: '227 162 79',
        hover: '233 176 104',
        focus: '233 176 104',
        active: '196 139 66',
        disabled: '103 75 40',
      },
      onColor: { default: '21 17 14' },
    },
  },
  {
    name: 'success',
    type: 'success',
    primary: {
      color: {
        default: '146 196 146',
        hover: '163 207 163',
        focus: '163 207 163',
        active: '124 172 124',
        disabled: '56 74 56',
      },
      onColor: { default: '21 17 14' },
    },
  },
  {
    name: 'warning',
    type: 'warning',
    primary: {
      color: {
        default: '222 196 104',
        hover: '229 207 128',
        focus: '229 207 128',
        active: '190 166 86',
        disabled: '94 84 48',
      },
      onColor: { default: '21 17 14' },
    },
  },
  {
    name: 'error',
    type: 'error',
    primary: {
      color: {
        default: '238 142 128',
        hover: '243 162 150',
        focus: '243 162 150',
        active: '216 118 106',
        disabled: '98 50 45',
      },
      onColor: { default: '21 17 14' },
    },
  },
];

const rgb = (value: string) => `rgb(${value})`;

@Component({
  selector: 'et-hoerbar-colors-board',
  imports: [LogoMark],
  template: `
    @for (surface of surfaces; track surface.name) {
      <section
        [style.background]="rgb(surface.background)"
        [style.color]="rgb(surface.color)"
        [style.border-color]="rgb(surface.border ?? surface.color)"
        class="grid gap-3 rounded-2xl p-6"
      >
        <div class="flex flex-wrap items-center justify-between gap-4">
          <strong class="text-lg font-bold">{{ surface.name }}</strong>
          @if (surface.isDefault) {
            <et-logo-mark style="height: 32px" />
          }
        </div>
        <span>Nachtschicht – eine Hörspielreihe für späte Stunden</span>
        <span [style.color]="rgb(surface.colorMuted ?? surface.color)">Gedämpft: 42 Min · Folge 3</span>
        <span [style.color]="rgb(surface.colorSubtle ?? surface.color)">Dezent: vor 2 Tagen erschienen</span>
        <div [style.background]="rgb(surface.border ?? surface.color)" class="h-px"></div>
        <div class="flex flex-wrap gap-2">
          @for (theme of themes; track theme.name) {
            <span
              [style.background]="rgb(theme.primary.color.default)"
              [style.color]="rgb(theme.primary.onColor.default)"
              class="rounded-full px-3 py-1 text-sm font-semibold"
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
      font-family: 'Nunito', sans-serif;
    }
  `,
})
export default class DirectionComponent {
  protected readonly rgb = rgb;
  protected readonly surfaces = surfaceThemes;
  protected readonly themes = colorThemes;
}

export const switches = {} as const;
