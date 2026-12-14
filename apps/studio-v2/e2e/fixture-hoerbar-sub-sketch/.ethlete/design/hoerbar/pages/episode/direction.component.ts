import { Component, computed, input } from '@angular/core';
import { ButtonComponent, IconDirective, PLAY_ICON, PLUS_ICON, provideIcons } from '@ethlete/components';
import type { Episode, Series } from '@samples';
import { EpisodeRow } from '@design/components/episode-row';
import { Header } from '@design/components/header';
import { PlayerBar } from '@design/components/player-bar';

@Component({
  selector: 'et-hoerbar-episode',
  template: ` <et-hoerbar-header [back]="true" /> `,
  imports: [ButtonComponent, EpisodeRow, Header, IconDirective, PlayerBar],
  styles: `
    :host {
      display: contents;
    }

    .row + .row {
      border-top: 1px solid var(--et-surface-border);
    }
  `,
})
export class Episode {}

@Component({
  selector: 'et-hoerbar-episode-board',
  template: `
    <div class="flex min-h-full flex-col bg-surface-background font-sans text-[16px] text-surface-text">
      <et-hoerbar-header [back]="true" />

      @if (episode(); as ep) {
        <main
          class="grid flex-1 gap-10 px-5 pt-4 pb-12 @3xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)] @3xl:gap-16 @4xl:px-12"
        >
          <!-- cover -->
          <img [src]="ep.cover" [alt]="'Cover ' + ep.series" class="aspect-square w-full rounded-xl object-cover" />

          <div class="grid content-start gap-10">
            <!-- episode info -->
            <section class="grid gap-4">
              <p class="m-0 text-[15px] font-semibold text-surface-text-muted">
                {{ ep.series }} · Folge {{ ep.number }}
              </p>
              <h1 class="m-0 font-heading text-[32px] leading-tight font-extrabold @3xl:text-[44px]">{{ ep.title }}</h1>
              <p class="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[15px] text-surface-text-subtle">
                <span>{{ ep.duration }}</span>
                <span>Erschienen am {{ ep.published }}</span>
                @if (seriesInfo(); as s) {
                  <span>{{ s.host }}</span>
                }
              </p>
              <div class="flex flex-wrap items-center gap-3 pt-2">
                <button et-button variant="filled" size="lg">
                  <i etIcon="et-play"></i>
                  {{
                    progress() > 0 && progress() < 100
                      ? 'Weiterhören'
                      : progress() === 100
                        ? 'Nochmal hören'
                        : 'Abspielen'
                  }}
                </button>
                <button et-button variant="outline" size="lg">
                  <i etIcon="et-plus"></i>
                  Merken
                </button>
              </div>
              <p class="m-0 max-w-[60ch] text-[18px] leading-relaxed">{{ ep.description }}</p>
              @if (seriesInfo(); as s) {
                <p class="m-0 max-w-[60ch] text-[16px] leading-relaxed text-surface-text-muted">
                  Über die Reihe: {{ s.description }}
                </p>
              }
            </section>

            <!-- episode list -->
            <section aria-labelledby="folgen">
              <h2 id="folgen" class="m-0 mb-2 font-heading text-[22px] font-extrabold">
                Alle Folgen von {{ ep.series }}
              </h2>
              <ol class="m-0 grid list-none p-0">
                @for (item of seriesEpisodes(); track item.number) {
                  <li class="row">
                    <et-hoerbar-episode-row [episode]="item" [current]="item.number === ep.number" />
                  </li>
                }
              </ol>
            </section>
          </div>
        </main>

        <et-hoerbar-player-bar [episode]="ep" class="sticky bottom-0 z-10" />
      }
    </div>
  `,
  imports: [ButtonComponent, EpisodeRow, Header, IconDirective, PlayerBar],
  providers: [provideIcons(PLAY_ICON, PLUS_ICON)],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    .row + .row {
      border-top: 1px solid var(--et-surface-border);
    }
  `,
})
export default class DirectionComponent {
  readonly episode = input<Episode>();
  readonly episodes = input<Episode[]>([]);
  readonly series = input<Series[]>([]);

  protected readonly seriesInfo = computed(() => this.series().find((s) => s.title === this.episode()?.series));
  protected readonly seriesEpisodes = computed(() =>
    this.episodes()
      .filter((e) => e.series === this.episode()?.series)
      .sort((a, b) => Number(a.number) - Number(b.number)),
  );
  protected readonly progress = computed(() => Number(this.episode()?.progress ?? 0));
}

export const switches = {} as const;

export const consumerAction = 'Navigation, Abspielen, Merken und Player-Steuerung verdrahtet die App.';
