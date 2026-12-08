import { Directive, inject } from '@angular/core';
import { STREAM_CONSENT_TOKEN } from './stream-consent.directive';

/**
 * Makes the host a button that grants consent so the stream player behind it can load.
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
