import { Component, ViewEncapsulation } from '@angular/core';
import { ButtonComponent } from '@ethlete/components';

@Component({
  selector: 'et-variant-kopfleiste',
  template: `
    <header>
      <strong>tomflix</strong>
      <nav>
        <button et-button type="button">Filme</button>
        <button et-button type="button">Serien</button>
      </nav>
      <input type="search" placeholder="Suchen" aria-label="Suchen" />
    </header>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ButtonComponent],
  styles: `
    et-variant-kopfleiste header {
      display: flex;
      align-items: center;
      gap: 16px;
    }
  `,
})
export default class KopfleisteVariantComponent {}
