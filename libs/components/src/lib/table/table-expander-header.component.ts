import { Component, ViewEncapsulation } from '@angular/core';
import { mountVisuallyHidden } from '@ethlete/core';
import { injectTableFeatureHost } from './headless/table-features';

/**
 * The visually hidden heading of the expander column, stamped into its header cell by `etTableRowExpansion`.
 *
 * @internal
 */
@Component({
  selector: 'et-table-expander-header',
  template: `<span class="et-visually-hidden">{{ table.resolvedLabels().rowDetailColumn }}</span>`,
  encapsulation: ViewEncapsulation.None,
})
export class TableExpanderHeaderComponent {
  protected table = injectTableFeatureHost('etTableRowExpansion');

  constructor() {
    mountVisuallyHidden();
  }
}
