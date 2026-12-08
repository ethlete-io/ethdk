import { Directive, input } from '@angular/core';

/**
 * The button that selects a tab panel of a tab group.
 */
@Directive({
  selector: '[etTabTrigger]',
  host: {
    '[attr.aria-controls]': 'panelId()',
  },
})
export class TabTriggerDirective {
  public panelId = input<string | null>(null);
}
