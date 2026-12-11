import { Component } from '@angular/core';

@Component({
  selector: 'et-saitenatelier-steps',
  template: `
    <section class="wrap">
      <div class="section-head">
        <span class="eyebrow">So läuft's</span>
        <h2>In drei Schritten zum spielbereiten Instrument</h2>
      </div>
      <ol>
        @for (st of steps; track st.title; let i = $index) {
          <li>
            <span class="num">{{ i + 1 }}</span>
            <h3>{{ st.title }}</h3>
            <p>{{ st.text }}</p>
          </li>
        }
      </ol>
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
    ol {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: calc(var(--et-spacing) * 8);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 3);
      padding-top: calc(var(--et-spacing) * 6);
      border-top: 2px solid var(--et-theme-color-primary-solid);
    }
    .num {
      font-family: var(--et-font-family-heading);
      font-size: 48px;
      font-weight: 600;
      line-height: 1;
      color: var(--et-theme-color-ink-solid);
    }
    li p {
      color: var(--et-surface-color-muted-solid);
    }
    @container (max-width: 760px) {
      ol {
        grid-template-columns: 1fr;
        gap: calc(var(--et-spacing) * 6);
      }
      .num {
        font-size: 36px;
      }
    }
  `,
})
export class Steps {
  protected readonly steps = [
    { title: 'Melde dich', text: 'Per Telefon, WhatsApp oder E-Mail. Wir finden einen Termin, der passt.' },
    {
      title: 'Bring dein Instrument vorbei',
      text: 'Korügen 9 in Heikendorf, im Hinterhof. Wir schauen es uns gemeinsam an.',
    },
    { title: 'Hol es spielbereit ab', text: 'Bezahlen per Karte, bar, PayPal oder Überweisung – mit Rechnung.' },
  ];
}

@Component({
  selector: 'et-saitenatelier-steps-board',
  template: `<et-saitenatelier-steps />`,
  imports: [Steps],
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
