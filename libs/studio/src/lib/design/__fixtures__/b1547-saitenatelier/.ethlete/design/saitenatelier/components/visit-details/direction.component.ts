import { Component } from '@angular/core';
import { IconDirective } from '@ethlete/components';
import { provideSiteIcons } from '@design/foundations/icons';

const HOURS = [
  { days: 'Montag – Freitag', time: '10 – 17 Uhr' },
  { days: 'Samstag & Sonntag', time: 'geschlossen' },
];

@Component({
  selector: 'et-saitenatelier-visit-details',
  template: `
    <section class="wrap visit">
      <div class="block">
        <h2><i etIcon="et-clock"></i> Öffnungszeiten</h2>
        <dl class="hours">
          @for (h of hours; track h.days) {
            <div>
              <dt>{{ h.days }}</dt>
              <dd>{{ h.time }}</dd>
            </div>
          }
        </dl>
        <p class="note">Bitte nur mit Termin – dann habe ich Zeit für dich und dein Instrument.</p>
      </div>

      <div class="block">
        <h2><i etIcon="et-location"></i> Anfahrt</h2>
        <address>
          Saitenatelier Instrumentenwerkstatt<br />
          Korügen 9<br />
          24226 Heikendorf
        </address>
        <p class="note">
          Die Werkstatt liegt im Hinterhof. Parkplätze gibt es direkt auf dem Gelände. Nicht gefunden? Kurz anrufen.
        </p>
        <a class="more" href="https://maps.google.com/?q=Korügen+9,+24226+Heikendorf"
          >Route planen <i etIcon="et-arrow-right"></i
        ></a>
      </div>
    </section>
  `,
  imports: [IconDirective],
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
    h2,
    h3 {
      margin: 0;
      font-family: var(--et-font-family-heading);
      font-weight: 600;
      letter-spacing: -0.01em;
      line-height: 1.1;
    }
    p {
      margin: 0;
    }
    i[etIcon] {
      width: 18px;
      height: 18px;
    }
    h2 {
      display: flex;
      align-items: center;
      gap: calc(var(--et-spacing) * 3);
      font-size: 28px;
    }
    h2 i {
      width: 22px;
      height: 22px;
      color: var(--et-theme-color-ink-solid);
    }
    .visit {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: calc(var(--et-spacing) * 16);
    }
    .block {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 5);
      padding-top: calc(var(--et-spacing) * 8);
      border-top: 1px solid var(--et-surface-border-solid);
    }
    .hours {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 2);
      margin: 0;
    }
    .hours div {
      display: flex;
      justify-content: space-between;
      gap: calc(var(--et-spacing) * 4);
      padding-bottom: calc(var(--et-spacing) * 2);
      border-bottom: 1px dotted var(--et-surface-border-solid);
    }
    .hours dt {
      font-weight: 500;
    }
    .hours dd {
      margin: 0;
      color: var(--et-surface-color-muted-solid);
    }
    address {
      font-size: 18px;
      font-style: normal;
      line-height: 1.5;
    }
    .note {
      color: var(--et-surface-color-muted-solid);
    }
    .more {
      display: inline-flex;
      align-items: center;
      align-self: start;
      gap: calc(var(--et-spacing) * 2);
      color: var(--et-theme-color-ink-solid);
      font-weight: 600;
      text-decoration: none;
    }
    .more:hover {
      text-decoration: underline;
      text-underline-offset: 4px;
    }
    .more:active {
      color: var(--et-surface-color-solid);
    }
    .more:focus-visible {
      border-radius: var(--et-radius-xs);
      outline: 2px solid var(--et-theme-color-primary-solid);
      outline-offset: 3px;
    }
    @container (max-width: 760px) {
      .wrap {
        padding-inline: calc(var(--et-spacing) * 5);
      }
      h2 {
        font-size: 24px;
      }
      .visit {
        grid-template-columns: 1fr;
        gap: calc(var(--et-spacing) * 10);
      }
    }
  `,
})
export class VisitDetails {
  protected readonly hours = HOURS;
}

@Component({
  selector: 'et-saitenatelier-visit-details-board',
  template: `<et-saitenatelier-visit-details />`,
  imports: [VisitDetails],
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
