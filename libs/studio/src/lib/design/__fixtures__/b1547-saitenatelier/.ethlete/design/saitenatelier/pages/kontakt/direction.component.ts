import { Component } from '@angular/core';
import { ContactChannels } from '@design/components/contact-channels';
import { MapConsent } from '@design/components/map-consent';
import { ReviewCta } from '@design/components/review-cta';
import { SiteFooter } from '@design/components/site-footer';
import { SiteHeader } from '@design/components/site-header';
import { VisitDetails } from '@design/components/visit-details';

@Component({
  selector: 'et-saitenatelier-kontakt-board',
  template: `
    <et-site-header active="kontakt" />

    <main>
      <header class="intro wrap">
        <span class="eyebrow">Kontakt</span>
        <h1>Ein Anruf genügt.</h1>
        <a class="big-phone" href="tel:+491771727220">0177 1727220</a>
        <p class="lead">
          Lieber schreiben? Per WhatsApp oder E-Mail geht es genauso. Erzähl kurz, um welches Instrument es geht und was
          es braucht – dann finden wir einen Termin.
        </p>
      </header>

      <et-saitenatelier-contact-channels />
      <et-saitenatelier-visit-details />
      <et-saitenatelier-map-consent />
      <et-saitenatelier-review-cta />
    </main>

    <et-saitenatelier-site-footer />
  `,
  imports: [SiteHeader, ContactChannels, VisitDetails, MapConsent, ReviewCta, SiteFooter],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-solid);
      font-family: var(--et-font-family);
      font-size: 16px;
      line-height: 1.6;
    }
    main {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 20);
      padding: calc(var(--et-spacing) * 16) 0 calc(var(--et-spacing) * 24);
    }
    .wrap {
      width: 100%;
      max-width: 1200px;
      margin-inline: auto;
      padding-inline: calc(var(--et-spacing) * 10);
      box-sizing: border-box;
    }
    h1 {
      margin: 0;
      font-family: var(--et-font-family-heading);
      font-size: 40px;
      font-weight: 600;
      letter-spacing: -0.01em;
      line-height: 1.1;
    }
    p {
      margin: 0;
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
      align-items: center;
      gap: calc(var(--et-spacing) * 6);
      text-align: center;
    }
    .lead {
      max-width: 60ch;
      color: var(--et-surface-color-muted-solid);
      font-size: 20px;
      line-height: 1.5;
    }
    .big-phone {
      color: var(--et-theme-color-ink-solid);
      font-family: var(--et-font-family-heading);
      font-size: 104px;
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1;
      text-decoration: none;
      white-space: nowrap;
    }
    .big-phone:hover {
      text-decoration: underline;
      text-decoration-thickness: 3px;
      text-underline-offset: 10px;
    }
    .big-phone:active {
      color: var(--et-surface-color-solid);
    }
    .big-phone:focus-visible {
      border-radius: var(--et-radius-sm);
      outline: 3px solid var(--et-theme-color-primary-solid);
      outline-offset: 6px;
    }
    @container (max-width: 760px) {
      main {
        gap: calc(var(--et-spacing) * 14);
        padding-top: calc(var(--et-spacing) * 8);
      }
      .wrap {
        padding-inline: calc(var(--et-spacing) * 5);
      }
      h1 {
        font-size: 30px;
      }
      .lead {
        font-size: 18px;
      }
      .big-phone {
        font-size: 48px;
      }
    }
  `,
})
export default class DirectionComponent {}
