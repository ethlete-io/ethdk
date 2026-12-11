import { Component } from '@angular/core';
import { IconDirective } from '@ethlete/components';
import { provideSiteIcons } from '@design/foundations/icons';
import { ProvideSurfaceDirective } from '@ethlete/core';

@Component({
  selector: 'et-saitenatelier-visit-info',
  template: `
    <div class="wrap">
      <section class="visit" etProvideSurface="card">
        <div class="col">
          <h3><i etIcon="et-clock"></i> Öffnungszeiten</h3>
          <dl>
            <dt>Mo–Fr</dt>
            <dd>10–17 Uhr</dd>
            <dt>Sa–So</dt>
            <dd>geschlossen</dd>
          </dl>
          <p class="note">Bitte nur mit Termin – dann habe ich Zeit für dich und dein Instrument.</p>
        </div>
        <div class="col">
          <h3><i etIcon="sa-phone"></i> Kontakt</h3>
          <a class="contact-link" href="tel:+491771727220">
            <i etIcon="sa-phone"></i>
            <span><small>Anrufen</small>0177 1727220</span>
          </a>
          <a class="contact-link" href="https://wa.me/491771727220">
            <i etIcon="sa-chat"></i>
            <span><small>Nachricht</small>per WhatsApp schreiben</span>
          </a>
          <a class="contact-link" href="mailto:service@saitenatelier.de">
            <i etIcon="sa-mail"></i>
            <span><small>E-Mail</small>service&#64;saitenatelier.de</span>
          </a>
        </div>
        <div class="col">
          <h3><i etIcon="et-location"></i> Anfahrt</h3>
          <address>Korügen 9<br />24226 Heikendorf</address>
          <p class="note">
            Die Werkstatt liegt im Hinterhof, Parkplätze direkt auf dem Gelände. Nicht gefunden? Kurz anrufen.
          </p>
          <a class="more" href="https://maps.google.com/?q=Korügen+9,+24226+Heikendorf"
            >Route planen <i etIcon="et-arrow-right"></i
          ></a>
        </div>
      </section>
    </div>
  `,
  imports: [IconDirective, ProvideSurfaceDirective],
  providers: [provideSiteIcons()],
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
    .visit {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: calc(var(--et-spacing) * 10);
      padding: calc(var(--et-spacing) * 12);
      border: 1px solid var(--et-surface-border-solid);
      border-radius: var(--et-radius-xl);
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-solid);
    }
    .col {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 3);
    }
    .col h3 {
      display: flex;
      align-items: center;
      gap: calc(var(--et-spacing) * 2);
      margin-bottom: calc(var(--et-spacing) * 2);
    }
    .col h3 i {
      color: var(--et-theme-color-ink-solid);
    }
    dl {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: calc(var(--et-spacing) * 1) calc(var(--et-spacing) * 6);
      margin: 0;
    }
    dt {
      font-weight: 600;
    }
    dd {
      margin: 0;
    }
    address {
      font-style: normal;
    }
    .note {
      color: var(--et-surface-color-muted-solid);
      font-size: 15px;
    }
    .contact-link {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--et-spacing) * 3);
      color: var(--et-surface-color-solid);
      font-weight: 500;
      text-decoration: none;
    }
    .contact-link i {
      color: var(--et-theme-color-ink-solid);
    }
    .contact-link span {
      display: flex;
      flex-direction: column;
      line-height: 1.35;
    }
    .contact-link small {
      color: var(--et-surface-color-muted-solid);
      font-size: 12px;
      font-weight: 500;
    }
    .contact-link:hover {
      color: var(--et-theme-color-ink-solid);
    }
    .contact-link:active {
      opacity: 0.8;
    }
    .contact-link:focus-visible {
      outline: 2px solid var(--et-theme-color-primary-solid);
      outline-offset: 4px;
      border-radius: var(--et-radius-xs);
    }
    @container (max-width: 760px) {
      .visit {
        grid-template-columns: 1fr;
        gap: calc(var(--et-spacing) * 8);
        padding: calc(var(--et-spacing) * 6);
      }
    }
  `,
})
export class VisitInfo {}

@Component({
  selector: 'et-saitenatelier-visit-info-board',
  template: `<et-saitenatelier-visit-info />`,
  imports: [VisitInfo],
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
