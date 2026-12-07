import { Component, ViewEncapsulation } from '@angular/core';

const SWATCHES = [
  { token: '--tf-surface-1', role: 'Surface 1', hex: '#0B1020' },
  { token: '--tf-surface-2', role: 'Surface 2', hex: '#151E32' },
  { token: '--tf-surface-3', role: 'Surface 3', hex: '#24324B' },
  { token: '--tf-text', role: 'Text Primary', hex: '#F5F7FF' },
  { token: '--tf-text-muted', role: 'Text Muted', hex: '#AAB9D2' },
  { token: '--tf-accent', role: 'Accent', hex: '#FF6579' },
  { token: '--tf-accent-hover', role: 'Accent Hover', hex: '#FF8796' },
  { token: '--tf-success', role: 'Success', hex: '#71DAB0' },
  { token: '--tf-warning', role: 'Warning', hex: '#FFD078' },
  { token: '--tf-error', role: 'Error', hex: '#FF9AA1' },
] as const;

@Component({
  selector: 'et-variant-farben-a',
  template: `
    <h4>Blaue Nacht</h4>
    <ul class="palette" aria-label="Farbpalette">
      @for (swatch of SWATCHES; track swatch.token) {
        <li>
          <span [style.background-color]="'var(' + swatch.token + ')'" class="swatch" aria-hidden="true"></span>
          <span>{{ swatch.role }}</span>
          <code>{{ swatch.hex }}</code>
        </li>
      }
    </ul>

    <article class="movie">
      <div class="poster" aria-hidden="true"></div>
      <div class="movie-details">
        <h5>Jenseits der Nacht</h5>
        <p>2024 · <span aria-label="Bewertung 8,2 von 10">★ 8,2</span></p>
        <button type="button">Film ansehen</button>
      </div>
    </article>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { '[style]': 'paletteStyles' },
  styles: `
    et-variant-farben-a {
      display: block;
      box-sizing: border-box;
      width: 280px;
      padding: 16px;
      border-radius: 12px;
      background: var(--tf-surface-1);
      color: var(--tf-text);
      font:
        13px/1.35 system-ui,
        sans-serif;
    }

    et-variant-farben-a h4 {
      margin: 0 0 12px;
      font-size: 19px;
      font-weight: 700;
    }

    et-variant-farben-a .palette {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      margin: 0 0 16px;
      padding: 0;
      list-style: none;
    }

    et-variant-farben-a .palette li {
      display: grid;
      gap: 2px;
      font-size: 11px;
    }

    et-variant-farben-a .swatch {
      height: 23px;
      margin-bottom: 2px;
      border: 1px solid var(--tf-surface-3);
      border-radius: 4px;
    }

    et-variant-farben-a code,
    et-variant-farben-a .movie p {
      color: var(--tf-text-muted);
    }

    et-variant-farben-a .movie {
      overflow: hidden;
      border-radius: 8px;
      background: var(--tf-surface-2);
    }

    et-variant-farben-a .poster {
      height: 88px;
      background: radial-gradient(ellipse at 68% 112%, var(--tf-surface-3), var(--tf-surface-1) 68%);
    }

    et-variant-farben-a .movie-details {
      padding: 12px;
    }

    et-variant-farben-a .movie h5 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
    }

    et-variant-farben-a .movie p {
      margin: 4px 0 12px;
    }

    et-variant-farben-a .movie button {
      padding: 7px 12px;
      border: 0;
      border-radius: 5px;
      background: var(--tf-accent);
      color: var(--tf-surface-1);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }

    et-variant-farben-a .movie button:hover {
      background: var(--tf-accent-hover);
    }

    et-variant-farben-a .movie button:focus-visible {
      outline: 2px solid var(--tf-text);
      outline-offset: 2px;
    }
  `,
})
export default class FarbenVariantComponent {
  protected readonly SWATCHES = SWATCHES;
  protected readonly paletteStyles = Object.fromEntries(SWATCHES.map(({ token, hex }) => [token, hex]));
}
