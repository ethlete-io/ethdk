import { Directive, booleanAttribute, input } from '@angular/core';

/**
 * Excludes the host from the item measuring and snapping of its `[etScrollable]`.
 */
@Directive({
  selector: `[etScrollableIgnoreChild]`,
  host: {
    '[attr.etScrollableIgnoreChild]': 'enabled() ? "" : null',
  },
})
export class ScrollableIgnoreChildDirective {
  public enabled = input(true, { transform: booleanAttribute });
}
