import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-tomflix-foundations-typography',
  template: '<p class="text-base font-normal">Inter, 16 px Fließtext, 600 für Titel</p>',
  styles: ':host { --et-font-family-heading: Georgia, serif; }',
})
export default class TomflixTypographyComponent {}
