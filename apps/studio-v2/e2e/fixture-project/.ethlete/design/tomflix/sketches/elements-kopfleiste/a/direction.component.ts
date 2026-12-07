import { Component, ViewEncapsulation } from '@angular/core';
import { ButtonComponent, InputComponent } from '@ethlete/components';

@Component({
  selector: 'et-variant-kopfleiste-a',
  template: `
    <header>
      <span class="wordmark">tomflix</span>
      <nav aria-label="Hauptnavigation">
        <a et-button href="/" size="xs" variant="transparent" color="surface">Start</a>
        <a et-button href="/filme" size="xs" variant="tonal" aria-current="page">Filme</a>
        <a et-button href="/serien" size="xs" variant="transparent" color="surface">Serien</a>
        <a et-button href="/meine-liste" size="xs" variant="transparent" color="surface">Meine Liste</a>
      </nav>
      <et-input type="search" placeholder="Titel suchen" aria-label="Titel suchen" />
    </header>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ButtonComponent, InputComponent],
  styles: `
    et-variant-kopfleiste-a header {
      display: grid;
      grid-template-columns: auto 1fr minmax(0, 94px);
      align-items: center;
      gap: 6px;
      padding: 8px;
      box-sizing: border-box;
      width: 360px;
      border-radius: 8px;
      background: var(--et-surface-background);
      color: var(--et-surface-text);
      font:
        12px/1.3 system-ui,
        sans-serif;
    }

    et-variant-kopfleiste-a .wordmark {
      color: var(--et-tone-text);
      font-size: 18px;
      font-weight: 800;
      letter-spacing: -0.05em;
    }

    et-variant-kopfleiste-a nav {
      display: flex;
      justify-content: center;
    }

    et-variant-kopfleiste-a nav a {
      --et-button-padding: 3px 3px;
      --et-button-font-size: 11px;
      white-space: nowrap;
    }

    et-variant-kopfleiste-a et-input {
      padding: 5px 6px;
      border: 1px solid var(--et-surface-border);
      border-radius: 5px;
      background: var(--et-surface-next-background);
    }

    et-variant-kopfleiste-a et-input:focus-within {
      border-color: var(--et-tone-text);
    }

    et-variant-kopfleiste-a .et-input-native::placeholder {
      color: var(--et-surface-text-muted);
    }
  `,
})
export default class KopfleisteAComponent {}
