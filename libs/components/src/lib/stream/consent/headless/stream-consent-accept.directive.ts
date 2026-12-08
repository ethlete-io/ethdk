import { Directive, inject } from '@angular/core';
import { STREAM_CONSENT_TOKEN } from './stream-consent.directive';

/**
 * Apply to a button to grant stream consent on click.
 */
@Directive({
  selector: '[etStreamConsentAccept]',
  host: {
    '(click)': 'consent.grant()',
  },
})
export class StreamConsentAcceptDirective {
  protected consent = inject(STREAM_CONSENT_TOKEN);
}
