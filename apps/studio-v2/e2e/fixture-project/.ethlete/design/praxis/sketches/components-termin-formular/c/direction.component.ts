import { Component, output, signal } from '@angular/core';
import { ButtonComponent, FORM_FIELD_IMPORTS, INPUT_IMPORTS } from '@ethlete/components';

@Component({
  selector: 'et-variant-termin-formular-c',
  template: `
    <h3>Termin vereinbaren</h3>
    <et-form-field>
      <et-label>Wunschdatum</et-label>
      <et-input placeholder="TT.MM.JJJJ" />
    </et-form-field>
    <div class="slots" role="group" aria-label="Uhrzeit">
      <button
        [pressed]="slot() === '08:30'"
        (click)="slot.set('08:30')"
        et-button
        type="button"
        variant="outline"
        size="sm"
      >
        08:30
      </button>
      <button
        [pressed]="slot() === '09:15'"
        (click)="slot.set('09:15')"
        et-button
        type="button"
        variant="outline"
        size="sm"
      >
        09:15
      </button>
      <button
        [pressed]="slot() === '10:00'"
        (click)="slot.set('10:00')"
        et-button
        type="button"
        variant="outline"
        size="sm"
      >
        10:00
      </button>
      <button
        [pressed]="slot() === '11:45'"
        (click)="slot.set('11:45')"
        et-button
        type="button"
        variant="outline"
        size="sm"
      >
        11:45
      </button>
    </div>
    <div class="grid">
      <et-form-field>
        <et-label>Vor- und Nachname</et-label>
        <et-input autocomplete="name" />
      </et-form-field>
    </div>
    <button (click)="request.emit()" et-button type="button">Termin anfragen</button>
  `,
  imports: [ButtonComponent, FORM_FIELD_IMPORTS, INPUT_IMPORTS],
  styles: `
    :host {
      display: block;
      box-sizing: border-box;
      width: 320px;
      max-width: 100%;
      padding: 20px;
      border: 1px solid var(--et-surface-border);
      border-radius: 12px;
      background: var(--et-surface-background);
      color: var(--et-surface-text);
      font: 14px sans-serif;
    }
    h3 {
      margin: 0 0 16px;
    }
    .grid {
      display: block;
      gap: 12px;
      margin-bottom: 16px;
    }
    .slots {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 12px 0;
    }
  `,
})
export default class TerminFormularCComponent {
  public request = output();
  protected slot = signal<string | null>(null);
}
