import { Component, input, output } from '@angular/core';
import { BadgeComponent } from '@ethlete/components';
import type { Order } from '@samples';

@Component({
  selector: 'et-radwerk-order-item',
  template: `
    <button
      (click)="select.emit(order())"
      class="flex w-full flex-col gap-2 rounded-lg border border-surface-border bg-surface-next-background p-4 text-left text-surface-text hover:border-tone-fill focus-visible:border-tone-fill"
      type="button"
    >
      <span class="flex items-center justify-between gap-3">
        <span class="text-[16px] font-semibold">{{ order().customer }}</span>
        <et-badge
          [variant]="statusVariant()"
          [class.text-surface-text]="order().status === 'in Arbeit'"
          class="text-[13px] font-semibold"
          size="md"
          >{{ order().status }}</et-badge
        >
      </span>
      <span class="text-[15px]">{{ order().bike }} · {{ order().services }}</span>
      <span class="text-[14px] text-surface-text-muted tabular-nums">{{ order().date }}, {{ order().time }} Uhr</span>
    </button>
  `,
  imports: [BadgeComponent],
  styles: `
    :host {
      display: block;
      font-family: var(--et-font-family), sans-serif;
    }
  `,
})
export class OrderItem {
  readonly order = input.required<Order>();
  /** Klick auf die Karte öffnet die Details. */
  readonly select = output<Order>();

  /** offen: Umriss, in Arbeit: getönt, fertig: gefüllt – der Text nennt den Status. */
  statusVariant(): 'outline' | 'tonal' | 'filled' {
    const s = this.order().status;
    return s === 'offen' ? 'outline' : s === 'in Arbeit' ? 'tonal' : 'filled';
  }
}

export const switches = {} as const;

@Component({
  selector: 'et-radwerk-order-item-board',
  template: `<div class="bg-surface-background p-5"><et-radwerk-order-item [order]="order()" /></div>`,
  imports: [OrderItem],
})
export default class DirectionComponent {
  readonly order = input.required<Order>();
}
