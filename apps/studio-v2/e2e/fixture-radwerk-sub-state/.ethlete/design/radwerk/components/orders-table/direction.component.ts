import { Component, input, output } from '@angular/core';
import { BadgeComponent } from '@ethlete/components';
import { OrderItem } from '@design/components/order-item';
import type { Order } from '@samples';

@Component({
  selector: 'et-radwerk-orders-table',
  template: `
    <div
      class="hidden overflow-hidden rounded-lg border border-surface-border bg-surface-next-background @[760px]:block"
    >
      <table class="w-full text-left text-[15px]">
        <thead>
          <tr class="border-b border-surface-border">
            <th class="px-5 py-3 font-semibold">Termin</th>
            <th class="px-5 py-3 font-semibold">Kunde</th>
            <th class="px-5 py-3 font-semibold">Rad</th>
            <th class="px-5 py-3 font-semibold">Leistungen</th>
            <th class="px-5 py-3 font-semibold">Status</th>
            <th class="px-5 py-3"><span class="sr-only">Aktion</span></th>
          </tr>
        </thead>
        <tbody>
          @for (o of orders(); track o.email) {
            <tr class="row">
              <td class="px-5 py-4 whitespace-nowrap tabular-nums">
                {{ o.date }}<span class="text-surface-text-muted"> · {{ o.time }}</span>
              </td>
              <td class="px-5 py-4 font-medium">{{ o.customer }}</td>
              <td class="px-5 py-4">{{ o.bike }}</td>
              <td class="px-5 py-4">{{ o.services }}</td>
              <td class="px-5 py-4">
                <et-badge
                  [variant]="statusVariant(o.status)"
                  [class.text-surface-text]="o.status === 'in Arbeit'"
                  class="text-[13px] font-semibold"
                  size="md"
                  >{{ o.status }}</et-badge
                >
              </td>
              <td class="px-5 py-4 text-right">
                <button (click)="select.emit(o)" class="font-semibold text-tone-text" type="button">Details</button>
              </td>
            </tr>
          } @empty {
            <tr>
              <td class="px-5 py-8 text-center text-surface-text-muted" colspan="6">
                Keine Aufträge mit diesem Status.
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    <ul class="flex flex-col gap-3 @[760px]:hidden">
      @for (o of orders(); track o.email) {
        <li><et-radwerk-order-item [order]="o" (select)="select.emit($event)" /></li>
      } @empty {
        <li class="py-8 text-center text-surface-text-muted">Keine Aufträge mit diesem Status.</li>
      }
    </ul>
  `,
  imports: [BadgeComponent, OrderItem],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      color: var(--et-surface-text);
      font-family: var(--et-font-family), sans-serif;
    }
    .row + .row {
      border-top: 1px solid var(--et-surface-border);
    }
  `,
})
export class OrdersTable {
  /** Die (schon gefilterten) Aufträge. */
  readonly orders = input.required<Order[]>();
  /** Klick auf „Details“ oder eine Karte. */
  readonly select = output<Order>();

  /** offen: Umriss, in Arbeit: getönt, fertig: gefüllt – der Text nennt den Status. */
  statusVariant(s: Order['status']): 'outline' | 'tonal' | 'filled' {
    return s === 'offen' ? 'outline' : s === 'in Arbeit' ? 'tonal' : 'filled';
  }
}

export const switches = {} as const;

@Component({
  selector: 'et-radwerk-orders-table-board',
  template: `<div class="bg-surface-background p-5"><et-radwerk-orders-table [orders]="orders()" /></div>`,
  imports: [OrdersTable],
})
export default class DirectionComponent {
  readonly orders = input.required<Order[]>();
}
