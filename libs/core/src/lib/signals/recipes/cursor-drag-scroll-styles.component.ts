import { Component, ViewEncapsulation } from '@angular/core';
import { injectStyleManager } from '../../providers/style-manager';

@Component({
  selector: 'et-cursor-drag-scroll-styles',
  template: '',
  styleUrl: './cursor-drag-scroll-styles.component.css',
  encapsulation: ViewEncapsulation.None,
})
export class CursorDragScrollStylesComponent {}

export const mountCursorDragScrollStyles = () => injectStyleManager().mount(CursorDragScrollStylesComponent);
