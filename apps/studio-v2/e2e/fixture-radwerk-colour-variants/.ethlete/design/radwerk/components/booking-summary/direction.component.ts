import { Component, computed, input, output } from '@angular/core';
import { BannerComponent, ButtonComponent } from '@ethlete/components';
import type { Service } from '@samples';

/** Übersicht „Dein Termin“: Rad, Termin, gewählte Leistungen mit Summe und der Button „Termin anfragen“. */
@Component({
  selector: 'et-radwerk-booking-summary',
  template: `
    <aside class="box flex flex-col gap-[16px] rounded-lg border-2 p-[24px]" aria-labelledby="dein-termin">
      <h2 id="dein-termin" class="text-[18px] font-bold">Dein Termin</h2>
      <dl class="flex flex-col gap-3 text-[15px]">
        <div class="flex flex-wrap justify-between gap-x-4">
          <dt class="muted">Rad</dt>
          <dd class="font-semibold">{{ bike() }}</dd>
        </div>
        <div class="flex flex-wrap justify-between gap-x-4">
          <dt class="muted">Termin</dt>
          <dd class="font-semibold">{{ appointment() }}</dd>
        </div>
      </dl>
      <ul class="rule flex flex-col gap-2 border-t pt-4 text-[15px]">
        @for (s of services(); track s.name) {
          <li class="flex justify-between gap-4">
            <span>{{ s.name }}</span
            ><span class="tabular-nums">{{ s.price }}</span>
          </li>
        }
      </ul>
      <p class="rule flex justify-between border-t pt-4 text-[18px] font-bold">
        <span>Summe</span><span class="tabular-nums">{{ total() }} €</span>
      </p>
      @if (missing()) {
        <et-banner type="error" liveRegion="alert">
          <span etBannerHeading>Telefon und E-Mail fehlen</span>
          <span etBannerBody>Trag beides in Schritt 4 ein.</span>
        </et-banner>
      }
      <button (click)="request.emit()" class="w-full" et-button size="lg" type="submit">Termin anfragen</button>
      <p class="muted text-[13px]">Unverbindlich. Wir bestätigen per Telefon oder E-Mail.</p>
    </aside>
  `,
  imports: [BannerComponent, ButtonComponent],
  styles: `
    :host {
      display: block;
      font-family: var(--et-font-family);
    }
    .box {
      border-color: var(--et-surface-text);
      background: var(--et-surface-background);
      color: var(--et-surface-text);
    }
    .rule {
      border-color: var(--et-surface-border);
    }
    .muted {
      color: var(--et-surface-text-muted);
    }
  `,
})
export class BookingSummary {
  /** Gewählter Rad-Typ. */
  bike = input('E-Bike');
  /** Gewählter Termin als Text, z. B. „Di, 15.12. · 11:00 Uhr“. */
  appointment = input('Di, 15.12. · 11:00 Uhr');
  /** Die angekreuzten Leistungen. */
  services = input.required<Service[]>();
  /** Telefon oder E-Mail fehlt: Fehlermeldung über dem Button. */
  missing = input(false);
  /** „Termin anfragen“ wurde gedrückt. */
  request = output<void>();

  total = computed(() => this.services().reduce((sum, s) => sum + parseInt(s.price, 10), 0));
}

@Component({
  selector: 'et-radwerk-booking-summary-board',
  template: `
    <div class="max-w-[380px] p-5">
      <et-radwerk-booking-summary
        [services]="services()"
        [missing]="kontakt() === 'fehlt'"
        (request)="sent = true"
        bike="E-Bike"
        appointment="Di, 15.12. · 11:00 Uhr"
      />
    </div>
  `,
  imports: [BookingSummary],
  styles: `
    :host {
      display: block;
      background: var(--et-surface-background);
    }
  `,
})
export default class DirectionComponent {
  services = input.required<Service[]>();
  kontakt = input<'ausgefüllt' | 'fehlt'>('ausgefüllt');
  sent = false;
}

export const switches = { kontakt: ['ausgefüllt', 'fehlt'] } as const;
