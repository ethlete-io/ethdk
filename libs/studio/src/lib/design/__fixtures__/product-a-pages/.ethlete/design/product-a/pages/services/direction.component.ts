import { Component } from '@angular/core';
import { SiteFooter } from '@design/components/site-footer';
import { SiteHeader } from '@design/components/site-header';

@Component({
  selector: 'et-services-board',
  template: `
    <et-site-header active="services" />
    <main>
      <h1>Services</h1>
      <a href="/contact">Ask for a date</a>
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
