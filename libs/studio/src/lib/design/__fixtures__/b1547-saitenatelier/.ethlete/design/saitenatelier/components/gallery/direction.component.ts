import { Component } from '@angular/core';
import { ARROW_RIGHT_ICON, IconDirective, provideIcons } from '@ethlete/components';
import imgFeilen from '@assets/feilen.webp';
import imgLoeten from '@assets/loeten.webp';
import imgShielding from '@assets/shielding.webp';
import imgTaylor from '@assets/taylor-t5.webp';
import imgStrat from '@assets/lackieren-strat.webp';
import imgKorpus from '@assets/schleifen-korpus.webp';
import imgKoop from '@assets/kooperation.webp';
import imgBass from '@assets/gl-bass.webp';

@Component({
  selector: 'et-saitenatelier-gallery',
  template: `
    <section class="wrap">
      <div class="section-head">
        <div class="titles">
          <span class="eyebrow">Aus der Werkstatt</span>
          <h2>Schleifen, löten, lackieren</h2>
        </div>
        <a class="more" href="https://instagram.com/saitenatelier"
          >Mehr auf Instagram <i etIcon="et-arrow-right"></i
        ></a>
      </div>
      <div class="photos">
        @for (p of photos; track p.src) {
          <img [src]="p.src" [alt]="p.alt" />
        }
      </div>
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
    .section-head {
      flex-direction: row;
      justify-content: space-between;
      align-items: flex-end;
    }
    .titles {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 3);
    }
    .more {
      align-self: auto;
    }
    .photos {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      grid-auto-rows: 220px;
      gap: calc(var(--et-spacing) * 4);
    }
    .photos img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: var(--et-radius-lg);
    }
    .photos img:nth-child(1) {
      grid-column: span 2;
      grid-row: span 2;
    }
    .photos img:nth-child(4) {
      grid-row: span 2;
    }
    @container (max-width: 760px) {
      .section-head {
        flex-direction: column;
        align-items: flex-start;
        gap: calc(var(--et-spacing) * 4);
      }
      .photos {
        grid-template-columns: 1fr 1fr;
        grid-auto-rows: 140px;
        gap: calc(var(--et-spacing) * 2);
      }
      .photos img:nth-child(1) {
        grid-column: span 2;
        grid-row: auto;
      }
      .photos img:nth-child(4) {
        grid-row: auto;
      }
      .photos img:nth-child(n + 8) {
        display: none;
      }
    }
  `,
})
export class Gallery {
  protected readonly photos = [
    { src: imgStrat, alt: 'Grundierter Strat-Korpus' },
    { src: imgKorpus, alt: 'Korpus beim Schleifen mit dem Exzenterschleifer' },
    { src: imgBass, alt: 'Grüner G&L-Bass vor einem bunt bemalten Wagen' },
    { src: imgKoop, alt: 'Zu Besuch in der Werkstatt: Kooperation mit Derek Marshall' },
    { src: imgLoeten, alt: 'Löten an der Elektronik einer Telecaster' },
    { src: imgFeilen, alt: 'Sattelfeilen an der Kopfplatte einer Gitarre' },
    { src: imgShielding, alt: 'Telecaster mit Kupferabschirmung im E-Fach' },
    { src: imgTaylor, alt: 'Taylor T5 im Herbstlaub' },
  ];
}

@Component({
  selector: 'et-saitenatelier-gallery-board',
  template: `<et-saitenatelier-gallery />`,
  imports: [Gallery],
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
