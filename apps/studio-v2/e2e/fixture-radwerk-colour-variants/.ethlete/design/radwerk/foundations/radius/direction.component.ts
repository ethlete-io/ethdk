import { Component } from '@angular/core';

@Component({
  selector: 'et-radwerk-radius-board',
  template: ``,
  styles: `
    :host {
      display: block;
      --et-radius-xs: 4px;
      --et-radius-sm: 6px;
      --et-radius-md: 10px;
      --et-radius-lg: 16px;
      --et-radius-xl: 24px;
      --et-radius-full: 9999px;
    }
  `,
})
export default class DirectionComponent {}

export const switches = {} as const;
