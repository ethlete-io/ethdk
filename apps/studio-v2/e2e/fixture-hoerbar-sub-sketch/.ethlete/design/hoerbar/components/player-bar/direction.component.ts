import { Component, computed, input, output } from '@angular/core';
import {
  ButtonComponent,
  IconDirective,
  PAUSE_ICON,
  PLAY_ICON,
  SliderComponent,
  provideIcons,
} from '@ethlete/components';
import type { Episode } from '@samples';

const SKIP_BACK = {
  name: 'skip-back',
  data: '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><text x="12" y="15.5" font-size="7.5" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">15</text></svg>',
};
const SKIP_FORWARD = {
  name: 'skip-forward',
  data: '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/><text x="12" y="15.5" font-size="7.5" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">30</text></svg>',
};
const MOON = {
  name: 'moon',
  data: '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
};

/** Player-Leiste: laufende Folge, Sprünge, Abspielen/Pause, Position, Tempo und Schlaftimer. Klebt unten an der Seite. */
@Component({
  selector: 'et-hoerbar-player-bar',
  template: `
    @if (episode(); as ep) {
      <section
        class="grid gap-3 border-t border-surface-border bg-surface-next-background px-5 py-3 font-sans text-surface-text @3xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] @3xl:items-center @3xl:gap-8 @4xl:px-12"
        aria-label="Player"
      >
        <div class="flex min-w-0 items-center gap-3">
          <img [src]="ep.cover" class="h-12 w-12 shrink-0 rounded-md object-cover" alt="" />
          <span class="grid min-w-0">
            <span class="truncate font-bold">{{ ep.title }}</span>
            <span class="truncate text-[14px] text-surface-text-muted">{{ ep.series }} · Folge {{ ep.number }}</span>
          </span>
        </div>
        <div class="grid gap-1">
          <div class="flex items-center justify-center gap-2">
            <button (click)="skip.emit(-15)" et-button variant="transparent" size="md" aria-label="15 Sekunden zurück">
              <i etIcon="skip-back"></i>
            </button>
            <button
              [attr.aria-label]="playing() ? 'Pause' : 'Abspielen'"
              (click)="playingChange.emit(!playing())"
              et-button
              variant="filled"
              size="lg"
            >
              <i [etIcon]="playing() ? 'et-pause' : 'et-play'"></i>
            </button>
            <button (click)="skip.emit(30)" et-button variant="transparent" size="md" aria-label="30 Sekunden vor">
              <i etIcon="skip-forward"></i>
            </button>
          </div>
          <div class="flex items-center gap-3 text-[13px] text-surface-text-muted">
            <span class="w-12 text-right tabular-nums">{{ elapsed() }}</span>
            <et-slider [value]="progress()" class="flex-1" aria-label="Position in der Folge" />
            <span class="w-12 tabular-nums">{{ total() }}</span>
          </div>
        </div>
        <div class="hidden items-center justify-end gap-2 @3xl:flex">
          <button (click)="speed.emit()" et-button variant="transparent" size="sm" aria-label="Abspieltempo">
            1,0×
          </button>
          <button (click)="sleepTimer.emit()" et-button variant="transparent" size="sm">
            <i etIcon="moon"></i>Schlaftimer
          </button>
        </div>
      </section>
    }
  `,
  imports: [ButtonComponent, IconDirective, SliderComponent],
  providers: [provideIcons(PLAY_ICON, PAUSE_ICON, SKIP_BACK, SKIP_FORWARD, MOON)],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
  `,
})
export class PlayerBar {
  readonly episode = input<Episode>();
  readonly playing = input(true);
  readonly playingChange = output<boolean>();
  readonly skip = output<number>();
  readonly speed = output<void>();
  readonly sleepTimer = output<void>();

  protected readonly progress = computed(() => Number(this.episode()?.progress ?? 0));
  private readonly seconds = computed(() => (parseInt(this.episode()?.duration ?? '', 10) || 0) * 60);
  protected readonly total = computed(() => formatTime(this.seconds()));
  protected readonly elapsed = computed(() => formatTime(Math.round((this.seconds() * this.progress()) / 100)));
}

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

@Component({
  selector: 'et-hoerbar-player-bar-board',
  template: `
    <div class="bg-surface-background pt-8">
      <et-hoerbar-player-bar [episode]="episode()" [playing]="playing()" />
    </div>
  `,
  imports: [PlayerBar],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
  `,
})
export default class DirectionComponent {
  readonly episode = input.required<Episode>();
  readonly playing = input(true);
}

export const switches = { playing: [true, false] } as const;
