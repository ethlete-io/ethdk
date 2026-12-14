import { Component, computed, input, signal } from '@angular/core';
import { TabComponent, TabGroupComponent } from '@ethlete/components';
import { EpisodeHero } from '@design/components/episode-hero';
import { EpisodeList } from '@design/components/episode-list';
import { MainNavigation } from '@design/components/main-navigation';
import { PlayerBar } from '@design/components/player-bar';
import { SeriesInfo } from '@design/components/series-info';
import type { Episode, Series } from '@samples';

@Component({
  selector: 'et-variant-hoerbar-pages-folge-a',
  template: `
    <et-hoerbar-main-navigation />

    <main
      class="mx-auto flex max-w-[1280px] flex-col gap-8 px-4 pt-5 pb-10 @3xl:gap-12 @3xl:px-10 @3xl:pt-10 @3xl:pb-16"
    >
      <a class="self-start text-[14px] font-semibold text-[var(--muted)]" href="/">← Zurück zur Startseite</a>

      <et-hoerbar-episode-hero [(playing)]="playing" [episode]="episode()" />

      <et-tab-group size="md">
        <et-tab label="Folgen">
          <et-hoerbar-episode-list [episodes]="seriesEpisodes()" [current]="episode()" />
        </et-tab>
        <et-tab label="Über die Reihe">
          @if (currentSeries(); as s) {
            <et-hoerbar-series-info [series]="s" />
          }
        </et-tab>
      </et-tab-group>
    </main>

    <et-hoerbar-player-bar [(playing)]="playing" [episode]="episode()" class="sticky bottom-0 z-10" />
  `,
  imports: [TabGroupComponent, TabComponent, MainNavigation, EpisodeHero, EpisodeList, SeriesInfo, PlayerBar],
  styles: `
    :host {
      --muted: color-mix(in srgb, var(--et-surface-text) 68%, var(--et-surface-background));
      display: block;
      container-type: inline-size;
      min-height: 100%;
      font-family: var(--et-font-family), sans-serif;
      background: var(--et-surface-background);
      color: var(--et-surface-text);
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
export default class DirectionComponent {
  episode = input.required<Episode>();
  episodes = input.required<Episode[]>();
  series = input.required<Series[]>();

  /** Geteilt zwischen Kopfbereich und Player-Leiste. */
  protected playing = signal(false);

  protected seriesEpisodes = computed(() =>
    this.episodes()
      .filter((e) => e.series === this.episode().series)
      .sort((x, y) => Number(x.number) - Number(y.number)),
  );

  protected currentSeries = computed(() => this.series().find((s) => s.title === this.episode().series));
}

export const switches = {} as const;
