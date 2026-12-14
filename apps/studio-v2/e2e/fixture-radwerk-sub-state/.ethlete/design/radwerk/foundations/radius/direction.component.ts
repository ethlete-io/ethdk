import { Component } from '@angular/core';

@Component({
  selector: 'et-radwerk-radius-board',
  template: ``,
  styles: `
    :host {
      display: block;
      --et-radius-xs: 6px;
      --et-radius-sm: 8px;
      --et-radius-md: 12px;
      --et-radius-lg: 18px;
      --et-radius-xl: 24px;
      --et-radius-full: 9999px;
    }
  `,
})
export default class DirectionComponent {}

export const switches = {} as const;
