import { Component, input } from '@angular/core';
import type { Episode } from '@samples';

@Component({
  selector: 'et-hoerbar-episode-card',
  template: `
    <a
      class="flex w-[148px] flex-col gap-2 text-surface-text @3xl:w-[200px]"
      href="/folge"
      data-et-action="opens:pages/folge"
    >
      <img
        [src]="episode().cover"
        [alt]="'Cover ' + episode().series"
        class="aspect-square w-full rounded-lg object-cover"
      />
      <span class="text-[15px] leading-snug font-semibold">{{ episode().title }}</span>
      <span class="text-[13px] text-[var(--muted)]">{{ episode().series }} · {{ episode().duration }}</span>
    </a>
  `,
  styles: `
    :host {
      --muted: color-mix(in srgb, var(--et-surface-text) 68%, var(--et-surface-background));
      display: block;
      font-family: var(--et-font-family), sans-serif;
    }
    :is(a, button, summary, [tabindex]:not([tabindex='-1'])):not([class^='et-'], [class*=' et-']):hover {
      filter: brightness(1.12);
    }
    :is(a, button, summary, [tabindex]:not([tabindex='-1'])):not([class^='et-'], [class*=' et-']):focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 2px;
    }
  `,
})
export class EpisodeCard {
  episode = input.required<Episode>();
}

@Component({
  selector: 'et-hoerbar-episode-card-board',
  template: `<et-hoerbar-episode-card [episode]="episode()" />`,
  imports: [EpisodeCard],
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
  episode = input.required<Episode>();
}

export const switches = {} as const;
