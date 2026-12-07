import { Component, ViewEncapsulation } from '@angular/core';
import { BadgeComponent } from '@ethlete/components';

@Component({
  selector: 'et-variant-filmkarte-a',
  template: `
    <div class="poster" role="img" aria-label="Filmplakat mit Mond über einem nächtlichen Gebirge"></div>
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
    et-variant-filmkarte-a {
      display: block;
      box-sizing: border-box;
      width: 188px;
      max-width: 100%;
      overflow: hidden;
      border: 1px solid var(--et-surface-border);
      border-radius: 12px;
      background: var(--et-surface-background);
      color: var(--et-surface-text);
      font:
        14px/1.35 system-ui,
        sans-serif;
    }

    et-variant-filmkarte-a .poster {
      aspect-ratio: 2 / 3;
      position: relative;
      background:
        radial-gradient(circle at 65% 30%, var(--et-surface-text) 0 10%, transparent 10.6%),
        linear-gradient(160deg, var(--et-surface-next-background), var(--et-tone-fill));
    }

    et-variant-filmkarte-a .poster::after {
      position: absolute;
      inset: 0;
      background: var(--et-surface-background);
      clip-path: polygon(0 74%, 24% 50%, 44% 69%, 68% 47%, 100% 73%, 100% 100%, 0 100%);
      content: '';
    }

    et-variant-filmkarte-a .details {
      padding: 12px;
    }

    et-variant-filmkarte-a h3 {
      margin: 0;
      font-size: 17px;
      line-height: 1.15;
    }

    et-variant-filmkarte-a p {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 8px 0 0;
      color: var(--et-surface-text-muted);
    }
  `,
})
export default class FilmkarteAComponent {}
