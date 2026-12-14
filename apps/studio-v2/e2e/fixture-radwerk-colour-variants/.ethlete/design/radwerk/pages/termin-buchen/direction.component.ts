import { Component, computed, input } from '@angular/core';
import {
  CalendarComponent,
  CheckboxGroupComponent,
  CheckboxOptionComponent,
  FormFieldComponent,
  HintComponent,
  InputComponent,
  LabelDirective,
  RadioComponent,
  RadioGroupComponent,
  TextareaComponent,
} from '@ethlete/components';
import { BookingStep } from '@design/components/booking-step';
import { BookingSummary } from '@design/components/booking-summary';
import { SiteHeader } from '@design/components/site-header';
import type { Service } from '@samples';

@Component({
  selector: 'et-radwerk-termin-buchen-board',
  template: `
    <et-radwerk-site-header active="termin-buchen" />

    <div
      class="mx-auto grid max-w-[1120px] grid-cols-[minmax(0,1fr)] gap-8 px-4 pb-16 pt-10 @[640px]:px-5 @[960px]:grid-cols-[minmax(0,1fr)_340px]"
    >
      <main class="flex min-w-0 flex-col gap-8">
        <h1 class="font-heading text-[32px] font-bold leading-[1.1] tracking-[-0.02em]">Termin buchen</h1>

        <et-radwerk-booking-step [step]="1" title="Welches Rad?">
          <et-radio-group [value]="'E-Bike'" class="grid grid-cols-1 gap-3 @[400px]:grid-cols-2" aria-label="Rad-Typ">
            @for (b of bikes; track b) {
              <et-radio [value]="b" variant="card">{{ b }}</et-radio>
            }
          </et-radio-group>
        </et-radwerk-booking-step>

        <et-radwerk-booking-step [step]="2" title="Was sollen wir machen?">
          <et-checkbox-group [value]="picked" class="grid gap-3 @[640px]:grid-cols-2" aria-label="Leistungen">
            @for (s of services(); track s.name) {
              <et-checkbox-option [value]="s.name" variant="card" controlPosition="end">
                <span class="flex flex-col gap-0.5">
                  <span class="text-[16px] font-semibold">{{ s.name }}</span>
                  <span class="text-surface-text-muted text-[14px]">{{ s.price }} · ca. {{ s.minutes }} Min.</span>
                </span>
              </et-checkbox-option>
            }
          </et-checkbox-group>
        </et-radwerk-booking-step>

        <et-radwerk-booking-step [step]="3" title="Wann passt es dir?">
          <div class="grid gap-6 @[640px]:grid-cols-[auto_1fr]">
            <div class="flex flex-col gap-2">
              <et-calendar aria-label="Datum" />
              <p class="text-surface-text-muted text-[14px]">Samstag und Sonntag geschlossen</p>
            </div>
            <div class="flex flex-col gap-3">
              <p class="text-[15px] font-semibold">Dienstag, 15. Dezember</p>
              <et-radio-group
                [value]="'11:00'"
                class="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-x-4 gap-y-2"
                aria-label="Uhrzeit"
              >
                @for (t of times; track t) {
                  <et-radio [value]="t" variant="plain">{{ t }}</et-radio>
                }
              </et-radio-group>
            </div>
          </div>
        </et-radwerk-booking-step>

        <et-radwerk-booking-step [step]="4" title="Wie erreichen wir dich?">
          <div class="grid gap-4 @[640px]:grid-cols-2">
            <et-form-field class="@[640px]:col-span-2">
              <et-label>Name</et-label>
              <et-input autocomplete="name" />
            </et-form-field>
            <et-form-field>
              <et-label>Telefon *</et-label>
              <et-input type="tel" autocomplete="tel" />
              @if (missing()) {
                <et-hint><span class="et-color--error text-tone-text">Bitte Telefonnummer angeben.</span></et-hint>
              }
            </et-form-field>
            <et-form-field>
              <et-label>E-Mail *</et-label>
              <et-input type="email" autocomplete="email" />
              @if (missing()) {
                <et-hint><span class="et-color--error text-tone-text">Bitte E-Mail-Adresse angeben.</span></et-hint>
              }
            </et-form-field>
            <et-form-field class="@[640px]:col-span-2">
              <et-label>Bemerkung</et-label>
              <et-textarea />
            </et-form-field>
          </div>
        </et-radwerk-booking-step>
      </main>

      <et-radwerk-booking-summary
        [services]="chosen()"
        [missing]="missing()"
        (request)="requested = true"
        class="self-start @[960px]:sticky @[960px]:top-6 @[960px]:mt-[72px]"
        bike="E-Bike"
        appointment="Di, 15.12. · 11:00 Uhr"
      />
    </div>
  `,
  imports: [
    SiteHeader,
    BookingStep,
    BookingSummary,
    CalendarComponent,
    CheckboxGroupComponent,
    CheckboxOptionComponent,
    FormFieldComponent,
    HintComponent,
    InputComponent,
    LabelDirective,
    RadioComponent,
    RadioGroupComponent,
    TextareaComponent,
  ],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      font-family: var(--et-font-family);
      color: var(--et-surface-text);
      background: var(--et-surface-background);
    }
  `,
})
export default class DirectionComponent {
  services = input.required<Service[]>();
  kontakt = input<'ausgefüllt' | 'fehlt'>('ausgefüllt');

  missing = computed(() => this.kontakt() === 'fehlt');
  bikes = ['Stadtrad', 'E-Bike', 'Rennrad', 'Kinderrad'];
  picked = ['Inspektion', 'Bremsen'];
  times = [
    '09:00',
    '09:30',
    '10:00',
    '10:30',
    '11:00',
    '11:30',
    '12:00',
    '12:30',
    '13:00',
    '13:30',
    '14:00',
    '14:30',
    '15:00',
    '15:30',
    '16:00',
    '16:30',
    '17:00',
    '17:30',
  ];
  chosen = computed(() => this.services().filter((s) => this.picked.includes(s.name)));
  /** Die App prüft Telefon und E-Mail und schickt die Buchung ab. */
  requested = false;
}

export const switches = { kontakt: ['ausgefüllt', 'fehlt'] } as const;
