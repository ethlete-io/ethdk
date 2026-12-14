import { Component, computed, input } from '@angular/core';
import {
  CarouselDirective,
  CarouselItemDirective,
  ScrollableButtonsDirective,
  ScrollableComponent,
  ScrollableNavigationDirective,
} from '@ethlete/components';
import type { Episode, Series } from '@samples';
import { ContinueTile } from '@design/components/continue-tile';
import { EpisodeTeaser } from '@design/components/episode-teaser';
import { Header } from '@design/components/header';
import { SeriesCard } from '@design/components/series-card';

@Component({
  selector: 'et-hoerbar-home',
  template: `
    <h2 id="neu" class="m-0 mb-4 text-[14px] font-bold uppercase tracking-[0.12em] text-surface-text-subtle">
      Neu erschienen
    </h2>
  `,
  styles: `
    :host {
      display: contents;
    }

    .row {
      scrollbar-width: none;
    }
  `,
})
export class Home {}

@Component({
  selector: 'et-variant-hoerbar-pages-home-a',
  template: `
    <div class="min-h-full bg-surface-background font-sans text-[16px] text-surface-text">
      <et-hoerbar-header active="entdecken" />

      <!-- hero carousel: neue Folgen -->
      <section class="px-5 pt-4 @4xl:px-12" aria-labelledby="neu">
        <h2 id="neu" class="m-0 mb-4 text-[14px] font-bold uppercase tracking-[0.12em] text-surface-text-subtle">
          Neu erschienen
        </h2>
        <et-scrollable class="block" etCarousel etScrollableNavigation etScrollableButtons scrollableClass="gap-4">
          @for (ep of newEpisodes(); track ep.title) {
            <et-hoerbar-episode-teaser [episode]="ep" class="w-full shrink-0" etCarouselItem />
          }
        </et-scrollable>
      </section>

      <!-- weiterhören -->
      <section class="pt-12" aria-labelledby="weiter">
        <h2 id="weiter" class="m-0 mb-4 px-5 font-heading text-[22px] font-extrabold @4xl:px-12">Weiterhören</h2>
        <et-scrollable class="row block px-5 @4xl:px-12" scrollableClass="gap-4">
          @for (ep of continueEpisodes(); track ep.title) {
            <et-hoerbar-continue-tile [episode]="ep" class="shrink-0" />
          }
        </et-scrollable>
      </section>

      <!-- reihen nach kategorien -->
      @for (cat of categories; track cat.key) {
        <section [attr.aria-labelledby]="'cat-' + cat.key" class="pt-12 last:pb-16">
          <div class="mb-4 flex items-baseline justify-between gap-4 px-5 @4xl:px-12">
            <h2 [id]="'cat-' + cat.key" class="m-0 font-heading text-[22px] font-extrabold">{{ cat.label }}</h2>
            <a class="no-underline text-[14px] font-semibold text-surface-text-muted hover:text-surface-text" href="#"
              >Alle ansehen</a
            >
          </div>
          <et-scrollable class="row block px-5 @4xl:px-12" scrollableClass="gap-5">
            @for (s of seriesIn(cat.key); track s.title) {
              <et-hoerbar-series-card [seriesItem]="s" class="shrink-0" />
            }
          </et-scrollable>
        </section>
      }
    </div>
  `,
  imports: [
    CarouselDirective,
    CarouselItemDirective,
    ContinueTile,
    EpisodeTeaser,
    Header,
    ScrollableButtonsDirective,
    ScrollableComponent,
    ScrollableNavigationDirective,
    SeriesCard,
  ],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    .row {
      scrollbar-width: none;
    }
  `,
})
export default class DirectionComponent {
  readonly episodes = input<Episode[]>([]);
  readonly series = input<Series[]>([]);

  protected readonly categories = [
    { key: 'hoerspiel', label: 'Hörspiele' },
    { key: 'wissen', label: 'Wissen' },
  ];

  protected readonly newEpisodes = computed(() =>
    [...this.episodes()].sort((a, b) => toTime(b.published) - toTime(a.published)).slice(0, 5),
  );
  protected readonly continueEpisodes = computed(() =>
    this.episodes().filter((e) => e.progress && e.progress !== '100'),
  );

  protected seriesIn(key: string) {
    const list = this.series();
    return Array.isArray(list) ? list.filter((s) => s.category === key) : [];
  }
}

function toTime(date: string) {
  const [d = 1, m = 1, y = 2000] = date.split('.').map(Number);
  return new Date(y, m - 1, d).getTime();
}

export const switches = {} as const;

export const consumerAction = 'Navigation zu Reihen und Folgen sowie Abspielen verdrahtet die App.';
