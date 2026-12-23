import { Directive, afterRenderEffect, booleanAttribute, input } from '@angular/core';
import { injectHostElement } from '@ethlete/core';

/** Scrolls its element into view when it becomes the marked one. */
@Directive({ selector: '[etRevealRow]' })
export class RevealRowDirective {
  private hostElement = injectHostElement();

  public etRevealRow = input(false, { transform: booleanAttribute });

  constructor() {
    afterRenderEffect(() => {
      if (this.etRevealRow()) this.hostElement.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }
}
