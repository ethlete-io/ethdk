import { Directive, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { injectHostElement } from '@ethlete/core';
import { EMPTY, filter, fromEvent, map, tap } from 'rxjs';
import { frameMessageOf } from '../canvas-frame';

// Chromium paints an opaque backdrop behind a frame page whose root `color-scheme` differs from the iframe's
// (CSS Color Adjustment, "color-scheme" on embedded documents), so the iframe takes the scheme its page reports.
@Directive({
  selector: 'iframe[ethleteFrameScheme]',
  host: { '[style.color-scheme]': 'scheme()' },
})
export class FrameSchemeDirective {
  private iframe = injectHostElement<HTMLIFrameElement>();

  protected scheme = signal<string | null>(null);

  constructor() {
    const host = this.iframe.ownerDocument.defaultView;

    (host ? fromEvent<MessageEvent>(host, 'message') : EMPTY)
      .pipe(
        filter((event) => event.source === this.iframe.contentWindow),
        map((event) => frameMessageOf(event.data)),
        map((message) => (message?.type === 'height' ? (message.scheme ?? null) : null)),
        filter((scheme) => scheme !== null),
        tap((scheme) => this.scheme.set(scheme)),
        takeUntilDestroyed(),
      )
      .subscribe();
  }
}
