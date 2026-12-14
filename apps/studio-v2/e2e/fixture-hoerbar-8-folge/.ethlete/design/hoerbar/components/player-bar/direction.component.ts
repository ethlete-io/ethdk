import { Component, computed, input, model, output } from '@angular/core';
import { ProgressBarComponent } from '@ethlete/components';
import { SkipButton } from '@design/components/skip-button';
import type { Episode } from '@samples';

@Component({
  selector: 'et-hoerbar-player-bar',
  template: `
    <aside class="block border-t border-[var(--line)] bg-[var(--raised)] text-surface-text" aria-label="Player">
      <et-progress-bar [value]="progress()" class="block" />
      <div class="mx-auto flex max-w-[1280px] items-center gap-3 px-4 py-3 @3xl:gap-6 @3xl:px-10">
        <img [src]="episode().cover" class="size-12 shrink-0 rounded-md object-cover" alt="" />
        <div class="flex min-w-0 grow flex-col">
          <span class="truncate text-[15px] font-semibold">{{ episode().title }}</span>
          <span class="truncate text-[13px] text-[var(--muted)]"
            >{{ episode().series }} · {{ progress() === 100 ? 'gehört' : 'noch ' + remaining() + ' Min.' }}</span
          >
        </div>
        <et-hoerbar-skip-button [seconds]="-15" (skip)="seek.emit($event)" class="hidden @3xl:block" />
        <button
          [attr.aria-label]="playing() ? 'Pause' : 'Abspielen'"
          (click)="playing.set(!playing())"
          class="grid size-12 shrink-0 place-items-center rounded-full bg-tone-fill text-[18px] text-tone-on-fill"
          type="button"
        >
          {{ playing() ? '❚❚' : '▶' }}
        </button>
        <et-hoerbar-skip-button [seconds]="30" (skip)="seek.emit($event)" class="hidden @3xl:block" />
      </div>
    </aside>
  `,
  imports: [ProgressBarComponent, SkipButton],
  styles: `
    :host {
      --muted: color-mix(in srgb, var(--et-surface-text) 68%, var(--et-surface-background));
      --raised: color-mix(in srgb, var(--et-surface-text) 7%, var(--et-surface-background));
      --line: color-mix(in srgb, var(--et-surface-text) 12%, var(--et-surface-background));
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
export class PlayerBar {
  episode = input.required<Episode>();
  /** Spielt gerade; geteilt mit dem Kopfbereich der Folgenseite. */
  playing = model(false);
  /** Spulen in Sekunden (−15 / +30); der Audio-Player der App setzt es um. */
  seek = output<number>();

  protected progress = computed(() => Number(this.episode().progress ?? 0));
  protected remaining = computed(() => Math.round(parseInt(this.episode().duration, 10) * (1 - this.progress() / 100)));
}

@Component({
  selector: 'et-hoerbar-player-bar-board',
  template: `<et-hoerbar-player-bar [episode]="episode()" [playing]="playing()" />`,
  imports: [PlayerBar],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      background: var(--et-surface-background);
    }
  `,
})
export default class DirectionComponent {
  episode = input.required<Episode>();
  playing = input(false);
}

export const switches = { playing: [false, true] } as const;
