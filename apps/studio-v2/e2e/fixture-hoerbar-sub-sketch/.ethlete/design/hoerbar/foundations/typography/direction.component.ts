import { Component } from '@angular/core';

@Component({
  selector: 'et-hoerbar-typography-board',
  template: ``,
  styles: `
    :host {
      display: block;
      --et-font-family: 'Nunito', sans-serif;
      --et-font-family-heading: 'Nunito', sans-serif;
    }
  `,
})
export default class DirectionComponent {}

export const switches = {} as const;
