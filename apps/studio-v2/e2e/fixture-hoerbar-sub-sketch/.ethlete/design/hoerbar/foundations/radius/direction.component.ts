import { Component } from '@angular/core';

@Component({
  selector: 'et-hoerbar-radius-board',
  template: ``,
  styles: `
    :host {
      display: block;
      --et-radius-xs: 4px;
      --et-radius-sm: 8px;
      --et-radius-md: 14px;
      --et-radius-lg: 20px;
      --et-radius-xl: 28px;
      --et-radius-full: 999px;
    }
  `,
})
export default class DirectionComponent {}

export const switches = {} as const;
