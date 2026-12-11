import { Component, output } from '@angular/core';
import { ButtonComponent, CardComponent } from '@ethlete/components';

@Component({
  selector: 'et-variant-plant-card-c',
  template: `
    <et-card>
      <div class="photo"></div>
      <h3>Ficus lyrata</h3>
      <p>Geigenfeige, 80 cm · 49,00 €</p>
      <button (click)="addToCart.emit()" et-button type="button">In den Warenkorb</button>
    </et-card>
  `,
  imports: [CardComponent, ButtonComponent],
  styles: `
    :host {
      display: block;
      width: 200px;
    }
    .photo {
      aspect-ratio: 4 / 5;
      background: #3d5a3a;
    }
  `,
})
export default class PlantCardCComponent {
  public addToCart = output();
}
