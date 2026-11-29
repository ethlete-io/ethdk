import { Component, ViewEncapsulation } from '@angular/core';

@Component({
  selector: 'ethlete-warm-up-leaf',
  template: '<span>leaf</span>',
  encapsulation: ViewEncapsulation.None,
})
export class WarmUpLeafComponent {}

@Component({
  selector: 'ethlete-warm-up-root',
  template: '<ethlete-warm-up-leaf />',
  encapsulation: ViewEncapsulation.None,
  imports: [WarmUpLeafComponent],
})
export class WarmUpRootComponent {}
