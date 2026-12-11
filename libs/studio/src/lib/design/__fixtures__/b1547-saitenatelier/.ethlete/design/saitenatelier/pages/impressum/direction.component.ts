import { Component } from '@angular/core';
import { SiteFooter } from '@design/components/site-footer';
import { SiteHeader } from '@design/components/site-header';

@Component({
  selector: 'et-saitenatelier-impressum-board',
  template: `
    <et-site-header [active]="null" />

    <main class="wrap">
      <header class="intro">
        <span class="eyebrow">Rechtliches</span>
        <h1>Impressum</h1>
      </header>

      <dl class="facts">
        <div class="row">
          <dt>Angaben gemäß § 5 DDG</dt>
          <dd>
            <address>
              Steven Osbar<br />
              Saitenatelier Instrumentenwerkstatt<br />
              Korügen 9<br />
              24226 Heikendorf
            </address>
          </dd>
        </div>
        <div class="row">
          <dt>Kontakt</dt>
          <dd>
            <p>Telefon: <a class="link" href="tel:+491771727220">0177 1727220</a></p>
            <p>E-Mail: <a class="link" href="mailto:service@saitenatelier.de">service@saitenatelier.de</a></p>
          </dd>
        </div>
        <div class="row">
          <dt>Umsatzsteuer-ID</dt>
          <dd>Umsatzsteuer-Identifikationsnummer gemäß § 27a Umsatzsteuergesetz: 2616007570</dd>
        </div>
        <div class="row">
          <dt>Redaktionell verantwortlich</dt>
          <dd>Steven Osbar, Anschrift wie oben</dd>
        </div>
        <div class="row">
          <dt>Zentrale Kontaktstelle nach dem Digital Services Act</dt>
          <dd>
            <p>
              Nach Art. 11 und 12 der Verordnung (EU) 2022/2065 (DSA) ist die zentrale Kontaktstelle für Behörden sowie
              für Nutzerinnen und Nutzer:
              <a class="link" href="mailto:service@saitenatelier.de">service@saitenatelier.de</a>
            </p>
            <p class="muted">Sprachen: Deutsch, Englisch</p>
          </dd>
        </div>
      </dl>
    </main>

    <et-saitenatelier-site-footer />
  `,
  imports: [SiteHeader, SiteFooter],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-solid);
      font-family: var(--et-font-family);
      font-size: 16px;
      line-height: 1.65;
    }
    main {
      padding: calc(var(--et-spacing) * 16) 0 calc(var(--et-spacing) * 24);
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
      line-height: 1.15;
    }
    h1 {
      font-size: 56px;
    }
    h2 {
      font-size: 26px;
    }
    h3 {
      font-size: 19px;
    }
    p,
    ul,
    address {
      margin: 0;
    }
    address {
      font-style: normal;
    }
    .eyebrow {
      color: var(--et-theme-color-ink-solid);
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.18em;
      text-transform: uppercase;
    }
    .intro {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 4);
      margin-bottom: calc(var(--et-spacing) * 14);
    }
    .lead {
      max-width: 60ch;
      color: var(--et-surface-color-muted-solid);
      font-size: 18px;
    }
    .muted {
      color: var(--et-surface-color-muted-solid);
    }
    .link {
      color: var(--et-theme-color-ink-solid);
      font-weight: 500;
      text-decoration: underline;
      text-decoration-color: color-mix(in srgb, var(--et-theme-color-ink-solid) 35%, transparent);
      text-underline-offset: 3px;
    }
    .link:hover {
      text-decoration-color: currentColor;
    }
    .link:active {
      color: var(--et-surface-color-solid);
    }
    .link:focus-visible {
      border-radius: var(--et-radius-xs);
      outline: 2px solid var(--et-theme-color-primary-solid);
      outline-offset: 2px;
    }
    main {
      max-width: 960px;
    }
    .facts {
      margin: 0;
      border-top: 1px solid var(--et-surface-border-solid);
    }
    .row {
      display: grid;
      grid-template-columns: 280px 1fr;
      gap: calc(var(--et-spacing) * 10);
      padding: calc(var(--et-spacing) * 7) 0;
      border-bottom: 1px solid var(--et-surface-border-solid);
    }
    dt {
      font-family: var(--et-font-family-heading);
      font-size: 19px;
      font-weight: 600;
      line-height: 1.3;
    }
    dd {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 2);
      margin: 0;
    }
    @container (max-width: 760px) {
      main {
        padding-top: calc(var(--et-spacing) * 8);
      }
      .wrap {
        padding-inline: calc(var(--et-spacing) * 5);
      }
      h1 {
        font-size: 38px;
      }
      .intro {
        margin-bottom: calc(var(--et-spacing) * 8);
      }
      .row {
        grid-template-columns: 1fr;
        gap: calc(var(--et-spacing) * 2);
        padding: calc(var(--et-spacing) * 5) 0;
      }
    }
  `,
})
export default class DirectionComponent {}
