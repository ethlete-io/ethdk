import { Directive, inject } from '@angular/core';
import { OVERLAY_REF, OverlayRef } from '../../overlay';
import { ToggletipComponent } from '../toggletip.component';

/**
 * Apply to a button to close its toggletip on click.
 */
@Directive({
  selector: '[etToggletipClose]',
  host: {
    '(click)': 'overlayRef.close()',
  },
})
export class ToggletipCloseDirective {
  protected overlayRef = inject<OverlayRef<ToggletipComponent, unknown>>(OVERLAY_REF);
}
