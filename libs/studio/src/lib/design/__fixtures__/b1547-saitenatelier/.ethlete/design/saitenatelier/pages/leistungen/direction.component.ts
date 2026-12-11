import { Component } from '@angular/core';
import { IconDirective } from '@ethlete/components';
import { ProvideSurfaceDirective } from '@ethlete/core';
import { provideSiteIcons } from '@design/foundations/icons';
import { SiteHeader } from '@design/components/site-header';
import { PriceBundleCard, PriceList } from '@design/components/price-list';
import { Steps } from '@design/components/steps';
import { VisitInfo } from '@design/components/visit-info';
import { SiteFooter } from '@design/components/site-footer';
import { ModList } from '@design/components/mod-list';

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
  selector: 'et-saitenatelier-leistungen-board',
  template: `
    <et-site-header active="leistungen" />

    <main>
      <header class="intro wrap">
        <span class="eyebrow">Leistungen &amp; Preise</span>
        <h1>Was dein Instrument braucht – und was es kostet.</h1>
        <p class="lead">
          Die Preise dienen der Orientierung, Material kommt dazu. Den endgültigen Preis bestimmen Aufwand und Material
          – auf Wunsch gibt es vorab einen Kostenvoranschlag.
        </p>
        <nav class="jump" aria-label="Abschnitte">
          <a href="#reparatur"><i etIcon="sa-wrench"></i> Reparatur &amp; Setup</a>
          <a href="#pakete"><i etIcon="sa-package"></i> Pakete</a>
          <a href="#modding"><i etIcon="sa-sliders"></i> Modding</a>
        </nav>
      </header>

      <section id="reparatur" class="wrap">
        <div class="section-head">
          <span class="badge" aria-hidden="true"><i etIcon="sa-wrench"></i></span>
          <span class="eyebrow">Reparatur &amp; Setup</span>
          <h2>Saiten, Elektronik, Sattel, Bünde</h2>
        </div>
        <et-price-list />
      </section>

      <section id="pakete" class="wrap">
        <div class="section-head">
          <span class="badge" aria-hidden="true"><i etIcon="sa-package"></i></span>
          <span class="eyebrow">Pakete</span>
          <h2>Einmal alles, bitte.</h2>
          <p class="sub">Für den regelmäßigen Check – je 80 € zzgl. Saiten.</p>
        </div>
        <div class="bundle-grid">
          @for (b of bundles; track b.name) {
            <et-price-bundle [bundle]="b" etProvideSurface="card" />
          }
        </div>
      </section>

      <et-saitenatelier-mod-list id="modding" />

      <et-saitenatelier-steps />
      <et-saitenatelier-visit-info />
    </main>

    <et-saitenatelier-site-footer />
  `,
  imports: [
    ModList,
    SiteHeader,
    PriceList,
    PriceBundleCard,
    Steps,
    VisitInfo,
    SiteFooter,
    IconDirective,
    ProvideSurfaceDirective,
  ],
  providers: [provideSiteIcons()],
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
      gap: calc(var(--et-spacing) * 24);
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
    h3,
    h4 {
      margin: 0;
      font-family: var(--et-font-family-heading);
      font-weight: 600;
      letter-spacing: -0.01em;
      line-height: 1.1;
    }
    h1 {
      max-width: 18ch;
      font-size: 64px;
    }
    h2 {
      font-size: 40px;
    }
    h3 {
      font-size: 26px;
    }
    h4 {
      font-size: 20px;
    }
    p {
      margin: 0;
    }
    i[etIcon] {
      width: 18px;
      height: 18px;
    }
    .eyebrow {
      color: var(--et-theme-color-ink-solid);
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.18em;
      text-transform: uppercase;
    }
    .lead {
      max-width: 60ch;
      color: var(--et-surface-color-muted-solid);
      font-size: 20px;
      line-height: 1.5;
    }
    .sub {
      color: var(--et-surface-color-muted-solid);
    }
    .intro {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 6);
    }
    .jump {
      display: flex;
      flex-wrap: wrap;
      gap: calc(var(--et-spacing) * 2);
      margin-top: calc(var(--et-spacing) * 2);
    }
    .jump a {
      padding: calc(var(--et-spacing) * 2) calc(var(--et-spacing) * 5);
      border: 1px solid var(--et-surface-border-solid);
      border-radius: var(--et-radius-full);
      color: var(--et-surface-color-solid);
      font-weight: 500;
      text-decoration: none;
    }
    .jump a:hover {
      border-color: var(--et-theme-color-primary-solid);
      color: var(--et-theme-color-ink-solid);
    }
    .jump a:active {
      background: color-mix(in srgb, var(--et-theme-color-primary-solid) 8%, transparent);
    }
    .jump a:focus-visible {
      outline: 2px solid var(--et-theme-color-primary-solid);
      outline-offset: 2px;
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
      h1 {
        font-size: 38px;
      }
      h2 {
        font-size: 30px;
      }
      h3 {
        font-size: 22px;
      }
      .lead {
        font-size: 18px;
      }
      .bundle-grid {
        grid-template-columns: 1fr;
      }
    }

    .jump a {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--et-spacing) * 2);
    }
    .jump i {
      color: var(--et-theme-color-ink-solid);
    }
    .badge {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      margin-bottom: calc(var(--et-spacing) * 1);
      border-radius: var(--et-radius-md);
      background: color-mix(in srgb, var(--et-theme-color-primary-solid) 8%, transparent);
      color: var(--et-theme-color-ink-solid);
    }
    .badge i {
      width: 22px;
      height: 22px;
    }
  `,
})
export default class DirectionComponent {
  protected readonly bundles = BUNDLES;
}
