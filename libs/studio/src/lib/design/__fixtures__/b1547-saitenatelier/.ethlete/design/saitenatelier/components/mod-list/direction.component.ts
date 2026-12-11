import { Component, input } from '@angular/core';
import { ButtonComponent, IconDirective } from '@ethlete/components';
import { ProvideSurfaceDirective } from '@ethlete/core';
import { provideSiteIcons } from '@design/foundations/icons';

export type Mod = { name: string; text: string; labour: number; material: number };
export type ModGroup = { title: string; icon: string; mods: Mod[] };

const GROUPS: ModGroup[] = [
  {
    title: 'Singlecoil',
    icon: 'sa-singlecoil',
    mods: [
      {
        name: '4-Way-T-Style',
        text: 'Ein 4-Wege-Schalter statt des 3-Wege-Schalters: In der vierten Stellung klingen beide Singlecoils zusammen wie ein voller, luftiger Humbucker.',
        labour: 40,
        material: 35,
      },
      {
        name: 'Zuschaltbarer Pickup',
        text: 'Bei ST-Gitarren lässt sich ein Pickup dazuschalten, etwa Hals plus Steg. Geht auch mit gesplitteten Humbuckern.',
        labour: 40,
        material: 20,
      },
      {
        name: 'Passiver Bass-Boost',
        text: 'Per Knopfdruck kommen die Bässe des Hals-Pickups zum Steg-Pickup dazu. Ohne Batterie, ausgeschaltet klingt alles wie vorher.',
        labour: 40,
        material: 20,
      },
      {
        name: 'Treble-Bleed',
        text: 'Ein Kondensator, je nach Variante mit Widerstand, hält die Höhen, wenn du das Volume zurückdrehst.',
        labour: 20,
        material: 10,
      },
      {
        name: 'HSS-Impedanz-Mod',
        text: 'Doppelschalter und Widerstände senken den Gesamtwiderstand nur für die Singlecoils. Der Humbucker behält sein 500k-Poti.',
        labour: 80,
        material: 60,
      },
    ],
  },
  {
    title: 'Humbucker',
    icon: 'sa-humbucker',
    mods: [
      {
        name: 'Coil-Split',
        text: 'Per Knopfdruck wird der Humbucker zum Singlecoil. Braucht einen zusätzlichen Schalter (Push-Poti oder Mini-Switch).',
        labour: 40,
        material: 20,
      },
      {
        name: 'Smart-Split',
        text: 'Ein vollerer, rauscharmer Singlecoil-Sound: Nur Höhen und obere Mitten einer Spule werden abgesenkt, die Brummunterdrückung bleibt.',
        labour: 40,
        material: 25,
      },
      {
        name: 'Treble-Bleed',
        text: 'Wie bei Singlecoils: Kondensator, optional mit Widerstand, damit die Höhen beim Zurückdrehen bleiben.',
        labour: 20,
        material: 10,
      },
      {
        name: 'Middle-Bucker',
        text: 'Die Mittelstellung des 3-Wege-Schalters wird zum Hybrid-Humbucker aus den gesplitteten Spulen beider Humbucker. Passt nicht zu jeder Verdrahtung.',
        labour: 40,
        material: 20,
      },
    ],
  },
];

@Component({
  selector: 'et-saitenatelier-mod-list',
  template: `
    <section class="wrap">
      <div class="section-head">
        <span class="badge" aria-hidden="true"><i etIcon="sa-sliders"></i></span>
        <span class="eyebrow">Modding</span>
        <h2>Mehr Sounds aus deiner Gitarre</h2>
        <p class="sub">Preise: Arbeit ab … + Material ab … Weitere Umbauten gern auf Anfrage.</p>
      </div>
      <p class="caveat" etProvideSurface="card">
        <strong>Gut zu wissen:</strong> Ob ein Mod machbar ist, hängt stark von den verbauten bzw. mitgebrachten
        Bauteilen ab. Am besten kurz vorher anrufen oder schreiben.
      </p>
      @for (g of groups(); track g.title) {
        <div class="group">
          <h3><i [etIcon]="g.icon"></i>{{ g.title }}</h3>
          <div class="mods">
            @for (m of g.mods; track m.name) {
              <article class="mod">
                <h4>{{ m.name }}</h4>
                <p>{{ m.text }}</p>
                <div class="price">
                  <span><small>Arbeit</small>ab {{ m.labour }} €</span>
                  <span><small>Material</small>ab {{ m.material }} €</span>
                </div>
              </article>
            }
          </div>
        </div>
      }
      <div class="cta">
        <a class="pill" et-button variant="filled" size="lg" href="tel:+491771727220"
          ><i etIcon="sa-phone"></i> Mod anfragen</a
        >
        <a class="pill" et-button variant="outline" size="lg" href="https://wa.me/491771727220"
          ><i etIcon="sa-chat"></i> Per WhatsApp</a
        >
      </div>
    </section>
  `,
  imports: [ButtonComponent, IconDirective, ProvideSurfaceDirective],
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
    h3,
    h4 {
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
      display: flex;
      align-items: center;
      gap: calc(var(--et-spacing) * 3);
      font-size: 26px;
    }
    h3 i {
      width: 22px;
      height: 22px;
      color: var(--et-theme-color-ink-solid);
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
    .section-head {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 3);
      margin-bottom: calc(var(--et-spacing) * 10);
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
    .caveat {
      max-width: 760px;
      margin-bottom: calc(var(--et-spacing) * 12);
      padding: calc(var(--et-spacing) * 5) calc(var(--et-spacing) * 6);
      border-left: 4px solid var(--et-theme-color-primary-solid);
      border-radius: var(--et-radius-sm);
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-solid);
    }
    .group {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 6);
      margin-bottom: calc(var(--et-spacing) * 14);
    }
    .mods {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: calc(var(--et-spacing) * 5);
    }
    .mod {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 3);
      padding: calc(var(--et-spacing) * 6);
      border: 1px solid var(--et-surface-border-solid);
      border-radius: var(--et-radius-lg);
    }
    .mod p {
      color: var(--et-surface-color-muted-solid);
      font-size: 15px;
    }
    .price {
      display: flex;
      gap: calc(var(--et-spacing) * 6);
      margin-top: auto;
      padding-top: calc(var(--et-spacing) * 4);
      border-top: 1px solid var(--et-surface-border-solid);
      color: var(--et-theme-color-ink-solid);
      font-weight: 600;
    }
    .price span {
      display: flex;
      flex-direction: column;
      line-height: 1.3;
    }
    .price small {
      color: var(--et-surface-color-muted-solid);
      font-size: 12px;
      font-weight: 500;
    }
    .cta {
      display: flex;
      flex-wrap: wrap;
      gap: calc(var(--et-spacing) * 3);
    }
    .pill {
      --et-button-border-radius: var(--et-radius-full);
    }
    @container (max-width: 760px) {
      .wrap {
        padding-inline: calc(var(--et-spacing) * 5);
      }
      h2 {
        font-size: 30px;
      }
      h3 {
        font-size: 22px;
      }
      .mods {
        grid-template-columns: 1fr;
      }
      .cta .pill {
        flex: 1;
      }
    }
  `,
})
export class ModList {
  readonly groups = input<ModGroup[]>(GROUPS);
}

@Component({
  selector: 'et-saitenatelier-mod-list-board',
  template: `<et-saitenatelier-mod-list />`,
  imports: [ModList],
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
