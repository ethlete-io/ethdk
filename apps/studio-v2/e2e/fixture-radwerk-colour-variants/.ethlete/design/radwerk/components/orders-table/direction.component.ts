import { Component, input, output } from '@angular/core';
import { BadgeComponent, ButtonComponent } from '@ethlete/components';
import type { Order } from '@samples';

type Status = Order['status'];

/** Liste der Aufträge: ab 760 px eine Tabelle, darunter eine Kartenliste. Ein Klick wählt den Auftrag aus. */
@Component({
  selector: 'et-radwerk-orders-table',
  template: `
    <div class="frame hidden overflow-hidden rounded-lg border @[760px]:block">
      <table class="w-full border-collapse text-left text-[15px]">
        <thead class="head text-[13px] uppercase tracking-[0.04em]">
          <tr>
            <th class="px-4 py-3 font-semibold">Termin</th>
            <th class="px-4 py-3 font-semibold">Kunde</th>
            <th class="px-4 py-3 font-semibold">Rad</th>
            <th class="px-4 py-3 font-semibold">Leistungen</th>
            <th class="px-4 py-3 font-semibold">Status</th>
            <th class="px-4 py-3"><span class="sr-only">Aktion</span></th>
          </tr>
        </thead>
        <tbody>
          @for (o of orders(); track o.customer + o.date + o.time) {
            <tr (click)="select.emit(o)" class="row cursor-pointer">
              <td class="px-4 py-3 tabular-nums">
                {{ o.date }}<span class="muted"> · {{ o.time }}</span>
              </td>
              <td class="px-4 py-3 font-semibold">{{ o.customer }}</td>
              <td class="px-4 py-3">{{ o.bike }}</td>
              <td class="px-4 py-3">{{ o.services }}</td>
              <td class="px-4 py-3">
                <et-badge [variant]="o.status === 'fertig' ? 'filled' : 'tonal'" [class]="tone(o.status)" size="md">{{
                  o.status
                }}</et-badge>
              </td>
              <td class="px-4 py-3 text-right">
                <button (click)="select.emit(o); $event.stopPropagation()" et-button variant="transparent" size="sm">
                  Details
                </button>
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    <ul class="flex flex-col gap-3 @[760px]:hidden">
      @for (o of orders(); track o.customer + o.date + o.time) {
        <li>
          <button
            (click)="select.emit(o)"
            class="card flex w-full flex-col gap-2 rounded-lg border p-4 text-left"
            type="button"
          >
            <span class="flex items-center justify-between gap-3">
              <span class="text-[16px] font-semibold">{{ o.customer }}</span>
              <et-badge [variant]="o.status === 'fertig' ? 'filled' : 'tonal'" [class]="tone(o.status)" size="md">{{
                o.status
              }}</et-badge>
            </span>
            <span class="muted text-[14px] tabular-nums">{{ o.date }} · {{ o.time }} Uhr · {{ o.bike }}</span>
            <span class="text-[14px]">{{ o.services }}</span>
          </button>
        </li>
      }
    </ul>
  `,
  imports: [BadgeComponent, ButtonComponent],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      font-family: var(--et-font-family);
      color: var(--et-surface-text);
    }
    .muted {
      color: var(--et-surface-text-muted);
    }
    .frame,
    .card {
      border-color: var(--et-surface-border);
    }
    .head {
      background: color-mix(in srgb, var(--et-surface-border) 35%, transparent);
    }
    .row {
      border-top: 1px solid var(--et-surface-border);
    }
    .row:hover {
      background: color-mix(in srgb, var(--et-surface-border) 25%, transparent);
    }
    .card {
      background: var(--et-surface-background);
      color: inherit;
    }
  `,
})
export class OrdersTable {
  /** Die Aufträge, die angezeigt werden (schon gefiltert). */
  orders = input.required<Order[]>();
  /** Der angeklickte Auftrag. */
  select = output<Order>();

  tone(status: Status) {
    return status === 'fertig' ? 'et-color--success' : status === 'in Arbeit' ? 'et-color--warning' : 'et-color--info';
  }
}

@Component({
  selector: 'et-radwerk-orders-table-board',
  template: `
    <div class="p-5">
      <et-radwerk-orders-table [orders]="orders()" (select)="picked = $event" />
    </div>
  `,
  imports: [OrdersTable],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      background: var(--et-surface-background);
    }
    :is(a, button, summary, [tabindex]:not([tabindex='-1'])):not([class^='et-'], [class*=' et-']):hover {
      filter: brightness(0.92);
    }
    :is(a, button, summary, [tabindex]:not([tabindex='-1'])):not([class^='et-'], [class*=' et-']):focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 2px;
    }
  `,
})
export default class DirectionComponent {
  orders = input.required<Order[]>();
  picked: Order | null = null;
}

export const switches = {} as const;
