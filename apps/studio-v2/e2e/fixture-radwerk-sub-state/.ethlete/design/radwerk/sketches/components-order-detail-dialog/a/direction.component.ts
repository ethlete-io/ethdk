import { Component, input, output } from '@angular/core';
import { BadgeComponent, ButtonComponent } from '@ethlete/components';
import type { Order } from '@samples';

@Component({
  selector: 'et-radwerk-order-detail-dialog',
  template: `
    <div
      (click)="close.emit()"
      class="backdrop fixed inset-0 flex items-end justify-center @[760px]:items-center @[760px]:p-8"
    >
      <div
        (click)="$event.stopPropagation()"
        class="flex w-full max-w-[520px] flex-col gap-5 rounded-t-xl bg-surface-next-background p-6 text-surface-text @[760px]:rounded-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-title"
      >
        <div class="flex items-start justify-between gap-4">
          <div class="flex flex-col gap-1">
            <p class="text-[14px] text-surface-text-muted tabular-nums">{{ order().date }}, {{ order().time }} Uhr</p>
            <h2 id="detail-title" class="text-[24px] leading-tight font-bold">{{ order().customer }}</h2>
          </div>
          <et-badge
            [variant]="statusVariant()"
            [class.text-surface-text]="order().status === 'in Arbeit'"
            class="text-[14px] font-semibold"
            size="lg"
            >{{ order().status }}</et-badge
          >
        </div>
        <dl class="grid grid-cols-[110px_1fr] gap-x-4 gap-y-3 text-[15px]">
          <dt class="text-surface-text-muted">Rad</dt>
          <dd>{{ order().bike }}</dd>
          <dt class="text-surface-text-muted">Leistungen</dt>
          <dd>{{ order().services }}</dd>
          <dt class="text-surface-text-muted">Telefon</dt>
          <dd>
            <a [href]="'tel:' + order().phone" class="link text-tone-text hover:underline focus-visible:underline">{{
              order().phone
            }}</a>
          </dd>
          <dt class="text-surface-text-muted">E-Mail</dt>
          <dd>
            <a
              [href]="'mailto:' + order().email"
              class="link break-all text-tone-text hover:underline focus-visible:underline"
              >{{ order().email }}</a
            >
          </dd>
          <dt class="text-surface-text-muted">Bemerkung</dt>
          <dd>{{ order().note ?? '–' }}</dd>
        </dl>
        <div class="flex flex-col-reverse gap-2 @[760px]:flex-row @[760px]:justify-end">
          <button
            (click)="close.emit()"
            class="secondary border border-surface-border bg-surface-background text-surface-text hover:border-surface-text focus-visible:border-surface-text"
            et-button
          >
            Schließen
          </button>
          <button (click)="statusChange.emit(order())" class="primary bg-tone-fill text-tone-on-fill" et-button>
            Status ändern
          </button>
        </div>
      </div>
    </div>
  `,
  imports: [BadgeComponent, ButtonComponent],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      font-family: var(--et-font-family), sans-serif;
    }
    .backdrop {
      background: color-mix(in srgb, var(--et-surface-text) 55%, transparent);
    }
    .link:focus-visible,
    .secondary:focus-visible,
    .primary:focus-visible {
      outline: 2px solid var(--et-tone-fill);
      outline-offset: 2px;
    }
    .primary:hover {
      background: color-mix(in srgb, var(--et-tone-fill) 85%, var(--et-surface-text));
    }
  `,
})
export class OrderDetailDialog {
  readonly order = input.required<Order>();
  /** Schließen-Button oder Klick auf den Hintergrund. */
  readonly close = output<void>();
  /** „Status ändern“: die App setzt den Status über ihre API. */
  readonly statusChange = output<Order>();

  statusVariant(): 'outline' | 'tonal' | 'filled' {
    const s = this.order().status;
    return s === 'offen' ? 'outline' : s === 'in Arbeit' ? 'tonal' : 'filled';
  }
}

export const switches = {} as const;

@Component({
  selector: 'et-radwerk-order-detail-dialog-board',
  template: `<div class="min-h-[640px] bg-surface-background">
    <et-radwerk-order-detail-dialog [order]="order()" />
  </div>`,
  imports: [OrderDetailDialog],
})
export default class DirectionComponent {
  readonly order = input.required<Order>();
}
