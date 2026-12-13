import { Component } from '@angular/core';
import { SiteFooter } from '@design/components/site-footer';
import { SiteHeader } from '@design/components/site-header';

@Component({
  selector: 'et-imprint-board',
  template: `
    <et-site-header [active]="null" />
    <main>
      <h1>Imprint</h1>
      <p>Example Ltd.</p>
    </main>
    <et-site-footer />
  `,
  imports: [SiteHeader, SiteFooter],
  styles: `
    :host {
      display: block;
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-solid);
    }
  `,
})
export default class DirectionComponent {}
