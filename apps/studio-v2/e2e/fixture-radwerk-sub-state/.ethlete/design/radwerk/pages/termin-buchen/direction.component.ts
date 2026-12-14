import { Component, computed, input, signal } from '@angular/core';
import {
  FormFieldComponent,
  InputComponent,
  LabelDirective,
  ProgressStepComponent,
  ProgressStepsComponent,
  SelectComponent,
  SelectOptionComponent,
  TextareaComponent,
} from '@ethlete/components';
import { BookingSection } from '@design/components/booking-section';
import { BookingSummary } from '@design/components/booking-summary';
import { FormAlert } from '@design/components/form-alert';
import { ServicePicker } from '@design/components/service-picker';
import { SiteHeader } from '@design/components/site-header';
import { TimeSlots } from '@design/components/time-slots';
import type { Service } from '@samples';

@Component({
  selector: 'et-radwerk-termin-buchen',
  template: ` <et-radwerk-site-header active="termin-buchen" /> `,
  imports: [
    BookingSection,
    BookingSummary,
    FormAlert,
    FormFieldComponent,
    InputComponent,
    LabelDirective,
    ProgressStepComponent,
    ProgressStepsComponent,
    SelectComponent,
    SelectOptionComponent,
    ServicePicker,
    SiteHeader,
    TextareaComponent,
    TimeSlots,
  ],
  styles: `
    :host {
      display: contents;
      font-family: var(--et-font-family), sans-serif;
    }
  `,
})
export class TerminBuchen {}

@Component({
  selector: 'et-radwerk-termin-buchen-board',
  template: `
    <div class="min-h-full bg-surface-background text-surface-text">
      <et-radwerk-site-header active="termin-buchen" />

      <div
        class="mx-auto grid max-w-[1080px] gap-8 px-5 py-8 @[900px]:grid-cols-[240px_1fr] @[900px]:gap-12 @[900px]:px-12 @[900px]:py-14"
      >
        <aside class="flex flex-col gap-6">
          <div class="flex flex-col gap-2">
            <h1 class="text-[30px] leading-[1.1] font-bold @[900px]:text-[34px]">Termin buchen</h1>
            <p class="text-[16px] text-surface-text-muted">Dauert etwa zwei Minuten.</p>
          </div>
          <et-progress-steps class="text-[15px]">
            <et-progress-step stepState="complete">Rad-Typ</et-progress-step>
            <et-progress-step stepState="complete">Leistungen</et-progress-step>
            <et-progress-step stepState="complete">Datum und Uhrzeit</et-progress-step>
            <et-progress-step stepState="current">Kontakt</et-progress-step>
          </et-progress-steps>
        </aside>

        <main class="flex flex-col overflow-hidden rounded-xl border border-surface-border bg-surface-next-background">
          <et-radwerk-booking-section title="Rad-Typ">
            <et-form-field>
              <et-label>Welches Rad bringst du?</et-label>
              <et-select [value]="rad">
                <et-select-option value="Stadtrad">Stadtrad</et-select-option>
                <et-select-option value="E-Bike">E-Bike</et-select-option>
                <et-select-option value="Rennrad">Rennrad</et-select-option>
                <et-select-option value="Kinderrad">Kinderrad</et-select-option>
              </et-select>
            </et-form-field>
          </et-radwerk-booking-section>

          <et-radwerk-booking-section title="Leistungen">
            <et-radwerk-service-picker [services]="services()" />
          </et-radwerk-booking-section>

          <et-radwerk-booking-section title="Datum und Uhrzeit">
            <et-radwerk-time-slots />
          </et-radwerk-booking-section>

          <et-radwerk-booking-section [current]="true" title="Kontakt">
            <et-form-field>
              <et-label>Name</et-label>
              <et-input />
            </et-form-field>
            <div class="flex flex-col gap-2">
              <div class="grid gap-4 @[520px]:grid-cols-2">
                <et-form-field>
                  <et-label>Telefon</et-label>
                  <et-input />
                </et-form-field>
                <et-form-field>
                  <et-label>E-Mail</et-label>
                  <et-input />
                </et-form-field>
              </div>
              <p
                [class.font-semibold]="zeigeFehler()"
                [class.text-surface-text]="zeigeFehler()"
                [class.text-surface-text-muted]="!zeigeFehler()"
                class="text-[14px]"
              >
                Telefon oder E-Mail – eins von beiden reicht.
              </p>
            </div>
            <et-form-field>
              <et-label>Bemerkung</et-label>
              <et-textarea />
            </et-form-field>
          </et-radwerk-booking-section>

          <et-radwerk-booking-summary (submit)="angefragt.set(true)">
            @if (zeigeFehler()) {
              <et-radwerk-form-alert message="Bitte gib Telefon oder E-Mail an, damit wir dich erreichen." />
            } @else {
              <p class="text-[14px] text-surface-text-muted">Unverbindlich. Wir bestätigen den Termin.</p>
            }
          </et-radwerk-booking-summary>
        </main>
      </div>
    </div>
  `,
  imports: [
    BookingSection,
    BookingSummary,
    FormAlert,
    FormFieldComponent,
    InputComponent,
    LabelDirective,
    ProgressStepComponent,
    ProgressStepsComponent,
    SelectComponent,
    SelectOptionComponent,
    ServicePicker,
    SiteHeader,
    TextareaComponent,
    TimeSlots,
  ],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      font-family: var(--et-font-family), sans-serif;
    }
  `,
})
export default class DirectionComponent {
  /** Die Leistungen der Werkstatt (sample-data/services.ts). */
  readonly services = input.required<Service[]>();
  /** an: weder Telefon noch E-Mail angegeben und „Termin anfragen“ geklickt. */
  readonly fehler = input<'aus' | 'an'>('aus');
  /** Klick auf „Termin anfragen“, solange Telefon und E-Mail leer sind, zeigt die Fehlermeldung. */
  readonly angefragt = signal(false);
  readonly zeigeFehler = computed(() => this.fehler() === 'an' || this.angefragt());

  /** Vorauswahl passend zur Summe und zum Termin */
  readonly rad = 'E-Bike';
}

export const switches = { fehler: ['aus', 'an'] } as const;
