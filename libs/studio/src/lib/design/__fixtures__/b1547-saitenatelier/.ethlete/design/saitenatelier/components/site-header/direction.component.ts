import { Component, input } from '@angular/core';
import { ButtonComponent, IconButtonComponent, IconDirective } from '@ethlete/components';
import { provideSiteIcons } from '@design/foundations/icons';
import { Logo } from '@design/foundations/logo';

@Component({
  selector: 'et-site-header',
  template: `
    <div class="strip">
      <span class="hours"><i etIcon="et-clock"></i> Mo–Fr 10–17 Uhr · nur mit Termin</span>
      <span class="quick">
        <a href="tel:+491771727220"><i etIcon="sa-phone"></i> 0177 1727220</a>
        <a href="https://wa.me/491771727220"><i etIcon="sa-chat"></i> WhatsApp</a>
      </span>
    </div>
    <div class="bar">
      <a class="brand" href="/" aria-label="Saitenatelier Startseite"><et-logo [height]="56" /></a>
      <nav aria-label="Hauptnavigation">
        @for (item of items; track item.key) {
          <a [href]="item.href" [class.active]="item.key === active()">{{ item.label }}</a>
        }
      </nav>
      <a class="cta" et-button variant="filled" size="md" href="/kontakt">Termin anfragen</a>
      <span class="mobile-actions">
        <a et-icon-button href="tel:+491771727220" aria-label="Anrufen"><i etIcon="sa-phone"></i></a>
        <button et-icon-button type="button" aria-label="Menü öffnen"><i etIcon="sa-menu"></i></button>
      </span>
    </div>
  `,
  imports: [Logo, ButtonComponent, IconButtonComponent, IconDirective],
  providers: [provideSiteIcons()],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-solid);
      font-family: var(--et-font-family);
      border-bottom: 1px solid var(--et-surface-border-solid);
    }
    .strip {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: calc(var(--et-spacing) * 4);
      padding: calc(var(--et-spacing) * 2) calc(var(--et-spacing) * 10);
      border-bottom: 1px solid var(--et-surface-border-solid);
      font-size: 13px;
      color: var(--et-surface-color-muted-solid);
    }
    .strip i {
      width: 14px;
      height: 14px;
    }
    .hours,
    .quick a {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--et-spacing) * 1.5);
    }
    .quick {
      display: flex;
      gap: calc(var(--et-spacing) * 6);
    }
    .quick a {
      color: inherit;
      text-decoration: none;
      font-weight: 500;
    }
    .quick a:hover {
      color: var(--et-theme-color-ink-solid);
    }
    .quick a:active,
    nav a:active {
      color: color-mix(in srgb, var(--et-theme-color-ink-solid) 80%, var(--et-surface-color-solid));
    }
    .quick a:focus-visible,
    .brand:focus-visible,
    nav a:focus-visible {
      outline: 2px solid var(--et-theme-color-primary-solid);
      outline-offset: 4px;
      border-radius: var(--et-radius-xs);
    }
    .brand:hover {
      opacity: 0.85;
    }
    .bar {
      display: flex;
      align-items: center;
      gap: calc(var(--et-spacing) * 10);
      padding: calc(var(--et-spacing) * 4) calc(var(--et-spacing) * 10);
    }
    .brand {
      display: inline-flex;
    }
    nav {
      display: flex;
      gap: calc(var(--et-spacing) * 8);
      margin-left: auto;
    }
    nav a {
      position: relative;
      padding: calc(var(--et-spacing) * 2) 0;
      color: var(--et-surface-color-solid);
      font-size: 16px;
      font-weight: 500;
      text-decoration: none;
    }
    nav a::after {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 2px;
      border-radius: var(--et-radius-full);
      background: var(--et-theme-color-primary-solid);
      transform: scaleX(0);
      transition: transform 160ms ease;
    }
    nav a:hover::after,
    nav a.active::after {
      transform: scaleX(1);
    }
    nav a.active {
      color: var(--et-theme-color-ink-solid);
    }
    .cta {
      --et-button-border-radius: var(--et-radius-full);
    }
    .mobile-actions {
      display: none;
      gap: calc(var(--et-spacing) * 1);
      margin-left: auto;
    }
    @container (max-width: 760px) {
      .strip {
        justify-content: center;
        padding-inline: calc(var(--et-spacing) * 4);
      }
      .quick,
      nav,
      .cta {
        display: none;
      }
      .bar {
        padding: calc(var(--et-spacing) * 3) calc(var(--et-spacing) * 4);
      }
      .mobile-actions {
        display: flex;
      }
    }
  `,
})
export class SiteHeader {
  readonly active = input<'start' | 'leistungen' | 'kontakt' | null>('start');
  protected readonly items = [
    { key: 'start', label: 'Start', href: '/' },
    { key: 'leistungen', label: 'Leistungen & Preise', href: '/leistungen' },
    { key: 'kontakt', label: 'Kontakt', href: '/kontakt' },
  ];
}

@Component({
  selector: 'et-saitenatelier-site-header-board',
  template: `
    <span class="label">Desktop</span>
    <div class="frame"><et-site-header [active]="null" /></div>
    <span class="label">Mobil</span>
    <div class="frame mobile"><et-site-header active="leistungen" /></div>
  `,
  imports: [SiteHeader],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 3);
      padding: calc(var(--et-spacing) * 10);
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-muted-solid);
      font-family: var(--et-font-family);
      font-size: 13px;
    }
    .frame {
      overflow: hidden;
      margin-bottom: calc(var(--et-spacing) * 6);
      border: 1px solid var(--et-surface-border-solid);
      border-radius: var(--et-radius-md);
    }
    .frame {
      width: 100%;
      max-width: 1280px;
    }
    .frame.mobile {
      width: 390px;
    }
  `,
})
export default class DirectionComponent {}
