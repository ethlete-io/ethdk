import { Component } from '@angular/core';

@Component({
  selector: 'et-hoerbar-radius-board',
  template: ``,
  styles: `
    :host {
      display: block;
      --et-radius-xs: 4px;
      --et-radius-sm: 8px;
      --et-radius-md: 12px;
      --et-radius-lg: 16px;
      --et-radius-xl: 24px;
      --et-radius-full: 9999px;
    }
  `,
})
export default class DirectionComponent {}

export const switches = {} as const;
