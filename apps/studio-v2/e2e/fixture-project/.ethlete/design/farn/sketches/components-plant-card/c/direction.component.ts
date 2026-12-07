import { Component, ViewEncapsulation } from '@angular/core';
import { ButtonComponent, CardComponent } from '@ethlete/components';

@Component({
  selector: 'et-variant-plant-card-c',
  template: `
    <et-card>
      <div class="photo"></div>
      <h3>Ficus lyrata</h3>
      <p>Geigenfeige, 80 cm · 49,00 €</p>
      <button et-button type="button">In den Warenkorb</button>
    </et-card>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [CardComponent, ButtonComponent],
  styles: `
    et-variant-plant-card-c {
      display: block;
      width: 200px;
    }
    et-variant-plant-card-c .photo {
      aspect-ratio: 4 / 5;
      background: #3d5a3a;
    }
  `,
})
export default class PlantCardCComponent {}
