import { Component, input } from '@angular/core';

@Component({
  selector: 'et-radwerk-booking-section',
  template: `
    <section [class.current]="current()" class="flex flex-col gap-4 p-5 text-surface-text @[640px]:p-7">
      <h2 class="text-[19px] font-semibold">{{ title() }}</h2>
      <ng-content />
    </section>
  `,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      font-family: var(--et-font-family), sans-serif;
    }
    :host + :host {
      border-top: 1px solid var(--et-surface-border);
    }
    .current {
      background: color-mix(in srgb, var(--et-tone-fill) 8%, var(--et-surface-next-background));
    }
  `,
})
export class BookingSection {
  /** Überschrift des Schritts, z. B. „Rad-Typ“. */
  readonly title = input('Datum und Uhrzeit');
  /** Der Schritt, an dem man gerade ist: leicht getönt. */
  readonly current = input(false);
}

export const switches = { current: [false, true] } as const;

@Component({
  selector: 'et-radwerk-booking-section-board',
  template: `
    <div class="bg-surface-background p-5">
      <div class="flex flex-col overflow-hidden rounded-xl border border-surface-border bg-surface-next-background">
        <et-radwerk-booking-section [current]="current()" title="Datum und Uhrzeit">
          <p class="text-[15px] text-surface-text-muted">Inhalt des Schritts, z. B. Datum und Uhrzeit.</p>
        </et-radwerk-booking-section>
      </div>
    </div>
  `,
  imports: [BookingSection],
})
export default class DirectionComponent {
  readonly current = input(false);
}
