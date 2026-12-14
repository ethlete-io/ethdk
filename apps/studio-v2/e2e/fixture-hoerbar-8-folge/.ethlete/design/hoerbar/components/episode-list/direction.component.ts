import { Component, computed, input } from '@angular/core';
import { EpisodeListItem } from '@design/components/episode-list-item';
import type { Episode } from '@samples';

@Component({
  selector: 'et-hoerbar-episode-list',
  template: `
    <ol class="flex flex-col pt-2 text-surface-text">
      @for (e of episodes(); track e.number) {
        <li class="border-b border-[var(--line)] last:border-b-0">
          <et-hoerbar-episode-list-item [episode]="e" [current]="e.number === current()?.number" />
        </li>
      }
    </ol>
  `,
  imports: [EpisodeListItem],
  styles: `
    :host {
      --line: color-mix(in srgb, var(--et-surface-text) 12%, var(--et-surface-background));
      display: block;
      font-family: var(--et-font-family), sans-serif;
    }
  `,
})
export class EpisodeList {
  /** Die Folgen einer Reihe, in Reihenfolge. */
  episodes = input.required<Episode[]>();
  /** Die gerade geöffnete Folge; wird hervorgehoben. */
  current = input<Episode | null>(null);
}

@Component({
  selector: 'et-hoerbar-episode-list-board',
  template: `<et-hoerbar-episode-list [episodes]="seriesEpisodes()" [current]="episode()" />`,
  imports: [EpisodeList],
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
  episodes = input.required<Episode[]>();

  protected seriesEpisodes = computed(() =>
    this.episodes()
      .filter((e) => e.series === this.episode().series)
      .sort((x, y) => Number(x.number) - Number(y.number)),
  );
}

export const switches = {} as const;
