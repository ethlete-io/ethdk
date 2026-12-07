import { Component, ViewEncapsulation } from '@angular/core';
import { BadgeComponent, CardComponent } from '@ethlete/components';

@Component({
  selector: 'et-variant-plant-card-b',
  template: `
    <et-card>
      <div class="photo"></div>
      <h3>Nephrolepis exaltata</h3>
      <p>Schwertfarn, 30 cm</p>
      <et-badge>Pflegeleicht</et-badge>
    </et-card>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [CardComponent, BadgeComponent],
  styles: `
    et-variant-plant-card-b {
      display: block;
      width: 200px;
    }
    et-variant-plant-card-b .photo {
      aspect-ratio: 4 / 5;
      background: #6b8f5a;
    }
  `,
})
export default class PlantCardBComponent {}
