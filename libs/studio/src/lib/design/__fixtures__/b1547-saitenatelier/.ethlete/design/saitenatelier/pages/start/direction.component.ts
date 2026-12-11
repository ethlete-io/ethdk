import { Component } from '@angular/core';
import { ProvideSurfaceDirective } from '@ethlete/core';
import { SiteHeader } from '@design/components/site-header';
import { PriceBundleCard } from '@design/components/price-list';
import { Hero } from '@design/components/hero';
import { Steps } from '@design/components/steps';
import { ServiceTeaser } from '@design/components/service-teaser';
import { Gallery } from '@design/components/gallery';
import { Faq } from '@design/components/faq';
import { VisitInfo } from '@design/components/visit-info';
import { SiteFooter } from '@design/components/site-footer';

const BUNDLES = [
  {
    name: 'Rockstar',
    for: 'E-Gitarre & E-Bass',
    price: 80,
    includes: [
      'Saitenwechsel & Sattelkerbung',
      'Saitenlage, Halskrümmung & Intonation einstellen',
      'Grundlegende Reinigung',
      'Bünde polieren & Griffbrett ölen*',
    ],
    footnote: '* wenn Saiten gewechselt werden',
  },
  {
    name: 'Lagerfeuer',
    for: 'Akustikgitarre & -bass',
    price: 80,
    includes: [
      'Saitenwechsel & Sattelkerbung',
      'Stegeinlage anpassen',
      'Halskrümmung einstellen, grundlegende Reinigung',
      'Bünde polieren & Griffbrett ölen*',
    ],
    footnote: '* wenn Saiten gewechselt werden',
  },
];

@Component({
  selector: 'et-saitenatelier-start-board',
  template: `
    <et-site-header active="start" />

    <main>
      <et-saitenatelier-hero />
      <et-saitenatelier-steps />
      <et-saitenatelier-service-teaser />

      <section class="bundles wrap">
        <div class="section-head">
          <span class="eyebrow">Pakete</span>
          <h2>Einmal alles, bitte.</h2>
          <p class="sub">Zwei Pakete für den regelmäßigen Check – je 80 € zzgl. Saiten.</p>
        </div>
        <div class="bundle-grid">
          @for (b of bundles; track b.name) {
            <et-price-bundle [bundle]="b" etProvideSurface="card" />
          }
        </div>
      </section>

      <et-saitenatelier-gallery />
      <et-saitenatelier-faq />
      <et-saitenatelier-visit-info />
    </main>

    <et-saitenatelier-site-footer />
  `,
  imports: [
    SiteHeader,
    PriceBundleCard,
    ProvideSurfaceDirective,
    Hero,
    Steps,
    ServiceTeaser,
    Gallery,
    Faq,
    VisitInfo,
    SiteFooter,
  ],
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
      gap: calc(var(--et-spacing) * 28);
      padding: calc(var(--et-spacing) * 16) 0 calc(var(--et-spacing) * 24);
    }
    .wrap {
      width: 100%;
      max-width: 1200px;
      margin-inline: auto;
      padding-inline: calc(var(--et-spacing) * 10);
      box-sizing: border-box;
    }
    h2 {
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
    .sub {
      color: var(--et-surface-color-muted-solid);
    }
    .section-head {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 3);
      margin-bottom: calc(var(--et-spacing) * 10);
    }
    .bundle-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: calc(var(--et-spacing) * 6);
    }
    @container (max-width: 760px) {
      main {
        gap: calc(var(--et-spacing) * 16);
        padding-top: calc(var(--et-spacing) * 8);
      }
      .wrap {
        padding-inline: calc(var(--et-spacing) * 5);
      }
      h2 {
        font-size: 30px;
      }
      .bundle-grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export default class DirectionComponent {
  protected readonly bundles = BUNDLES;
}
