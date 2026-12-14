import { Component, input } from '@angular/core';
import type { Series } from '@samples';

@Component({
  selector: 'et-hoerbar-series-info',
  template: `
    <div class="flex flex-col gap-4 pt-4 text-surface-text @3xl:flex-row @3xl:gap-8">
      <img
        [src]="series().cover"
        [alt]="'Cover ' + series().title"
        class="size-24 rounded-lg object-cover @3xl:size-32"
      />
      <div class="flex flex-col gap-2">
        <h2 class="text-[22px] font-extrabold">{{ series().title }}</h2>
        <p class="text-[14px] text-[var(--muted)]">
          {{ series().category === 'hoerspiel' ? 'Hörspiel' : 'Wissen' }} · {{ series().host }}
        </p>
        <p class="max-w-[60ch] text-[16px] leading-relaxed">{{ series().description }}</p>
      </div>
    </div>
  `,
  styles: `
    :host {
      --muted: color-mix(in srgb, var(--et-surface-text) 68%, var(--et-surface-background));
      display: block;
      container-type: inline-size;
      font-family: var(--et-font-family), sans-serif;
    }
  `,
})
export class SeriesInfo {
  series = input.required<Series>();
}

@Component({
  selector: 'et-hoerbar-series-info-board',
  template: `<et-hoerbar-series-info [series]="series()" />`,
  imports: [SeriesInfo],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      padding: 16px;
      background: var(--et-surface-background);
    }
  `,
})
export default class DirectionComponent {
  series = input.required<Series>();
}

export const switches = {} as const;
