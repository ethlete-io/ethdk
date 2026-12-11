import { Component } from '@angular/core';
import { ButtonComponent, IconDirective } from '@ethlete/components';
import { ProvideSurfaceDirective } from '@ethlete/core';
import { provideSiteIcons } from '@design/foundations/icons';


@Component({
  selector: 'et-saitenatelier-map-consent',
  template: `
    <section class="wrap">
      <div class="map" etProvideSurface="card">
        <span class="map-pin" aria-hidden="true"><i etIcon="et-location"></i></span>
        <h3>Karte anzeigen?</h3>
        <p>Die Karte kommt von Google Maps. Erst wenn du sie lädst, werden Daten an Google übertragen.</p>
        <button class="pill" et-button variant="outline" size="md" type="button">Karte laden</button>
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
    h3 {
      margin: 0;
      font-family: var(--et-font-family-heading);
      font-weight: 600;
      letter-spacing: -0.01em;
      line-height: 1.1;
    }
    p {
      margin: 0;
    }
    i[etIcon] {
      width: 18px;
      height: 18px;
    }
    h3 {
      font-size: 24px;
    }
    .map {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: calc(var(--et-spacing) * 3);
      padding: calc(var(--et-spacing) * 16) calc(var(--et-spacing) * 8);
      border: 1px dashed var(--et-surface-border-solid);
      border-radius: var(--et-radius-xl);
      background:
        repeating-linear-gradient(
          45deg,
          transparent 0 22px,
          color-mix(in srgb, var(--et-surface-border-solid) 45%, transparent) 22px 23px
        ),
        var(--et-surface-background-solid);
    }
    .map p {
      max-width: 48ch;
      color: var(--et-surface-color-muted-solid);
    }
    .map-pin {
      display: grid;
      place-items: center;
      width: 52px;
      height: 52px;
      border-radius: var(--et-radius-full);
      background: color-mix(in srgb, var(--et-theme-color-primary-solid) 10%, var(--et-surface-background-solid));
      color: var(--et-theme-color-ink-solid);
    }
    .map-pin i {
      width: 24px;
      height: 24px;
    }
    .pill {
      --et-button-border-radius: var(--et-radius-full);
      margin-top: calc(var(--et-spacing) * 2);
    }
    @container (max-width: 760px) {
      .wrap {
        padding-inline: calc(var(--et-spacing) * 5);
      }
      h3 {
        font-size: 21px;
      }
      .map {
        padding: calc(var(--et-spacing) * 10) calc(var(--et-spacing) * 5);
      }
    }
  `,
})
export class MapConsent {}

@Component({
  selector: 'et-saitenatelier-map-consent-board',
  template: `<et-saitenatelier-map-consent />`,
  imports: [MapConsent],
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
