import { Component, input, output } from '@angular/core';
import {
  BadgeComponent,
  ButtonComponent,
  DescriptionListComponent,
  IconButtonComponent,
  IconDirective,
  SegmentedButtonComponent,
  SegmentedButtonGroupComponent,
  TIMES_ICON,
  provideIcons,
} from '@ethlete/components';
import type { Order } from '@samples';

type Status = Order['status'];

/** Detail-Dialog eines Auftrags: Kontakt, Leistungen, Bemerkung und Statuswechsel. Am Telefon von unten, sonst mittig. */
@Component({
  selector: 'et-radwerk-order-dialog',
  providers: [provideIcons(TIMES_ICON)],
  template: `
    <div (click)="close.emit()" class="scrim fixed inset-0 z-10 grid place-items-end @[640px]:place-items-center">
      <section
        (click)="$event.stopPropagation()"
        class="dialog flex w-full flex-col gap-5 rounded-t-xl p-6 @[640px]:max-w-[520px] @[640px]:rounded-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auftrag-titel"
      >
        <div class="flex items-start justify-between gap-4">
          <div class="flex flex-col gap-1">
            <h2 id="auftrag-titel" class="text-[22px] font-bold">{{ order().customer }}</h2>
            <p class="muted text-[15px] tabular-nums">{{ order().date }} · {{ order().time }} Uhr</p>
          </div>
          <button (click)="close.emit()" et-icon-button variant="transparent" size="sm" aria-label="Schließen">
            <i etIcon="et-times"></i>
          </button>
        </div>

        <dl et-description-list variant="inline">
          <dt>Status</dt>
          <dd>
            <et-badge
              [variant]="order().status === 'fertig' ? 'filled' : 'tonal'"
              [class]="tone(order().status)"
              size="md"
              >{{ order().status }}</et-badge
            >
          </dd>
          <dt>Rad</dt>
          <dd>{{ order().bike }}</dd>
          <dt>Leistungen</dt>
          <dd>{{ order().services }}</dd>
          <dt>Telefon</dt>
          <dd>
            <a [href]="'tel:' + order().phone" class="underline">{{ order().phone }}</a>
          </dd>
          <dt>E-Mail</dt>
          <dd>
            <a [href]="'mailto:' + order().email" class="underline">{{ order().email }}</a>
          </dd>
          <dt>Bemerkung</dt>
          <dd>{{ order().note ?? '–' }}</dd>
        </dl>

        <div class="flex flex-col gap-2">
          <p class="text-[14px] font-semibold">Status ändern</p>
          <et-segmented-button-group
            [value]="order().status"
            (valueChange)="statusChange.emit($any($event))"
            aria-label="Status ändern"
          >
            <et-segmented-button value="offen">offen</et-segmented-button>
            <et-segmented-button value="in Arbeit">in Arbeit</et-segmented-button>
            <et-segmented-button value="fertig">fertig</et-segmented-button>
          </et-segmented-button-group>
        </div>

        <div class="flex justify-end gap-3">
          <button (click)="close.emit()" et-button variant="outline">Schließen</button>
        </div>
      </section>
    </div>
  `,
  imports: [
    BadgeComponent,
    ButtonComponent,
    DescriptionListComponent,
    IconButtonComponent,
    IconDirective,
    SegmentedButtonComponent,
    SegmentedButtonGroupComponent,
  ],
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
    .scrim {
      background: color-mix(in srgb, var(--et-surface-text) 60%, transparent);
    }
    .dialog {
      background: var(--et-surface-background);
    }
  `,
})
export class OrderDialog {
  /** Der Auftrag, der gezeigt wird. */
  order = input.required<Order>();
  /** Schließen über X, Button oder Klick neben den Dialog. */
  close = output<void>();
  /** Neuer Status aus „Status ändern“. */
  statusChange = output<Status>();

  tone(status: Status) {
    return status === 'fertig' ? 'et-color--success' : status === 'in Arbeit' ? 'et-color--warning' : 'et-color--info';
  }
}

@Component({
  selector: 'et-radwerk-order-dialog-board',
  template: `<et-radwerk-order-dialog [order]="order()" (close)="closed = true" />`,
  imports: [OrderDialog],
  styles: `
    :host {
      display: block;
      position: relative;
      min-height: 640px;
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
  order = input.required<Order>();
  closed = false;
}

export const switches = {} as const;
