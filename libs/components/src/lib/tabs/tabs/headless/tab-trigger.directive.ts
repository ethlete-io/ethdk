import { Directive, input } from '@angular/core';

/**
 * Associates a tab trigger with its panel through `aria-controls`.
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
