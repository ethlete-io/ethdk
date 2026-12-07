import { Component, ViewEncapsulation } from '@angular/core';
import { ButtonComponent, InputComponent } from '@ethlete/components';

@Component({
  selector: 'et-variant-kopfleiste-b',
  template: `
    <header>
      <span class="wordmark">tomflix</span>
      <et-input type="search" placeholder="Titel suchen" aria-label="Titel suchen" />
      <nav aria-label="Hauptnavigation">
        <a et-button href="/" size="xs" variant="transparent" color="surface">Start</a>
        <a class="active-film" et-button href="/filme" size="xs" variant="transparent" aria-current="page">Filme</a>
        <a et-button href="/serien" size="xs" variant="transparent" color="surface">Serien</a>
        <a et-button href="/meine-liste" size="xs" variant="transparent" color="surface">Meine Liste</a>
      </nav>
    </header>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ButtonComponent, InputComponent],
  styles: `
    et-variant-kopfleiste-b header {
      display: grid;
      grid-template-columns: 94px 1fr 94px;
      align-items: center;
      row-gap: 8px;
      padding: 10px 8px 0;
      box-sizing: border-box;
      width: 314px;
      border-radius: 8px;
      background: var(--et-surface-background);
      color: var(--et-surface-text);
      font:
        12px/1.3 system-ui,
        sans-serif;
    }

    et-variant-kopfleiste-b .wordmark {
      color: var(--et-tone-text);
      font-size: 19px;
      font-weight: 800;
      letter-spacing: -0.05em;
      grid-column: 2;
      justify-self: center;
    }

    et-variant-kopfleiste-b nav {
      grid-column: 1 / -1;
      grid-row: 2;
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      border-top: 1px solid var(--et-surface-border);
    }

    et-variant-kopfleiste-b nav a {
      --et-button-padding: 3px 4px;
      --et-button-font-size: 11px;
      white-space: nowrap;
    }

    et-variant-kopfleiste-b nav .active-film {
      border-radius: 0;
      box-shadow: inset 0 -2px var(--et-tone-text);
      color: var(--et-tone-text);
    }

    et-variant-kopfleiste-b et-input {
      padding: 5px 6px;
      border: 1px solid var(--et-surface-border);
      border-radius: 5px;
      background: var(--et-surface-next-background);
      grid-column: 3;
      grid-row: 1;
    }

    et-variant-kopfleiste-b et-input:focus-within {
      border-color: var(--et-tone-text);
    }

    et-variant-kopfleiste-b .et-input-native::placeholder {
      color: var(--et-surface-text-muted);
    }
  `,
})
export default class KopfleisteBComponent {}
