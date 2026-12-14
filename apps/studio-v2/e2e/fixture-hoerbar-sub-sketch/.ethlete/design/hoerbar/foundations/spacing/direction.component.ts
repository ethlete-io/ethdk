import { Component } from '@angular/core';

@Component({
  selector: 'et-hoerbar-spacing-board',
  template: ``,
  styles: `
    :host {
      display: block;
      --et-spacing: 4px;
    }
  `,
})
export default class DirectionComponent {}

export const switches = {} as const;
