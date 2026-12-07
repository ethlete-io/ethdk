import { Component } from '@angular/core';
import { ButtonComponent, InputComponent } from '@ethlete/components';

@Component({
  selector: 'et-variant-tomflix-suchleiste-a',
  template: `
    <form (submit)="$event.preventDefault()" class="tf-sl-a" role="search">
      <et-input class="tf-sl-a__input" placeholder="Filme und Serien suchen" ariaLabel="Suche" />
      <button class="tf-sl-a__button" et-button type="submit">Suchen</button>
    </form>
  `,
  imports: [ButtonComponent, InputComponent],
  styles: `
    .tf-sl-a {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      max-width: 36rem;
      padding: 0.375rem;
      border-radius: 999px;
      background: #1f1f1f;
      border: 1px solid #333;
    }

    .tf-sl-a__input {
      flex: 1;
      min-width: 0;
      border: 0;
      background: transparent;
    }

    .tf-sl-a__button {
      border-radius: 999px;
      padding-inline: 1.25rem;
      background: #e50914;
      color: #fff;
    }
  `,
})
export default class DirectionComponent {}
