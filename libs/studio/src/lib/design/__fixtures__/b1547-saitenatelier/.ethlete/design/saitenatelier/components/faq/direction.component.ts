import { Component } from '@angular/core';

@Component({
  selector: 'et-saitenatelier-faq',
  template: `
    <section class="wrap">
      <div class="section-head">
        <span class="eyebrow">FAQ</span>
        <h2>Häufige Fragen</h2>
        <p class="sub">Noch was offen? Ruf an oder schreib per WhatsApp.</p>
      </div>
      <div class="faq-list">
        @for (f of items; track f.q) {
          <details [open]="$first">
            <summary>{{ f.q }}</summary>
            <p>{{ f.a }}</p>
          </details>
        }
      </div>
    </section>
  `,
  imports: [],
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
    section {
      display: grid;
      grid-template-columns: 1fr 1.6fr;
      gap: calc(var(--et-spacing) * 16);
      align-items: start;
    }
    .faq-list {
      border-top: 1px solid var(--et-surface-border-solid);
    }
    details {
      border-bottom: 1px solid var(--et-surface-border-solid);
    }
    summary {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: calc(var(--et-spacing) * 4);
      padding: calc(var(--et-spacing) * 5) 0;
      cursor: pointer;
      font-family: var(--et-font-family-heading);
      font-size: 20px;
      font-weight: 600;
      list-style: none;
    }
    summary::-webkit-details-marker {
      display: none;
    }
    summary::after {
      content: '+';
      flex: none;
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: var(--et-radius-full);
      background: color-mix(in srgb, var(--et-theme-color-primary-solid) 10%, transparent);
      color: var(--et-theme-color-ink-solid);
      font-family: var(--et-font-family);
      font-size: 20px;
      font-weight: 500;
    }
    details[open] summary::after {
      content: '–';
    }
    summary:hover {
      color: var(--et-theme-color-ink-solid);
    }
    summary:active::after {
      background: color-mix(in srgb, var(--et-theme-color-primary-solid) 20%, transparent);
    }
    summary:focus-visible {
      outline: 2px solid var(--et-theme-color-primary-solid);
      outline-offset: 4px;
      border-radius: var(--et-radius-xs);
    }
    details p {
      max-width: 62ch;
      padding-bottom: calc(var(--et-spacing) * 6);
      color: var(--et-surface-color-muted-solid);
    }
    @container (max-width: 760px) {
      section {
        grid-template-columns: 1fr;
        gap: 0;
      }
      summary {
        font-size: 17px;
      }
    }
  `,
})
export class Faq {
  protected readonly items = [
    {
      q: 'Ich bin in der Nähe – kann ich einfach vorbeikommen?',
      a: 'Grundsätzlich gern. Am besten vereinbarst du aber vorher einen Termin, dann habe ich genug Zeit für dein Instrument und eine gute Beratung.',
    },
    {
      q: 'Wie kann ich einen Termin vereinbaren?',
      a: 'Per Telefon unter 0177 1727220, per WhatsApp oder per E-Mail an service@saitenatelier.de.',
    },
    {
      q: 'Bekomme ich vorab einen Kostenvoranschlag?',
      a: 'Grundsätzlich ja. Aufwand und Kosten lassen sich aber oft erst abschätzen, wenn ich das Instrument gesehen habe. Die Preisliste gibt dir eine erste Orientierung.',
    },
    {
      q: 'Welche Zahlungsmethoden akzeptierst du?',
      a: 'Karte, bar (bitte passend, ich habe kein Wechselgeld), PayPal und Überweisung.',
    },
    {
      q: 'Bekomme ich eine Rechnung?',
      a: 'Ja, für jede Arbeit. Wenn du mir deine E-Mail-Adresse gibst, schicke ich sie dir digital.',
    },
    {
      q: 'Ich bin zufrieden – wie kann ich dir etwas Gutes tun?',
      a: 'Mit einer Bewertung bei Google hilfst du der Werkstatt sehr. Danke!',
    },
  ];
}

@Component({
  selector: 'et-saitenatelier-faq-board',
  template: `<et-saitenatelier-faq />`,
  imports: [Faq],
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
