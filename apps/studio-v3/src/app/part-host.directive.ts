import { Directive, ElementRef, inject } from '@angular/core';
import { visibleRectOf } from './canvas-layout';

@Directive({ selector: '[etPart]' })
export class PartHostDirective {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  public partId() {
    return this.host.nativeElement.dataset['partId'] ?? '';
  }

  public rect() {
    const clips: DOMRect[] = [];
    for (let ancestor = this.host.nativeElement.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(ancestor);
      if (overflowX !== 'visible' || overflowY !== 'visible') clips.push(ancestor.getBoundingClientRect());
    }

    return visibleRectOf(this.host.nativeElement.getBoundingClientRect(), clips);
  }
}
