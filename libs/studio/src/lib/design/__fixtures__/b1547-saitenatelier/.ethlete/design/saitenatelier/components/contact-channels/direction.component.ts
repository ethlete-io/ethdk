import { Component, input } from '@angular/core';
import { IconDirective } from '@ethlete/components';
import { provideSiteIcons } from '@design/foundations/icons';

export type ContactChannel = { icon: string; label: string; value: string; hint: string; href: string };

const CHANNELS: ContactChannel[] = [
  {
    icon: 'sa-phone',
    label: 'Anrufen',
    value: '0177 1727220',
    hint: 'Am schnellsten – geht keiner ran, rufe ich zurück.',
    href: 'tel:+491771727220',
  },
  {
    icon: 'sa-chat',
    label: 'WhatsApp',
    value: 'Nachricht schreiben',
    hint: 'Gern mit Fotos vom Instrument.',
    href: 'https://wa.me/491771727220',
  },
  {
    icon: 'sa-mail',
    label: 'E-Mail',
    value: 'service@saitenatelier.de',
    hint: 'Für alles, was etwas länger ist.',
    href: 'mailto:service@saitenatelier.de',
  },
];

@Component({
  selector: 'et-saitenatelier-contact-channels',
  template: `
    <section class="wrap" aria-label="Kontaktwege">
      <div class="channels">
        @for (c of channels(); track c.label) {
          <a [href]="c.href" class="channel">
            <span class="channel-icon" aria-hidden="true"><i [etIcon]="c.icon"></i></span>
            <span class="channel-label">{{ c.label }}</span>
            <strong class="channel-value">{{ c.value }}</strong>
            <span class="channel-hint">{{ c.hint }}</span>
          </a>
        }
      </div>
    </section>
  `,
  imports: [IconDirective],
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
    .channels {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      max-width: 1000px;
      margin-inline: auto;
      border-block: 1px solid var(--et-surface-border-solid);
    }
    .channel {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: calc(var(--et-spacing) * 1);
      padding: calc(var(--et-spacing) * 8) calc(var(--et-spacing) * 5);
      color: var(--et-surface-color-solid);
      text-align: center;
      text-decoration: none;
      transition: background-color 150ms;
    }
    .channel + .channel {
      border-left: 1px solid var(--et-surface-border-solid);
    }
    .channel:hover {
      background: color-mix(in srgb, var(--et-theme-color-primary-solid) 5%, transparent);
    }
    .channel:hover .channel-value {
      color: var(--et-theme-color-ink-solid);
    }
    .channel:active {
      background: color-mix(in srgb, var(--et-theme-color-primary-solid) 10%, transparent);
    }
    .channel:focus-visible {
      outline: 2px solid var(--et-theme-color-primary-solid);
      outline-offset: -2px;
    }
    .channel-icon {
      display: grid;
      place-items: center;
      width: 48px;
      height: 48px;
      margin-bottom: calc(var(--et-spacing) * 4);
      border-radius: var(--et-radius-full);
      background: color-mix(in srgb, var(--et-theme-color-primary-solid) 10%, transparent);
      color: var(--et-theme-color-ink-solid);
    }
    .channel-icon i {
      width: 22px;
      height: 22px;
    }
    .channel-label {
      color: var(--et-surface-color-muted-solid);
      font-size: 14px;
      font-weight: 500;
    }
    .channel-value {
      font-size: 20px;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .channel-hint {
      margin-top: calc(var(--et-spacing) * 2);
      color: var(--et-surface-color-muted-solid);
      font-size: 15px;
    }
    @container (max-width: 760px) {
      .wrap {
        padding-inline: calc(var(--et-spacing) * 5);
      }
      .channels {
        grid-template-columns: 1fr;
      }
      .channel {
        display: grid;
        grid-template-columns: auto 1fr;
        align-items: start;
        column-gap: calc(var(--et-spacing) * 4);
        padding: calc(var(--et-spacing) * 5) 0;
        text-align: left;
      }
      .channel + .channel {
        border-top: 1px solid var(--et-surface-border-solid);
        border-left: 0;
      }
      .channel-icon {
        grid-row: span 3;
        align-self: center;
        margin: 0;
      }
      .channel-hint {
        margin-top: 0;
      }
    }
  `,
})
export class ContactChannels {
  readonly channels = input<ContactChannel[]>(CHANNELS);
}

@Component({
  selector: 'et-saitenatelier-contact-channels-board',
  template: `<et-saitenatelier-contact-channels />`,
  imports: [ContactChannels],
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
