import { Component, input } from '@angular/core';
import { ProvideSurfaceDirective } from '@ethlete/core';

export type PriceItem = { name: string; note?: string; price: number; from?: boolean };
export type PriceGroup = { title: string; intro?: string; items: PriceItem[] };
export type PriceBundle = { name: string; for: string; price: number; includes: string[]; footnote?: string };

const GROUPS: PriceGroup[] = [
  {
    title: 'Saiten',
    items: [
      { name: 'Saitenwechsel', price: 20 },
      { name: 'Saitenwechsel Floyd Rose', price: 25 },
    ],
  },
  {
    title: 'Elektronik',
    items: [
      { name: 'Poti, Schalter oder Buchse tauschen', price: 20, from: true },
      { name: 'Einbau Tonabnehmer', price: 40, from: true },
    ],
  },
  {
    title: 'Sattel & Stegeinlage',
    items: [
      { name: 'Sattel nachkerben', price: 40, from: true },
      { name: 'Stegeinlage anpassen', price: 40, from: true },
      { name: 'Sattel oder Stegeinlage neu', price: 60, from: true },
    ],
  },
  {
    title: 'Bundarbeiten',
    items: [
      { name: 'Bünde abrichten', note: 'inkl. Setup', price: 160, from: true },
      { name: 'Neubundierung', note: 'inkl. Setup', price: 240, from: true },
    ],
  },
];

const BUNDLES: PriceBundle[] = [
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
  selector: 'et-price-list',
  template: `
    @for (g of groups(); track g.title) {
      <section class="group">
        <h3>{{ g.title }}</h3>
        <ul>
          @for (i of g.items; track i.name) {
            <li>
              <span class="name">
                {{ i.name }}
                @if (i.note) {
                  <small>{{ i.note }}</small>
                }
              </span>
              <span class="leader"></span>
              <span class="price">{{ i.from ? 'ab ' : '' }}{{ i.price }} €</span>
            </li>
          }
        </ul>
      </section>
    }
    <p class="foot">{{ footnote() }}</p>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
      gap: calc(var(--et-spacing) * 10) calc(var(--et-spacing) * 16);
      color: var(--et-surface-color-solid);
      font-family: var(--et-font-family);
    }
    h3 {
      margin: 0 0 calc(var(--et-spacing) * 4);
      font-family: var(--et-font-family-heading);
      font-size: 24px;
      font-weight: 600;
    }
    ul {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 3);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      align-items: baseline;
      gap: calc(var(--et-spacing) * 2);
      font-size: 16px;
    }
    .name {
      display: flex;
      flex-direction: column;
    }
    small {
      color: var(--et-surface-color-muted-solid);
      font-size: 13px;
    }
    .leader {
      flex: 1;
      min-width: calc(var(--et-spacing) * 6);
      border-bottom: 1px dotted var(--et-surface-border-solid);
    }
    .price {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      color: var(--et-theme-color-ink-solid);
    }
    .foot {
      grid-column: 1 / -1;
      margin: 0;
      color: var(--et-surface-color-muted-solid);
      font-size: 14px;
    }
  `,
})
export class PriceList {
  readonly groups = input<PriceGroup[]>(GROUPS);
  readonly footnote = input(
    'Alle Preise zur Orientierung, zzgl. Material. Der endgültige Preis richtet sich nach Aufwand.',
  );
}

@Component({
  selector: 'et-price-bundle',
  template: `
    <span class="for">{{ bundle().for }}</span>
    <h3>„{{ bundle().name }}“</h3>
    <ul>
      @for (i of bundle().includes; track i) {
        <li>{{ i }}</li>
      }
    </ul>
    @if (bundle().footnote) {
      <small>{{ bundle().footnote }}</small>
    }
    <div class="price">
      <strong>{{ bundle().price }} €</strong> <span>zzgl. Saiten</span>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 3);
      padding: calc(var(--et-spacing) * 8);
      border: 1px solid var(--et-surface-border-solid);
      border-radius: var(--et-radius-lg);
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-solid);
      font-family: var(--et-font-family);
    }
    .for {
      color: var(--et-theme-color-ink-solid);
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.16em;
      text-transform: uppercase;
    }
    h3 {
      margin: 0;
      font-family: var(--et-font-family-heading);
      font-size: 30px;
      font-weight: 600;
    }
    ul {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 1.5);
      margin: 0;
      padding-left: calc(var(--et-spacing) * 5);
      color: var(--et-surface-color-muted-solid);
    }
    .price {
      display: flex;
      align-items: baseline;
      gap: calc(var(--et-spacing) * 2);
      margin-top: auto;
      padding-top: calc(var(--et-spacing) * 4);
      border-top: 1px solid var(--et-surface-border-solid);
    }
    strong {
      font-family: var(--et-font-family-heading);
      font-size: 32px;
      color: var(--et-theme-color-ink-solid);
    }
    .price span,
    small {
      color: var(--et-surface-color-muted-solid);
      font-size: 14px;
    }
  `,
})
export class PriceBundleCard {
  readonly bundle = input.required<PriceBundle>();
}

@Component({
  selector: 'et-saitenatelier-price-list-board',
  template: `
    <div class="bundles">
      @for (b of bundles; track b.name) {
        <et-price-bundle [bundle]="b" etProvideSurface="card" />
      }
    </div>
    <et-price-list />
  `,
  imports: [PriceList, PriceBundleCard, ProvideSurfaceDirective],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 14);
      width: 1120px;
      padding: calc(var(--et-spacing) * 14);
      background: var(--et-surface-background-solid);
    }
    .bundles {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: calc(var(--et-spacing) * 6);
    }
  `,
})
export default class DirectionComponent {
  protected readonly bundles = BUNDLES;
}
