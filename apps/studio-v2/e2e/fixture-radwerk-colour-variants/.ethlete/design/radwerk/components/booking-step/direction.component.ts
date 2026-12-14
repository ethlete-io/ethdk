import { Component, input } from '@angular/core';
import { RadioComponent, RadioGroupComponent } from '@ethlete/components';

/** Ein Schritt der Buchung: Karte mit Nummer und Frage, der Inhalt (Auswahl, Felder) kommt von außen. */
@Component({
  selector: 'et-radwerk-booking-step',
  template: `
    <section class="card flex flex-col gap-[20px] rounded-lg border p-[24px] @[640px]:p-[28px]" [attr.aria-labelledby]="'schritt-' + step()">
      <h2 [id]="'schritt-' + step()" class="flex items-center gap-[12px] text-[20px] font-bold">
        <span class="num inline-grid h-[28px] w-[28px] place-items-center rounded-full text-[14px]">{{ step() }}</span>
        {{ title() }}
      </h2>
      <ng-content />
    </section>
  `,
  styles: `
    :host { display: block; container-type: inline-size; font-family: var(--et-font-family); }
    .card {
      border-color: var(--et-surface-border);
      background: var(--et-surface-background);
      color: var(--et-surface-text);
    }
    .num {
      background: var(--et-tone-fill);
      color: var(--et-tone-on-fill);
    }
  `,
})
export class BookingStep {
  /** Nummer des Schritts, 1 bis 4. */
  step = input(1);
  /** Die Frage des Schritts, z. B. „Welches Rad?“. */
  title = input('Welches Rad?');
}

@Component({
  selector: 'et-radwerk-booking-step-board',
  template: `
    <div class="max-w-[720px] p-5">
      <et-radwerk-booking-step [step]="1" title="Welches Rad?">
        <et-radio-group class="grid grid-cols-1 gap-3 @[400px]:grid-cols-2" aria-label="Rad-Typ" [value]="'E-Bike'">
          @for (b of bikes; track b) {
            <et-radio variant="card" [value]="b">{{ b }}</et-radio>
          }
        </et-radio-group>
      </et-radwerk-booking-step>
    </div>
  `,
  imports: [BookingStep, RadioComponent, RadioGroupComponent],
  styles: `
    :host { display: block; container-type: inline-size; background: var(--et-surface-background); }
  `,
})
export default class DirectionComponent {
  bikes = ['Stadtrad', 'E-Bike', 'Rennrad', 'Kinderrad'];
}

export const switches = {} as const;
