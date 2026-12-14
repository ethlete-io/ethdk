import { Component, input } from '@angular/core';
import type { Episode } from '@samples';

@Component({
  selector: 'et-hoerbar-episode-list-item',
  template: `
    <a
      [attr.aria-current]="current() ? 'page' : null"
      class="flex items-center gap-4 py-4 text-surface-text"
      href="/folge"
      data-et-action="opens:pages/folge"
    >
      <span
        [class]="current() ? 'bg-tone-fill text-tone-on-fill' : 'bg-[var(--raised)]'"
        class="grid size-10 shrink-0 place-items-center rounded-full text-[15px] font-bold"
        >{{ episode().number }}</span
      >
      <span class="flex min-w-0 grow flex-col gap-1">
        <span class="text-[16px] font-semibold">{{ episode().title }}</span>
        <span class="line-clamp-2 text-[14px] text-[var(--muted)]">{{ episode().description }}</span>
      </span>
      <span class="shrink-0 text-[14px] text-[var(--muted)]">{{
        episode().progress === '100' ? 'Gehört' : episode().duration
      }}</span>
    </a>
  `,
  styles: `
    :host {
      --muted: color-mix(in srgb, var(--et-surface-text) 68%, var(--et-surface-background));
      --raised: color-mix(in srgb, var(--et-surface-text) 7%, var(--et-surface-background));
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
export class EpisodeListItem {
  episode = input.required<Episode>();
  /** Die gerade geöffnete Folge: orange markiert. */
  current = input(false);
}

@Component({
  selector: 'et-hoerbar-episode-list-item-board',
  template: `<et-hoerbar-episode-list-item [episode]="episode()" [current]="current()" />`,
  imports: [EpisodeListItem],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      padding: 0 16px;
      background: var(--et-surface-background);
    }
  `,
})
export default class DirectionComponent {
  episode = input.required<Episode>();
  current = input(false);
}

export const switches = { current: [false, true] } as const;
