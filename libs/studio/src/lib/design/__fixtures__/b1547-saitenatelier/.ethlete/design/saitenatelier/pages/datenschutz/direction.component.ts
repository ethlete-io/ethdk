import { Component } from '@angular/core';
import { ProvideSurfaceDirective } from '@ethlete/core';
import { SiteFooter } from '@design/components/site-footer';
import { SiteHeader } from '@design/components/site-header';

@Component({
  selector: 'et-saitenatelier-datenschutz-board',
  template: `
    <et-site-header [active]="null" />

    <main class="wrap">
      <header class="intro">
        <span class="eyebrow">Rechtliches</span>
        <h1>Datenschutz&shy;erklärung</h1>
        <p class="lead">
          Kurz gesagt: Diese Website setzt keine Tracking-Tools ein. Daten fließen nur, wenn du Kontakt aufnimmst oder
          die Karte lädst.
        </p>
      </header>

      <div class="layout">
        <nav class="toc" etProvideSurface="card" aria-label="Inhalt">
          <span class="toc-title">Inhalt</span>
          <ol>
            <li>
              <a href="#ueberblick"><span class="num">1</span>Datenschutz auf einen Blick</a>
            </li>
            <li>
              <a href="#hosting"><span class="num">2</span>Hosting</a>
            </li>
            <li>
              <a href="#pflichtinfos"><span class="num">3</span>Allgemeine Hinweise und Pflichtinformationen</a>
            </li>
            <li>
              <a href="#anfragen"><span class="num">4</span>Anfragen per Telefon, E-Mail oder WhatsApp</a>
            </li>
            <li>
              <a href="#instagram"><span class="num">5</span>Soziale Medien: Instagram</a>
            </li>
            <li>
              <a href="#maps"><span class="num">6</span>Google Maps</a>
            </li>
          </ol>
        </nav>

        <div class="body">
          <section id="ueberblick" class="sec">
            <h2><span class="num">1</span>Datenschutz auf einen Blick</h2>
            <h3>Allgemeine Hinweise</h3>
            <p>
              Hier steht in Kürze, was mit deinen personenbezogenen Daten passiert, wenn du diese Website besuchst.
              Ausführlich folgt es in den Abschnitten darunter.
            </p>
            <h3>Wer ist verantwortlich?</h3>
            <p>
              Verantwortlich für die Datenverarbeitung auf dieser Website ist der Betreiber. Seine Kontaktdaten stehen
              im Abschnitt „Verantwortliche Stelle“.
            </p>
            <h3>Welche Rechte hast du?</h3>
            <p>
              Du kannst jederzeit Auskunft über deine gespeicherten Daten verlangen, sie berichtigen oder löschen lassen
              und dich bei einer Aufsichtsbehörde beschweren.
            </p>
          </section>

          <section id="hosting" class="sec">
            <h2><span class="num">2</span>Hosting</h2>
            <p>
              Diese Website wird bei STRATO GmbH, Otto-Ostrowski-Straße 7, 10249 Berlin, gehostet. Beim Aufruf erfasst
              der Server technisch nötige Daten wie IP-Adresse und Zeitpunkt (Art. 6 Abs. 1 lit. f DSGVO).
            </p>
          </section>

          <section id="pflichtinfos" class="sec">
            <h2><span class="num">3</span>Allgemeine Hinweise und Pflichtinformationen</h2>
            <h3>Verantwortliche Stelle</h3>
            <p>
              Steven Osbar, Saitenatelier Instrumentenwerkstatt, Korügen 9, 24226 Heikendorf, service@saitenatelier.de
            </p>
            <h3>Speicherdauer</h3>
            <p>
              Daten bleiben nur so lange gespeichert, wie es für den Zweck nötig ist oder gesetzliche
              Aufbewahrungsfristen es verlangen.
            </p>
            <h3>Deine Rechte</h3>
            <p>
              Widerruf einer Einwilligung, Widerspruch (Art. 21 DSGVO), Beschwerde bei der Aufsichtsbehörde,
              Datenübertragbarkeit, Auskunft, Berichtigung, Löschung und Einschränkung der Verarbeitung.
            </p>
            <h3>SSL- bzw. TLS-Verschlüsselung</h3>
            <p>
              Die Seite nutzt aus Sicherheitsgründen eine verschlüsselte Verbindung, erkennbar an „https://“ in der
              Adresszeile.
            </p>
          </section>

          <section id="anfragen" class="sec">
            <h2><span class="num">4</span>Anfragen per Telefon, E-Mail oder WhatsApp</h2>
            <p>
              Wenn du anrufst, schreibst oder eine WhatsApp-Nachricht schickst, werden deine Angaben zur Bearbeitung der
              Anfrage gespeichert (Art. 6 Abs. 1 lit. b DSGVO) und nicht ohne deine Einwilligung weitergegeben.
            </p>
            <h3>WhatsApp</h3>
            <p>
              Für WhatsApp gilt zusätzlich die Datenschutzerklärung von WhatsApp Ireland Limited. Nachrichten laufen
              über deren Server.
            </p>
          </section>

          <section id="instagram" class="sec">
            <h2><span class="num">5</span>Soziale Medien: Instagram</h2>
            <p>
              Die Website verlinkt auf Instagram (Meta Platforms Ireland Limited). Daten fließen erst, wenn du dem Link
              folgst; dann gelten die Bestimmungen von Instagram.
            </p>
          </section>

          <section id="maps" class="sec">
            <h2><span class="num">6</span>Google Maps</h2>
            <p>
              Die Karte auf der Kontaktseite stammt von Google Maps (Google Ireland Limited). Sie lädt erst, wenn du
              „Karte laden“ klickst (Art. 6 Abs. 1 lit. a DSGVO, § 25 Abs. 1 TDDDG). Dabei kann deine IP-Adresse an
              Google in die USA übertragen werden.
            </p>
          </section>

          <p class="muted stand">Stand: Dezember 2026</p>
        </div>
      </div>
    </main>

    <et-saitenatelier-site-footer />
  `,
  imports: [SiteHeader, SiteFooter, ProvideSurfaceDirective],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-solid);
      font-family: var(--et-font-family);
      font-size: 16px;
      line-height: 1.65;
    }
    main {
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
    h3 {
      margin: 0;
      font-family: var(--et-font-family-heading);
      font-weight: 600;
      letter-spacing: -0.01em;
      line-height: 1.15;
    }
    h1 {
      font-size: 56px;
    }
    h2 {
      font-size: 26px;
    }
    h3 {
      font-size: 19px;
    }
    p,
    ul,
    address {
      margin: 0;
    }
    address {
      font-style: normal;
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
      gap: calc(var(--et-spacing) * 4);
      margin-bottom: calc(var(--et-spacing) * 14);
    }
    .lead {
      max-width: 60ch;
      color: var(--et-surface-color-muted-solid);
      font-size: 18px;
    }
    .muted {
      color: var(--et-surface-color-muted-solid);
    }
    .link {
      color: var(--et-theme-color-ink-solid);
      font-weight: 500;
      text-decoration: underline;
      text-decoration-color: color-mix(in srgb, var(--et-theme-color-ink-solid) 35%, transparent);
      text-underline-offset: 3px;
    }
    .link:hover {
      text-decoration-color: currentColor;
    }
    .link:active {
      color: var(--et-surface-color-solid);
    }
    .link:focus-visible {
      border-radius: var(--et-radius-xs);
      outline: 2px solid var(--et-theme-color-primary-solid);
      outline-offset: 2px;
    }
    .layout {
      display: grid;
      grid-template-columns: 280px minmax(0, 720px);
      align-items: start;
      gap: calc(var(--et-spacing) * 16);
    }
    .toc {
      position: sticky;
      top: calc(var(--et-spacing) * 6);
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 3);
      padding: calc(var(--et-spacing) * 6);
      border: 1px solid var(--et-surface-border-solid);
      border-radius: var(--et-radius-lg);
      background: var(--et-surface-background-solid);
    }
    .toc-title {
      color: var(--et-surface-color-muted-solid);
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.12em;
      text-transform: uppercase;
    }
    .toc ol {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .toc a {
      display: flex;
      gap: calc(var(--et-spacing) * 3);
      padding: calc(var(--et-spacing) * 2) calc(var(--et-spacing) * 3);
      border-radius: var(--et-radius-sm);
      color: var(--et-surface-color-solid);
      font-size: 15px;
      line-height: 1.4;
      text-decoration: none;
    }
    .toc a:hover {
      background: color-mix(in srgb, var(--et-theme-color-primary-solid) 7%, transparent);
      color: var(--et-theme-color-ink-solid);
    }
    .toc a:active {
      background: color-mix(in srgb, var(--et-theme-color-primary-solid) 12%, transparent);
    }
    .toc a:focus-visible {
      outline: 2px solid var(--et-theme-color-primary-solid);
      outline-offset: 1px;
    }
    .num {
      flex: none;
      min-width: 1.4em;
      color: var(--et-theme-color-ink-solid);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .body {
      display: flex;
      flex-direction: column;
    }
    .sec {
      display: flex;
      flex-direction: column;
      gap: calc(var(--et-spacing) * 3);
      padding: calc(var(--et-spacing) * 10) 0;
      border-top: 1px solid var(--et-surface-border-solid);
      scroll-margin-top: calc(var(--et-spacing) * 6);
    }
    .sec:first-child {
      padding-top: 0;
      border-top: 0;
    }
    .sec h2 {
      display: flex;
      gap: calc(var(--et-spacing) * 3);
      margin-bottom: calc(var(--et-spacing) * 1);
    }
    .sec h3 {
      margin-top: calc(var(--et-spacing) * 3);
    }
    .sec p {
      max-width: 65ch;
    }
    .stand {
      padding-top: calc(var(--et-spacing) * 6);
      border-top: 1px solid var(--et-surface-border-solid);
      font-size: 14px;
    }
    @container (max-width: 760px) {
      main {
        padding-top: calc(var(--et-spacing) * 8);
      }
      .wrap {
        padding-inline: calc(var(--et-spacing) * 5);
      }
      h1 {
        font-size: 36px;
      }
      h2 {
        font-size: 22px;
      }
      .intro {
        margin-bottom: calc(var(--et-spacing) * 8);
      }
      .layout {
        grid-template-columns: 1fr;
        gap: calc(var(--et-spacing) * 10);
      }
      .toc {
        position: static;
        padding: calc(var(--et-spacing) * 5);
      }
    }
  `,
})
export default class DirectionComponent {}
