import { Component } from '@angular/core';
import { LogoMark } from '@design/foundations/logo';

@Component({
  selector: 'et-saitenatelier-site-footer',
  template: `
    <footer>
      <div class="wrap inner">
        <div class="brand">
          <et-logo-mark [height]="36" />
          <span>Saitenatelier Instrumentenwerkstatt<br />Steven Osbar · Korügen 9 · 24226 Heikendorf</span>
        </div>
        <nav aria-label="Fußnavigation">
          <a href="/leistungen">Leistungen &amp; Preise</a>
          <a href="/kontakt">Kontakt</a>
          <a href="https://instagram.com/saitenatelier">Instagram</a>
          <a href="/impressum">Impressum</a>
          <a href="/datenschutz">Datenschutz</a>
        </nav>
      </div>
    </footer>
  `,
  imports: [LogoMark],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      color: var(--et-surface-color-solid);
      font-family: var(--et-font-family);
      font-size: 16px;
      line-height: 1.6;
    }
    .wrap {
      width: 100%;
      max-width: 1200px;
      margin-inline: auto;
      padding-inline: calc(var(--et-spacing) * 10);
      box-sizing: border-box;
    }
    h1,
    h2,
    h3 {
      margin: 0;
      font-family: var(--et-font-family-heading);
      font-weight: 600;
      letter-spacing: -0.01em;
      line-height: 1.1;
    }
    h2 {
      font-size: 40px;
    }
    h3 {
      font-size: 22px;
    }
    p {
      margin: 0;
    }
    i[etIcon] {
      width: 18px;
      height: 18px;
      flex: none;
    }
    .eyebrow {
      color: var(--et-theme-color-ink-solid);
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.18em;
      text-transform: uppercase;
    }
    .sub {
      color: var(--et-surface-color-muted-solid);
    }
    .more {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--et-spacing) * 2);
      align-self: flex-start;
      color: var(--et-theme-color-ink-solid);
      font-weight: 600;
      text-decoration: none;
    }
    .more:hover {
      text-decoration: underline;
      text-underline-offset: 4px;
    }
    .more:active {
      opacity: 0.8;
    }
    .more:focus-visible {
      outline: 2px solid var(--et-theme-color-primary-solid);
      outline-offset: 4px;
      border-radius: var(--et-radius-xs);
    }
    .section-head {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 3);
      margin-bottom: calc(var(--et-spacing) * 10);
    }
    @container (max-width: 760px) {
      .wrap {
        padding-inline: calc(var(--et-spacing) * 5);
      }
      h2 {
        font-size: 30px;
      }
    }
    footer {
      padding-block: calc(var(--et-spacing) * 10);
      border-top: 1px solid var(--et-surface-border-solid);
      color: var(--et-surface-color-muted-solid);
      font-size: 14px;
    }
    .inner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: calc(var(--et-spacing) * 8);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: calc(var(--et-spacing) * 4);
    }
    nav {
      display: flex;
      flex-wrap: wrap;
      gap: calc(var(--et-spacing) * 6);
    }
    a {
      color: inherit;
      text-decoration: none;
    }
    a:hover {
      color: var(--et-theme-color-ink-solid);
    }
    a:active {
      opacity: 0.8;
    }
    a:focus-visible {
      outline: 2px solid var(--et-theme-color-primary-solid);
      outline-offset: 4px;
      border-radius: var(--et-radius-xs);
    }
    @container (max-width: 760px) {
      .inner {
        flex-direction: column;
        align-items: flex-start;
      }
    }
  `,
})
export class SiteFooter {}

@Component({
  selector: 'et-saitenatelier-site-footer-board',
  template: `<et-saitenatelier-site-footer />`,
  imports: [SiteFooter],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      padding-block: calc(var(--et-spacing) * 12);
      background: var(--et-surface-background-solid);
    }
  `,
})
export default class DirectionComponent {}
