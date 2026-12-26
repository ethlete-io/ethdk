import { Component, ViewEncapsulation } from '@angular/core';
import { injectStyleManager } from '../providers';

@Component({
  selector: 'et-force-invisible-styles',
  template: '',
  styleUrl: './force-invisible-styles.component.css',
  encapsulation: ViewEncapsulation.None,
})
export class ForceInvisibleStylesComponent {}

export const mountForceInvisibleStyles = () => injectStyleManager().mount(ForceInvisibleStylesComponent);
