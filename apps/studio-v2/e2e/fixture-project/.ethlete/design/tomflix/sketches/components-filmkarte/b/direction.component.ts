import { Component, ViewEncapsulation } from '@angular/core';
import { BadgeComponent } from '@ethlete/components';

@Component({
  selector: 'et-variant-filmkarte-b',
  template: `
    <div class="poster" role="img" aria-label="Filmplakat"></div>
    <div class="details">
      <h3>Jenseits der Nacht</h3>
      <p>
        <time datetime="2024">2024</time>
        <et-badge size="sm"
          ><span aria-hidden="true">★</span> <span aria-label="Bewertung 8,2 von 10">8,2</span></et-badge
        >
      </p>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BadgeComponent],
  styles: `
    et-variant-filmkarte-b {
      box-sizing: border-box;
      width: 248px;
      max-width: 100%;
      overflow: hidden;
      border: 1px solid var(--et-surface-border);
      border-radius: 12px;
      background: var(--et-surface-background);
      color: var(--et-surface-text);
      font:
        14px/1.35 system-ui,
        sans-serif;
      display: grid;
      grid-template-columns: 35% minmax(0, 1fr);
      align-items: stretch;
    }

    et-variant-filmkarte-b .poster {
      min-height: 132px;
      position: relative;
      background: var(--et-surface-next-background);
    }

    et-variant-filmkarte-b .details {
      align-self: center;
      padding: 12px;
    }

    et-variant-filmkarte-b h3 {
      margin: 0;
      font-size: 17px;
      line-height: 1.15;
    }

    et-variant-filmkarte-b p {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 8px 0 0;
      color: var(--et-surface-text-muted);
    }
  `,
})
export default class FilmkarteBComponent {}
