import { Component } from '@angular/core';
import { ButtonComponent, InputComponent } from '@ethlete/components';

@Component({
  selector: 'et-variant-tomflix-components-rating-badge-a',
  template: `
    <div class="row">
      <span class="label">Auf der Filmkarte</span>
      @for (r of ['8,2', '7,4', '5,1']; track r) {
        <span [attr.aria-label]="'Bewertung ' + r + ' von 10'" class="badge">
          <span class="star" aria-hidden="true">★</span>
          <span class="value" aria-hidden="true">{{ r }}</span>
        </span>
      }
    </div>
    <div class="row">
      <span class="label">Auf der Filmseite</span>
      <span class="badge badge--lg" aria-label="Bewertung 8,2 von 10, 12.480 Stimmen">
        <span class="star" aria-hidden="true">★</span>
        <span class="value" aria-hidden="true">8,2</span>
        <span class="max" aria-hidden="true">/ 10</span>
        <span class="count" aria-hidden="true">12.480 Stimmen</span>
      </span>
    </div>
  `,
  imports: [ButtonComponent, InputComponent],
  styles: `
    :host {
      display: grid;
      gap: 2.4rem;
      padding: 3.2rem;
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-solid);
      font-family: var(--et-font-family);
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 1.6rem;
    }

    .label {
      width: 100%;
      font-size: 1.2rem;
      color: var(--et-surface-color-muted-solid);
    }

    .badge {
      display: inline-flex;
      align-items: baseline;
      gap: 0.4rem;
      padding: 0.4rem 1rem;
      border: 1px solid color-mix(in srgb, var(--et-theme-color-primary-solid) 45%, transparent);
      border-radius: 99rem;
      background: color-mix(in srgb, var(--et-theme-color-primary-solid) 18%, var(--et-surface-background-solid));
      font-size: 1.3rem;
      line-height: 1.6rem;
    }

    .star {
      color: var(--et-theme-color-primary-solid);
    }

    .value {
      color: var(--et-theme-color-primary-solid);
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .badge--lg {
      gap: 0.6rem;
      padding: 0.8rem 1.6rem;
      font-size: 1.8rem;
      line-height: 2.4rem;
    }

    .max,
    .count {
      color: var(--et-surface-color-muted-solid);
      font-size: 1.3rem;
    }

    .count {
      margin-left: 0.6rem;
      padding-left: 1rem;
      border-left: 1px solid color-mix(in srgb, var(--et-theme-color-primary-solid) 45%, transparent);
    }
  `,
})
export default class DirectionComponent {}
