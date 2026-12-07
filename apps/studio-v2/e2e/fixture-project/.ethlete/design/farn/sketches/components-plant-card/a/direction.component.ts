import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-plant-card-a',
  template: `
    <div class="photo"></div>
    <h3>Monstera deliciosa</h3>
    <p>24,90 €</p>
  `,
  styles: `
    :host {
      display: block;
      width: 200px;
      font: 14px sans-serif;
    }
    .photo {
      aspect-ratio: 4 / 5;
      background: #4f6b45;
    }
  `,
})
export default class PlantCardAComponent {}
