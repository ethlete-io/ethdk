import { Component, input } from '@angular/core';
import type { Series } from '@samples';

/** Kachel einer Reihe im Kategorie-Regal: quadratisches Cover, Titel und Sprecher bzw. Ensemble. */
@Component({
  selector: 'et-hoerbar-series-tile',
  template: `
    @if (seriesItem(); as s) {
      <a
        class="group no-underline grid w-[180px] content-start gap-2 rounded-md font-sans text-surface-text focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tone-fill"
        href="#"
      >
        <img
          [src]="s.cover"
          [alt]="'Cover ' + s.title"
          class="aspect-square w-full rounded-md object-cover opacity-90 transition-opacity group-hover:opacity-100 group-hover:outline-2 group-hover:outline-tone-fill"
        />
        <span class="font-bold group-hover:text-tone-text">{{ s.title }}</span>
        <span class="text-[14px] text-surface-text-muted">{{ s.host }}</span>
      </a>
    }
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class SeriesTile {
  readonly seriesItem = input<Series>();
}

@Component({
  selector: 'et-hoerbar-series-tile-board',
  template: `
    <div class="bg-surface-background p-5">
      <et-hoerbar-series-tile [seriesItem]="seriesItem() ?? series()" />
    </div>
  `,
  imports: [SeriesTile],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
  `,
})
export default class DirectionComponent {
  readonly seriesItem = input<Series>();
  /** Ältere Verdrahtung derselben Beispieldaten. */
  readonly series = input<Series>();
}

export const switches = {} as const;

export const consumerAction = 'Öffnet die Seite der Reihe; die App setzt den Link.';
