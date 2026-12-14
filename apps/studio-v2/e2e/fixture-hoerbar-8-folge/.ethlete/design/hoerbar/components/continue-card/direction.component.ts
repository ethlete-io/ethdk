import { Component, computed, input } from '@angular/core';
import { ProgressBarComponent } from '@ethlete/components';
import type { Episode } from '@samples';

@Component({
  selector: 'et-hoerbar-continue-card',
  template: `
    <a
      class="flex w-[260px] items-center gap-3 rounded-lg bg-[var(--raised)] p-2 text-surface-text @3xl:w-[340px]"
      href="/folge"
      data-et-action="opens:pages/folge"
    >
      <img
        [src]="episode().cover"
        [alt]="'Cover ' + episode().series"
        class="size-16 shrink-0 rounded-md object-cover @3xl:size-20"
      />
      <span class="flex min-w-0 grow flex-col gap-1 pr-2">
        <span class="truncate text-[15px] font-semibold">{{ episode().title }}</span>
        <span class="text-[13px] text-[var(--muted)]">noch {{ remaining() }} Min.</span>
        <et-progress-bar [value]="progress()" />
      </span>
    </a>
  `,
  imports: [ProgressBarComponent],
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
export class ContinueCard {
  episode = input.required<Episode>();

  protected progress = computed(() => Number(this.episode().progress ?? 0));
  protected remaining = computed(() => Math.round(parseInt(this.episode().duration, 10) * (1 - this.progress() / 100)));
}

@Component({
  selector: 'et-hoerbar-continue-card-board',
  template: `<et-hoerbar-continue-card [episode]="episode()" />`,
  imports: [ContinueCard],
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
