import { Component, computed, input, signal } from '@angular/core';
import { OrderDetailDialog } from '@design/components/order-detail-dialog';
import { OrdersTable } from '@design/components/orders-table';
import { SiteHeader } from '@design/components/site-header';
import { StatusFilter } from '@design/components/status-filter';
import type { Order } from '@samples';

type Filter = 'alle' | 'offen' | 'in Arbeit' | 'fertig';

@Component({
  selector: 'et-radwerk-auftraege',
  template: ` <et-radwerk-site-header active="auftraege" /> `,
  imports: [OrderDetailDialog, OrdersTable, SiteHeader, StatusFilter],
  styles: `
    :host {
      display: contents;
      font-family: var(--et-font-family), sans-serif;
    }
  `,
})
export class Auftraege {}

@Component({
  selector: 'et-radwerk-auftraege-board',
  template: `
    <div class="relative min-h-full bg-surface-background text-surface-text">
      <et-radwerk-site-header active="auftraege" />

      <main class="mx-auto flex max-w-[1200px] flex-col gap-6 px-5 py-8 @[900px]:px-12 @[900px]:py-12">
        <div class="flex flex-col gap-4 @[900px]:flex-row @[900px]:items-end @[900px]:justify-between">
          <div class="flex flex-col gap-1">
            <h1 class="text-[30px] leading-[1.15] font-bold tracking-tight @[900px]:text-[38px]">Aufträge</h1>
            <p class="text-[16px] text-surface-text-muted">
              {{ sichtbar().length }} von {{ orders().length }} Buchungen
            </p>
          </div>
          <et-radwerk-status-filter [orders]="orders()" [value]="aktiv()" (valueChange)="gewaehlt.set($event)" />
        </div>

        <et-radwerk-orders-table [orders]="sichtbar()" (select)="detail.set($event)" />
      </main>

      @if (offen(); as o) {
        <et-radwerk-order-detail-dialog [order]="o" (close)="schliessen()" />
      }
    </div>
  `,
  imports: [OrderDetailDialog, OrdersTable, SiteHeader, StatusFilter],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      font-family: var(--et-font-family), sans-serif;
    }
  `,
})
export default class DirectionComponent {
  readonly orders = input.required<Order[]>();
  readonly filter = input<Filter>('alle');
  readonly dialog = input<'zu' | 'offen'>('zu');

  readonly gewaehlt = signal<Filter | null>(null);
  readonly aktiv = computed(() => this.gewaehlt() ?? this.filter());
  readonly sichtbar = computed(() => {
    const f = this.aktiv();
    return f === 'alle' ? this.orders() : this.orders().filter((o) => o.status === f);
  });

  readonly detail = signal<Order | null>(null);
  readonly geschlossen = signal(false);
  readonly offen = computed(() => {
    const d = this.detail();
    if (d) return d;
    return this.dialog() === 'offen' && !this.geschlossen() ? (this.orders()[0] ?? null) : null;
  });

  schliessen(): void {
    this.detail.set(null);
    this.geschlossen.set(true);
  }
}

export const switches = { filter: ['alle', 'offen', 'in Arbeit', 'fertig'], dialog: ['zu', 'offen'] } as const;

export const consumerAction = 'Status ändern setzt den Auftragsstatus über die API der Werkstatt.';
