import { Component, input } from '@angular/core';

@Component({
  selector: 'et-site-header',
  template: `
    <a class="brand" href="/">Product A</a>
    <nav>
      @for (item of items; track item.key) {
        <a [href]="item.href" [class.active]="item.key === active()">{{ item.label }}</a>
      }
    </nav>
    <a class="cta" href="/contact">Book a visit</a>
  `,
  styles: `
    :host {
      display: flex;
      gap: calc(var(--et-spacing) * 4);
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-solid);
    }
  `,
})
export class SiteHeader {
  readonly active = input<'start' | 'services' | 'contact' | null>('start');
  protected readonly items = [
    { key: 'start', label: 'Start', href: '/' },
    { key: 'services', label: 'Services', href: '/services' },
    { key: 'contact', label: 'Contact', href: '/contact' },
  ];
}

@Component({
  selector: 'et-site-header-board',
  template: `
    <span class="label">Desktop</span>
    <et-site-header [active]="null" />
  `,
  imports: [SiteHeader],
})
export default class DirectionComponent {}
