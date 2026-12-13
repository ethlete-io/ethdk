import { Component } from '@angular/core';
import { SiteFooter } from '@design/components/site-footer';
import { SiteHeader } from '@design/components/site-header';

@Component({
  selector: 'et-privacy-board',
  template: `
    <et-site-header [active]="null" />
    <main>
      <h1>Privacy</h1>
      <a href="#cookies">Cookies</a>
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
