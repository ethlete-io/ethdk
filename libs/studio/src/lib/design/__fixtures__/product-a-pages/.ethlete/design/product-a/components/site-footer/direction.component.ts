import { Component } from '@angular/core';

@Component({
  selector: 'et-site-footer',
  template: `
    <footer>
      <a href="/imprint">Imprint</a>
      <a href="/privacy">Privacy</a>
      <a href="mailto:hello@example.com">hello@example.com</a>
    </footer>
  `,
  styles: `
    :host {
      display: block;
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-muted-solid);
    }
  `,
})
export class SiteFooter {}

@Component({
  selector: 'et-site-footer-board',
  template: `<et-site-footer />`,
  imports: [SiteFooter],
})
export default class DirectionComponent {}
