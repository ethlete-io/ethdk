import { Directive, ElementRef, inject, Injector } from '@angular/core';
import { shownRectOf } from './canvas-layout';

@Directive({ selector: '[etPart]', exportAs: 'etPart' })
export class PartHostDirective {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  public injector = inject(Injector);

  public partId() {
    return this.host.nativeElement.dataset['partId'] ?? '';
  }

  public rect() {
    return shownRectOf(this.host.nativeElement);
  }
}
