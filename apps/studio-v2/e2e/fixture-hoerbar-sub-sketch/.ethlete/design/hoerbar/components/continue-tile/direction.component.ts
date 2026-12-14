import { Component, input } from '@angular/core';
import type { Episode } from '@samples';

/** Kachel „Weiterhören“: kleines Cover, Titel, Reihe und Hörfortschritt einer angefangenen Folge. */
@Component({
  selector: 'et-hoerbar-continue-tile',
  template: `
    @if (episode(); as ep) {
      <a
        class="no-underline flex w-[300px] items-center gap-4 rounded-lg border border-surface-border bg-surface-background p-3 font-sans text-surface-text transition-colors hover:border-tone-fill hover:bg-surface-next-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tone-fill"
        href="#"
      >
        <img [src]="ep.cover" [alt]="'Cover ' + ep.series" class="h-16 w-16 shrink-0 rounded-sm object-cover" />
        <span class="grid min-w-0 flex-1 gap-1">
          <span class="truncate font-bold">{{ ep.title }}</span>
          <span class="truncate text-[14px] text-surface-text-muted">{{ ep.series }} · Folge {{ ep.number }}</span>
          <span
            [attr.aria-valuenow]="progress()"
            class="mt-1 block h-1 w-full overflow-hidden rounded-full bg-surface-border"
            role="progressbar"
            aria-label="Gehört"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <span [style.width.%]="progress()" class="block h-full rounded-full bg-tone-fill"></span>
          </span>
        </span>
      </a>
    }
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class ContinueTile {
  readonly episode = input<Episode>();
  protected progress() {
    return Number(this.episode()?.progress ?? 0);
  }
}

@Component({
  selector: 'et-hoerbar-continue-tile-board',
  template: `
    <div class="bg-surface-background p-5">
      <et-hoerbar-continue-tile [episode]="episode()" />
    </div>
  `,
  imports: [ContinueTile],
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

export const consumerAction = 'Öffnet die Folgenseite; die App setzt den Link.';
