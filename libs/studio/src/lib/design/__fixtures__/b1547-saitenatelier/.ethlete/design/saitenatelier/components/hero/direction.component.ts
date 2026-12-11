import { Component } from '@angular/core';
import { ButtonComponent, IconDirective } from '@ethlete/components';
import { provideSiteIcons } from '@design/foundations/icons';
import { LogoMark } from '@design/foundations/logo';
import imgSchleifen from '@assets/schleifen.webp';
import imgLoeten from '@assets/loeten.webp';
import imgStrat from '@assets/lackieren-strat.webp';

@Component({
  selector: 'et-saitenatelier-hero',
  template: `
    <section class="hero-c wrap">
      <et-logo-mark [height]="56" />
      <span class="eyebrow">Instrumentenwerkstatt in Heikendorf</span>
      <h1>Deine Gitarre in <em>besten</em> Händen.</h1>
      <p class="lead">
        Saitenwechsel, Setup, Bundarbeiten, Elektronik und Modding für Gitarre, Bass und Co. – das Rundum-sorglos-Paket
        für dein Instrument.
      </p>
      <div class="actions">
        <a class="pill" et-button variant="filled" size="lg" href="tel:+491771727220">
          <i etIcon="sa-phone"></i> Termin anfragen
        </a>
        <a class="pill" et-button variant="outline" size="lg" href="https://wa.me/491771727220">
          <i etIcon="sa-chat"></i> WhatsApp
        </a>
      </div>
      <span class="hours"><i etIcon="et-clock"></i> Termine montags bis freitags, 10 bis 17 Uhr</span>
    </section>
    <div class="strip wrap">
      <img [src]="img.loeten" alt="Löten an der Elektronik einer Telecaster" />
      <img
        [src]="img.schleifen"
        alt="Akustikgitarre auf der Werkbank, daneben die Vorrichtung zum Anpassen der Stegeinlage"
      />
      <img [src]="img.strat" alt="Grundierter Strat-Korpus" />
    </div>
  `,
  imports: [LogoMark, ButtonComponent, IconDirective],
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
    :host {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 16);
    }
    .hero-c {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: calc(var(--et-spacing) * 6);
      text-align: center;
    }
    h1 {
      max-width: 14ch;
      font-size: 80px;
      line-height: 1.02;
    }
    h1 em {
      color: var(--et-theme-color-ink-solid);
    }
    .lead {
      max-width: 52ch;
      color: var(--et-surface-color-muted-solid);
      font-size: 20px;
      line-height: 1.5;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: calc(var(--et-spacing) * 3);
      margin-top: calc(var(--et-spacing) * 2);
    }
    .pill {
      --et-button-border-radius: var(--et-radius-full);
    }
    .hours {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--et-spacing) * 2);
      color: var(--et-surface-color-muted-solid);
      font-size: 14px;
    }
    .strip {
      display: grid;
      grid-template-columns: 1fr 1.4fr 1fr;
      align-items: end;
      gap: calc(var(--et-spacing) * 5);
    }
    .strip img {
      width: 100%;
      aspect-ratio: 3 / 4;
      object-fit: cover;
      border-radius: var(--et-radius-xl);
    }
    .strip img:nth-child(2) {
      aspect-ratio: 4 / 5;
    }
    @container (max-width: 760px) {
      h1 {
        font-size: 44px;
      }
      .lead {
        font-size: 18px;
      }
      .actions .pill {
        flex: 1;
      }
      .strip {
        grid-template-columns: 1fr 1fr;
      }
      .strip img:nth-child(3) {
        display: none;
      }
    }
  `,
})
export class Hero {
  protected readonly img = { schleifen: imgSchleifen, loeten: imgLoeten, strat: imgStrat };
}

@Component({
  selector: 'et-saitenatelier-hero-board',
  template: `<et-saitenatelier-hero />`,
  imports: [Hero],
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
