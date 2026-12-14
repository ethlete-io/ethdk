import { Component, input } from '@angular/core';
import type { Episode } from '@samples';

@Component({
  selector: 'et-hoerbar-new-episode-slide',
  template: `
    <a
      class="flex items-center gap-4 rounded-xl bg-[var(--raised)] p-3 text-surface-text @3xl:gap-10 @3xl:p-6"
      href="/folge"
      data-et-action="opens:pages/folge"
    >
      <img
        [src]="episode().cover"
        [alt]="'Cover ' + episode().series"
        class="aspect-square w-[112px] shrink-0 rounded-lg object-cover @3xl:w-[260px]"
      />
      <span class="flex min-w-0 flex-col gap-1 @3xl:gap-3">
        <span class="text-[13px] text-[var(--muted)] @3xl:text-[15px]"
          >{{ episode().series }} · Folge {{ episode().number }}</span
        >
        <span class="text-[19px] leading-tight font-extrabold @3xl:text-[44px]">{{ episode().title }}</span>
        <span class="hidden max-w-[52ch] text-[17px] leading-normal text-[var(--muted)] @3xl:block">{{
          episode().description
        }}</span>
        <span class="mt-1 flex items-center gap-2 text-[13px] font-semibold @3xl:mt-3 @3xl:text-[15px]">
          <span
            class="grid size-7 place-items-center rounded-full bg-tone-fill text-[12px] text-tone-on-fill @3xl:size-11 @3xl:text-[16px]"
            aria-hidden="true"
            >▶</span
          >
          {{ episode().duration }}
        </span>
      </span>
    </a>
  `,
  styles: `
    :host {
      --muted: color-mix(in srgb, var(--et-surface-text) 68%, var(--et-surface-background));
      --raised: color-mix(in srgb, var(--et-surface-text) 7%, var(--et-surface-background));
      display: block;
      container-type: inline-size;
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
export class NewEpisodeSlide {
  episode = input.required<Episode>();
}

@Component({
  selector: 'et-hoerbar-new-episode-slide-board',
  template: `<et-hoerbar-new-episode-slide [episode]="episode()" />`,
  imports: [NewEpisodeSlide],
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
