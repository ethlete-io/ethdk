import { Component } from '@angular/core';
import { ARROW_RIGHT_ICON, IconDirective, provideIcons } from '@ethlete/components';
import imgFeilen from '@assets/feilen.webp';
import imgLoeten from '@assets/loeten.webp';
import imgShielding from '@assets/shielding.webp';
import imgTaylor from '@assets/taylor-t5.webp';

@Component({
  selector: 'et-saitenatelier-service-teaser',
  template: `
    <section class="wrap">
      <div class="section-head">
        <span class="eyebrow">Leistungen</span>
        <h2>Was ich für dein Instrument tue</h2>
      </div>
      <div class="service-grid">
        @for (s of services; track s.title) {
          <a class="service" href="/leistungen">
            <img [src]="s.img" [alt]="s.alt" />
            <div class="service-body">
              <h3>{{ s.title }}</h3>
              <p>{{ s.text }}</p>
              <span class="price">ab {{ s.from }} €</span>
            </div>
          </a>
        }
      </div>
      <a class="more" href="/leistungen">Alle Leistungen &amp; Preise <i etIcon="et-arrow-right"></i></a>
    </section>
  `,
  imports: [IconDirective],
  providers: [provideIcons(ARROW_RIGHT_ICON)],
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
      display: flex;
      flex-direction: column;
    }
    .service-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: calc(var(--et-spacing) * 8);
      margin-bottom: calc(var(--et-spacing) * 8);
    }
    .service {
      display: flex;
      flex-direction: column;
      overflow: hidden;
      border: 1px solid var(--et-surface-border-solid);
      border-radius: var(--et-radius-lg);
      color: inherit;
      text-decoration: none;
      transition:
        transform 160ms ease,
        box-shadow 160ms ease;
    }
    .service:hover {
      transform: translateY(-2px);
      box-shadow: 0 12px 32px color-mix(in srgb, var(--et-surface-color-solid) 8%, transparent);
    }
    .service:active {
      transform: none;
    }
    .service:focus-visible {
      outline: 2px solid var(--et-theme-color-primary-solid);
      outline-offset: 4px;
    }
    .service img {
      display: block;
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: cover;
    }
    .service-body {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 2);
      padding: calc(var(--et-spacing) * 6) calc(var(--et-spacing) * 8) calc(var(--et-spacing) * 8);
    }
    .service-body h3 {
      font-size: 28px;
    }
    .service-body p {
      color: var(--et-surface-color-muted-solid);
      font-size: 15px;
    }
    .price {
      margin-top: auto;
      padding-top: calc(var(--et-spacing) * 2);
      color: var(--et-theme-color-ink-solid);
      font-weight: 600;
    }
    @container (max-width: 760px) {
      .service-grid {
        grid-template-columns: 1fr;
        gap: calc(var(--et-spacing) * 5);
      }
      .service-body {
        padding: calc(var(--et-spacing) * 5);
      }
      .service-body h3 {
        font-size: 22px;
      }
    }
  `,
})
export class ServiceTeaser {
  protected readonly services = [
    {
      title: 'Saiten & Setup',
      text: 'Saitenwechsel, Saitenlage, Halskrümmung, Intonation.',
      from: 20,
      img: imgTaylor,
      alt: 'Taylor T5 im Herbstlaub',
    },
    {
      title: 'Bünde & Sattel',
      text: 'Abrichten, Neubundierung, Sattel und Stegeinlage.',
      from: 40,
      img: imgFeilen,
      alt: 'Sattelfeilen an der Kopfplatte einer Gitarre',
    },
    {
      title: 'Elektronik',
      text: 'Potis, Schalter, Buchsen und Tonabnehmer tauschen.',
      from: 20,
      img: imgLoeten,
      alt: 'Löten an der Elektronik einer Telecaster',
    },
    {
      title: 'Modding',
      text: 'Coil-Split, Treble-Bleed, 4-Way-Schaltung und mehr.',
      from: 20,
      img: imgShielding,
      alt: 'Telecaster mit Kupferabschirmung im E-Fach',
    },
  ];
}

@Component({
  selector: 'et-saitenatelier-service-teaser-board',
  template: `<et-saitenatelier-service-teaser />`,
  imports: [ServiceTeaser],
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
