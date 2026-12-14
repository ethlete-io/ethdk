import { Component, input, model } from '@angular/core';
import { ChipComponent } from '@ethlete/components';
import type { Order } from '@samples';

type Filter = 'alle' | 'offen' | 'in Arbeit' | 'fertig';

@Component({
  selector: 'et-radwerk-status-filter',
  template: `
    <div class="flex flex-wrap gap-2" role="group" aria-label="Nach Status filtern">
      @for (f of filters; track f.value) {
        <et-chip
          [class.bg-tone-fill]="value() === f.value"
          [class.text-tone-on-fill]="value() === f.value"
          [attr.aria-pressed]="value() === f.value"
          (click)="value.set(f.value)"
          class="text-[15px]"
          >{{ f.label }} · {{ anzahl(f.value) }}</et-chip
        >
      }
    </div>
  `,
  imports: [ChipComponent],
  styles: `
    :host {
      display: block;
      font-family: var(--et-font-family), sans-serif;
    }
  `,
})
export class StatusFilter {
  /** Alle Aufträge, für die Anzahl je Status. */
  readonly orders = input.required<Order[]>();
  /** Der gewählte Status; die Seite filtert ihre Liste damit. */
  readonly value = model<Filter>('alle');

  readonly filters: { value: Filter; label: string }[] = [
    { value: 'alle', label: 'Alle' },
    { value: 'offen', label: 'Offen' },
    { value: 'in Arbeit', label: 'In Arbeit' },
    { value: 'fertig', label: 'Fertig' },
  ];

  anzahl(f: Filter): number {
    return f === 'alle' ? this.orders().length : this.orders().filter((o) => o.status === f).length;
  }
}

export const switches = { value: ['alle', 'offen', 'in Arbeit', 'fertig'] } as const;

@Component({
  selector: 'et-radwerk-status-filter-board',
  template: `<div class="bg-surface-background p-6">
    <et-radwerk-status-filter [orders]="orders()" [value]="value()" />
  </div>`,
  imports: [StatusFilter],
})
export default class DirectionComponent {
  readonly orders = input.required<Order[]>();
  readonly value = input<Filter>('alle');
}
