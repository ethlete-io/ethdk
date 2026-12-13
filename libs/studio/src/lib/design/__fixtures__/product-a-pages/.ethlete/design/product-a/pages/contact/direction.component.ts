import { Component } from '@angular/core';
import { SiteFooter } from '@design/components/site-footer';
import { SiteHeader } from '@design/components/site-header';

@Component({
  selector: 'et-contact-board',
  template: `
    <et-site-header active="contact" />
    <main>
      <h1>Contact</h1>
      <a href="tel:+490000000000">Call</a>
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
