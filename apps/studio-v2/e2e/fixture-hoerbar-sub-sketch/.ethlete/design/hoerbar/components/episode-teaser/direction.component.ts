import { Component, input, output } from '@angular/core';
import { ButtonComponent, IconDirective, PLAY_ICON, provideIcons } from '@ethlete/components';
import type { Episode } from '@samples';

/** Großer Teaser einer neuen Folge: Cover, Reihe, Titel, Beschreibung und „Jetzt hören“. Eine Slide im Karussell der Startseite. */
@Component({
  selector: 'et-hoerbar-episode-teaser',
  template: `
    @if (episode(); as ep) {
      <article
        class="grid h-full overflow-hidden rounded-xl border border-surface-border bg-surface-background font-sans text-surface-text @3xl:h-[440px] @3xl:grid-cols-[440px_minmax(0,1fr)]"
      >
        <img
          [src]="ep.cover"
          [alt]="'Cover ' + ep.series"
          class="block aspect-square w-full object-cover @3xl:h-full"
        />
        <div class="flex flex-col justify-center gap-4 p-6 @3xl:p-12">
          <p class="m-0 text-[14px] font-semibold text-surface-text-muted">{{ ep.series }} · Folge {{ ep.number }}</p>
          <h3 class="m-0 font-heading text-[28px] leading-tight font-extrabold @3xl:text-[44px]">{{ ep.title }}</h3>
          <p class="m-0 max-w-[52ch] text-[17px] leading-relaxed text-surface-text-muted @3xl:text-[19px]">
            {{ ep.description }}
          </p>
          <div class="flex flex-wrap items-center gap-4 pt-2">
            <button (click)="play.emit()" et-button variant="filled" size="lg">
              <i etIcon="et-play"></i>
              Jetzt hören
            </button>
            <span class="text-[14px] text-surface-text-subtle">{{ ep.duration }} · {{ ep.published }}</span>
          </div>
        </div>
      </article>
    }
  `,
  imports: [ButtonComponent, IconDirective],
  providers: [provideIcons(PLAY_ICON)],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
  `,
})
export class EpisodeTeaser {
  readonly episode = input<Episode>();
  readonly play = output<void>();
}

@Component({
  selector: 'et-hoerbar-episode-teaser-board',
  template: `
    <div class="bg-surface-background p-5">
      <et-hoerbar-episode-teaser [episode]="episode()" />
    </div>
  `,
  imports: [EpisodeTeaser],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
  `,
})
export default class DirectionComponent {
  readonly episode = input.required<Episode>();
}

export const switches = {} as const;
