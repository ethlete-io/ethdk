import { Component, computed, input, model, signal } from '@angular/core';
import type { Episode } from '@samples';

@Component({
  selector: 'et-hoerbar-episode-hero',
  template: `
    <section class="flex flex-col gap-6 text-surface-text @3xl:flex-row @3xl:items-end @3xl:gap-12">
      <img
        [src]="episode().cover"
        [alt]="'Cover ' + episode().series"
        class="aspect-square w-full max-w-[420px] rounded-xl object-cover @3xl:w-[420px] @3xl:shrink-0"
      />
      <div class="flex flex-col gap-3 @3xl:gap-4 @3xl:pb-2">
        <a class="self-start text-[14px] font-semibold tracking-[0.1em] text-tone-fill uppercase" href="/reihe">
          {{ episode().series }}
        </a>
        <h1 class="text-[32px] leading-[1.05] font-extrabold tracking-[-0.02em] @3xl:text-[56px]">
          {{ episode().title }}
        </h1>
        <p class="text-[14px] text-[var(--muted)] @3xl:text-[15px]">
          Folge {{ episode().number }} · {{ episode().duration }} · {{ episode().published }}
        </p>
        <p class="max-w-[60ch] text-[16px] leading-relaxed @3xl:text-[18px]">{{ episode().description }}</p>
        <div class="mt-2 flex items-center gap-3">
          <button
            (click)="playing.set(!playing())"
            class="inline-flex items-center gap-2 rounded-full bg-tone-fill px-6 py-3 text-[16px] font-bold text-tone-on-fill"
            type="button"
          >
            <span aria-hidden="true">{{ playing() ? '❚❚' : '▶' }}</span>
            {{
              playing() ? 'Pause' : progress() === 100 ? 'Nochmal hören' : progress() > 0 ? 'Weiterhören' : 'Abspielen'
            }}
          </button>
          <button
            [attr.aria-pressed]="saved()"
            (click)="saved.set(!saved())"
            class="rounded-full border border-[var(--line)] px-5 py-3 text-[15px] font-semibold"
            type="button"
          >
            {{ saved() ? 'Gemerkt ✓' : 'Merken' }}
          </button>
        </div>
      </div>
    </section>
  `,
  styles: `
    :host {
      --muted: color-mix(in srgb, var(--et-surface-text) 68%, var(--et-surface-background));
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
export class EpisodeHero {
  episode = input.required<Episode>();
  /** Spielt gerade; geteilt mit der Player-Leiste. */
  playing = model(false);

  protected saved = signal(false);
  protected progress = computed(() => Number(this.episode().progress ?? 0));
}

@Component({
  selector: 'et-hoerbar-episode-hero-board',
  template: `<et-hoerbar-episode-hero [episode]="episode()" [playing]="playing()" />`,
  imports: [EpisodeHero],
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
  playing = input(false);
}

export const switches = { playing: [false, true] } as const;
