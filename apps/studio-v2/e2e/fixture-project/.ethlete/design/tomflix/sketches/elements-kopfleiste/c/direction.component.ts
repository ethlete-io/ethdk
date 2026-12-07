import { Component } from '@angular/core';
import { ButtonComponent, InputComponent } from '@ethlete/components';

@Component({
  selector: 'et-variant-kopfleiste-c',
  template: `
    <header>
      <span class="wordmark">tomflix</span>
      <nav aria-label="Hauptnavigation">
        <a et-button href="/" size="xs" variant="transparent" color="surface">Start</a>
        <a class="active-film" et-button href="/filme" size="xs" variant="transparent" aria-current="page">Filme</a>
        <a et-button href="/serien" size="xs" variant="transparent" color="surface">Serien</a>
        <a et-button href="/meine-liste" size="xs" variant="transparent" color="surface">Meine Liste</a>
      </nav>
      <et-input type="search" placeholder="Titel suchen" aria-label="Titel suchen" />
    </header>
  `,
  imports: [ButtonComponent, InputComponent],
  styles: `
    header {
      display: grid;
      grid-template-columns: auto 1fr;
      align-items: center;
      gap: 8px;
      padding: 8px;
      box-sizing: border-box;
      width: 314px;
      border-radius: 8px;
      background: var(--et-surface-background);
      color: var(--et-surface-text);
      font:
        12px/1.3 system-ui,
        sans-serif;
    }

    .wordmark {
      color: var(--et-tone-text);
      font-size: 19px;
      font-weight: 800;
      letter-spacing: -0.05em;
    }

    nav {
      display: flex;
      justify-content: flex-end;
    }

    nav a {
      --et-button-padding: 3px 4px;
      --et-button-font-size: 11px;
      white-space: nowrap;
    }

    nav .active-film {
      color: var(--et-tone-text);
      font-weight: 700;
    }

    et-input {
      padding: 5px 9px;
      border: 1px solid var(--et-surface-border);
      border-radius: 5px;
      background: var(--et-surface-next-background);
      grid-column: 1 / -1;
    }

    et-input:focus-within {
      border-color: var(--et-tone-text);
    }
  `,
})
export default class KopfleisteCComponent {}
