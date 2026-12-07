import { Component, ViewEncapsulation } from '@angular/core';
import { BadgeComponent, CardComponent } from '@ethlete/components';

@Component({
  selector: 'et-variant-filmkarte',
  template: `
    <et-card>
      <div class="poster"></div>
      <h3>Der lange Abend</h3>
      <p>2024</p>
      <et-badge>8.1</et-badge>
    </et-card>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [CardComponent, BadgeComponent],
  styles: `
    et-variant-filmkarte {
      display: block;
      width: 200px;
    }
    et-variant-filmkarte .poster {
      aspect-ratio: 2 / 3;
      background: #333;
    }
  `,
})
export default class FilmkarteVariantComponent {}
