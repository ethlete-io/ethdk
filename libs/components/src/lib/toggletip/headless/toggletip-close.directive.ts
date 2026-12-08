import { Directive, inject } from '@angular/core';
import { OVERLAY_REF, OverlayRef } from '../../overlay';
import { ToggletipComponent } from '../toggletip.component';

/**
 * Makes the host a button that closes its toggletip.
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
