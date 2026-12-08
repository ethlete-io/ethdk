import { Component, ViewEncapsulation, inject } from '@angular/core';
import { IconDirective, TIMES_ICON, provideIcons } from '../icon';
import { createIdFactory } from '../internals/id-factory';
import { ChipDirective, ChipRemoveDirective } from './headless';

const createChipLabelId = /* @__PURE__ */ createIdFactory('et-chip-label');

/**
 * A compact pill for a tag, filter or selected value, optionally removable. Use `<et-chip>` and
 * listen to `remove`.
 */
@Component({
  selector: 'et-chip',
  templateUrl: './chip.component.html',
  styleUrl: './chip.component.css',
  encapsulation: ViewEncapsulation.None,
  imports: [ChipRemoveDirective, IconDirective],
  providers: [provideIcons(TIMES_ICON)],
  hostDirectives: [
    {
      directive: ChipDirective,
      inputs: ['disabled', 'removable'],
      outputs: ['remove'],
    },
  ],
  host: {
    class: 'et-chip',
  },
})
export class ChipComponent {
  protected chip = inject(ChipDirective);
  protected labelId = createChipLabelId();
}
