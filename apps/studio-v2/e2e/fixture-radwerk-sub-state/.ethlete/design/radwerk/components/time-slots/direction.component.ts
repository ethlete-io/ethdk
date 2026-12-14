import { Component, model } from '@angular/core';
import {
  DateInputComponent,
  FormFieldComponent,
  LabelDirective,
  SelectComponent,
  SelectOptionComponent,
} from '@ethlete/components';

@Component({
  selector: 'et-radwerk-time-slots',
  template: `
    <div class="grid gap-4 text-surface-text @[520px]:grid-cols-2">
      <div class="flex flex-col gap-1">
        <et-form-field>
          <et-label>Datum</et-label>
          <et-date-input [value]="date()" displayFormat="dd.MM.yyyy" />
        </et-form-field>
        <p class="text-[14px] text-surface-text-muted">Montag bis Freitag</p>
      </div>
      <div class="flex flex-col gap-1">
        <et-form-field>
          <et-label>Uhrzeit</et-label>
          <et-select [value]="time()">
            @for (t of times; track t) {
              <et-select-option [value]="t">{{ t }} Uhr</et-select-option>
            }
          </et-select>
        </et-form-field>
        <p class="text-[14px] text-surface-text-muted">Zwischen 9 und 18 Uhr</p>
      </div>
    </div>
  `,
  imports: [DateInputComponent, FormFieldComponent, LabelDirective, SelectComponent, SelectOptionComponent],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      font-family: var(--et-font-family), sans-serif;
    }
  `,
})
export class TimeSlots {
  /** Gewähltes Datum, yyyy-MM-dd; die App lässt nur Werktage zu. */
  readonly date = model('2026-12-15');
  /** Gewählte Uhrzeit im 30-Minuten-Raster von 09:00 bis 17:30. */
  readonly time = model('10:00');

  readonly times = [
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
}

export const switches = {} as const;

@Component({
  selector: 'et-radwerk-time-slots-board',
  template: `<div class="bg-surface-next-background p-6"><et-radwerk-time-slots /></div>`,
  imports: [TimeSlots],
})
export default class DirectionComponent {}
