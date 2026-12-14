import { Component, computed, effect, input, signal } from '@angular/core';
import { SegmentedButtonComponent, SegmentedButtonGroupComponent } from '@ethlete/components';
import { OrderDialog } from '@design/components/order-dialog';
import { OrdersTable } from '@design/components/orders-table';
import { SiteHeader } from '@design/components/site-header';
import type { Order } from '@samples';

type Status = Order['status'];
type Filter = 'alle' | Status;

@Component({
  selector: 'et-radwerk-auftraege-board',
  template: `
    <et-radwerk-site-header active="auftraege" />

    <main class="mx-auto flex max-w-[1120px] flex-col gap-6 px-5 pb-16 pt-10">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div class="flex flex-col gap-1">
          <h1 class="font-heading text-[32px] font-extrabold leading-[1.1] tracking-[-0.02em]">Aufträge</h1>
          <p class="text-surface-text-muted text-[16px]">
            {{ all().length }} Buchungen, {{ count('offen') }} davon offen
          </p>
        </div>
        <et-segmented-button-group
          [value]="active()"
          (valueChange)="pick($event)"
          aria-label="Nach Status filtern"
          overflow="scroll"
        >
          @for (f of filters; track f.value) {
            <et-segmented-button [value]="f.value"
              >{{ f.label }} ({{ f.value === 'alle' ? all().length : count(f.value) }})</et-segmented-button
            >
          }
        </et-segmented-button-group>
      </div>

      <et-radwerk-orders-table [orders]="visible()" (select)="openIndex.set(all().indexOf($event))" />
    </main>

    @if (opened(); as o) {
      <et-radwerk-order-dialog [order]="o" (close)="openIndex.set(-1)" (statusChange)="setStatus($event)" />
    }
  `,
  imports: [SiteHeader, OrdersTable, OrderDialog, SegmentedButtonComponent, SegmentedButtonGroupComponent],
  styles: `
    :host {
      display: block;
      position: relative;
      min-height: 100%;
      container-type: inline-size;
      font-family: var(--et-font-family);
      color: var(--et-surface-text);
      background: var(--et-surface-background);
    }
  `,
})
export default class DirectionComponent {
  orders = input.required<Order[]>();
  filter = input<Filter>('alle');
  dialog = input<'zu' | 'offen'>('zu');

  filters: { value: Filter; label: string }[] = [
    { value: 'alle', label: 'Alle' },
    { value: 'offen', label: 'offen' },
    { value: 'in Arbeit', label: 'in Arbeit' },
    { value: 'fertig', label: 'fertig' },
  ];

  active = signal<Filter>('alle');
  openIndex = signal(-1);
  /** Statuswechsel aus dem Dialog, bis die App sie speichert. */
  changed = signal<Record<number, Status>>({});

  all = computed<Order[]>(() => this.orders().map((o, i) => ({ ...o, status: this.changed()[i] ?? o.status })));
  visible = computed(() => {
    const f = this.active();
    return f === 'alle' ? this.all() : this.all().filter((o) => o.status === f);
  });
  opened = computed(() => this.all()[this.openIndex()] ?? null);

  constructor() {
    effect(() => this.active.set(this.filter()));
    effect(() => this.openIndex.set(this.dialog() === 'offen' ? 0 : -1));
  }

  pick(value: unknown) {
    this.active.set(value as Filter);
  }

  setStatus(status: Status) {
    const i = this.openIndex();
    this.changed.update((c) => ({ ...c, [i]: status }));
  }

  count(status: Status) {
    return this.all().filter((o) => o.status === status).length;
  }
}

export const switches = { filter: ['alle', 'offen', 'in Arbeit', 'fertig'], dialog: ['zu', 'offen'] } as const;
