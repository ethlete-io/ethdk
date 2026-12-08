import { Directive, InjectionToken, computed, inject, signal } from '@angular/core';
import { ConsentHandler } from '@ethlete/core';

export const STREAM_CONSENT_TOKEN = new InjectionToken<StreamConsentDirective>('STREAM_CONSENT_TOKEN');

export const STREAM_USER_CONSENT_PROVIDER_TOKEN = new InjectionToken<ConsentHandler | null>(
  'STREAM_USER_CONSENT_PROVIDER_TOKEN',
);

export const injectStreamUserConsentProvider = () => inject(STREAM_USER_CONSENT_PROVIDER_TOKEN, { optional: true });

/**
 * Headless consent gate: holds whether the user agreed to load third-party stream players, via
 * your consent provider or its own state.
 */
@Directive({
  selector: '[etStreamConsent]',
  providers: [{ provide: STREAM_CONSENT_TOKEN, useExisting: StreamConsentDirective }],
})
export class StreamConsentDirective {
  private handler = injectStreamUserConsentProvider();
  private localGranted = signal(false);

  public isGranted = this.handler ? computed(() => (this.handler as ConsentHandler).isGranted()) : this.localGranted;
  public hasSettings = typeof this.handler?.openSettings === 'function';

  public grant() {
    if (this.handler) {
      this.handler.grant();
    } else {
      this.localGranted.set(true);
    }
  }

  public revoke() {
    if (this.handler) {
      this.handler.revoke?.();
    } else {
      this.localGranted.set(false);
    }
  }

  public openSettings() {
    this.handler?.openSettings?.();
  }
}
