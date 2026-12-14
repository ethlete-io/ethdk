import { Component, computed, input } from '@angular/core';
import type { Episode } from '@samples';

/** Zeile in der Folgenliste einer Reihe: Nummer, Titel, Kurzbeschreibung, Fortschritt und Dauer; die laufende Folge ist hervorgehoben. */
@Component({
  selector: 'et-hoerbar-episode-row',
  template: `
    @if (episode(); as ep) {
      <a
        [class.bg-surface-next-background]="current()"
        [attr.aria-current]="current() ? 'page' : null"
        class="no-underline flex items-center gap-4 rounded-lg px-3 py-4 font-sans text-surface-text transition-colors hover:bg-surface-next-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tone-fill"
        href="#"
      >
        <span
          [class.text-tone-text]="current()"
          [class.text-surface-text-subtle]="!current()"
          class="w-8 shrink-0 text-center text-[18px] font-extrabold"
          >{{ ep.number }}</span
        >
        <span class="grid min-w-0 flex-1 gap-1">
          <span class="font-bold">{{ ep.title }}</span>
          <span class="line-clamp-1 text-[14px] text-surface-text-muted">{{ ep.description }}</span>
          @if (progress() > 0) {
            <span
              [attr.aria-valuenow]="progress()"
              class="mt-1 block h-1 w-full max-w-[200px] overflow-hidden rounded-full bg-surface-border"
              role="progressbar"
              aria-label="Gehört"
              aria-valuemin="0"
              aria-valuemax="100"
            >
              <span [style.width.%]="progress()" class="block h-full rounded-full bg-tone-fill"></span>
            </span>
          }
        </span>
        <span class="shrink-0 text-[14px] text-surface-text-muted">{{
          progress() === 100 ? 'Gehört' : ep.duration
        }}</span>
      </a>
    }
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class EpisodeRow {
  readonly episode = input<Episode>();
  /** Die Folge, deren Seite gerade offen ist. */
  readonly current = input(false);
  protected readonly progress = computed(() => Number(this.episode()?.progress ?? 0));
}

@Component({
  selector: 'et-hoerbar-episode-row-board',
  template: `
    <div class="bg-surface-background p-5">
      <et-hoerbar-episode-row [episode]="episode()" [current]="current()" />
    </div>
  `,
  imports: [EpisodeRow],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
  `,
})
export default class DirectionComponent {
  readonly episode = input.required<Episode>();
  readonly current = input(false);
}

export const switches = { current: [false, true] } as const;

export const consumerAction = 'Öffnet die Seite der Folge; die App setzt den Link.';
