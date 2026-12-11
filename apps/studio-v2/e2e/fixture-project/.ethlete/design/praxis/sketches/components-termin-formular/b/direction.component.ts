import { Component, output } from '@angular/core';
import { ButtonComponent, FORM_FIELD_IMPORTS, INPUT_IMPORTS } from '@ethlete/components';

@Component({
  selector: 'et-variant-termin-formular-b',
  template: `
    <h3>Termin vereinbaren</h3>
    <div class="grid">
      <et-form-field>
        <et-label>Wunschdatum</et-label>
        <et-input placeholder="TT.MM.JJJJ" />
      </et-form-field>
      <et-form-field>
        <et-label>Vor- und Nachname</et-label>
        <et-input autocomplete="name" placeholder="Anna Berger" />
      </et-form-field>
      <et-form-field>
        <et-label>Uhrzeit</et-label>
        <et-input placeholder="HH:MM" />
      </et-form-field>
      <et-form-field>
        <et-label>Versichertennummer</et-label>
        <et-input placeholder="A123456789" />
      </et-form-field>
    </div>
    <button (click)="request.emit()" et-button type="button">Termin anfragen</button>
  `,
  imports: [ButtonComponent, FORM_FIELD_IMPORTS, INPUT_IMPORTS],
  styles: `
    :host {
      display: block;
      box-sizing: border-box;
      width: 520px;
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
      display: grid;
      gap: 12px;
      margin-bottom: 16px;
    }
    .grid {
      grid-template-columns: 1fr 1fr;
    }
  `,
})
export default class TerminFormularBComponent {
  public request = output();
}
