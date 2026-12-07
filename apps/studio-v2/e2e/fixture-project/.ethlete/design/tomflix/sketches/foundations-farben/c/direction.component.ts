import { Component, ViewEncapsulation } from '@angular/core';

const SWATCHES = [
  { token: '--tf-surface-1', role: 'Surface 1', hex: '#160F0C' },
  { token: '--tf-surface-2', role: 'Surface 2', hex: '#251B16' },
  { token: '--tf-surface-3', role: 'Surface 3', hex: '#392B22' },
  { token: '--tf-text', role: 'Text Primary', hex: '#FFF4E6' },
  { token: '--tf-text-muted', role: 'Text Muted', hex: '#D0B7A2' },
  { token: '--tf-accent', role: 'Accent', hex: '#E9B857' },
  { token: '--tf-accent-hover', role: 'Accent Hover', hex: '#F7D083' },
  { token: '--tf-success', role: 'Success', hex: '#A6CD86' },
  { token: '--tf-warning', role: 'Warning', hex: '#FF9D63' },
  { token: '--tf-error', role: 'Error', hex: '#FF9091' },
] as const;

@Component({
  selector: 'et-variant-farben-c',
  template: `
    <h4>Warmes Gold</h4>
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
    et-variant-farben-c {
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

    et-variant-farben-c h4 {
      margin: 0 0 12px;
      font-size: 19px;
      font-weight: 700;
    }

    et-variant-farben-c .palette {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      margin: 0 0 16px;
      padding: 0;
      list-style: none;
    }

    et-variant-farben-c .palette li {
      display: grid;
      gap: 2px;
      font-size: 11px;
    }

    et-variant-farben-c .swatch {
      height: 23px;
      margin-bottom: 2px;
      border: 1px solid var(--tf-surface-3);
      border-radius: 4px;
    }

    et-variant-farben-c code,
    et-variant-farben-c .movie p {
      color: var(--tf-text-muted);
    }

    et-variant-farben-c .movie {
      overflow: hidden;
      border-radius: 8px;
      background: var(--tf-surface-2);
    }

    et-variant-farben-c .poster {
      height: 88px;
      background: radial-gradient(ellipse at 68% 112%, var(--tf-surface-3), var(--tf-surface-1) 68%);
    }

    et-variant-farben-c .movie-details {
      padding: 12px;
    }

    et-variant-farben-c .movie h5 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
    }

    et-variant-farben-c .movie p {
      margin: 4px 0 12px;
    }

    et-variant-farben-c .movie button {
      padding: 7px 12px;
      border: 0;
      border-radius: 5px;
      background: var(--tf-accent);
      color: var(--tf-surface-1);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }

    et-variant-farben-c .movie button:hover {
      background: var(--tf-accent-hover);
    }

    et-variant-farben-c .movie button:focus-visible {
      outline: 2px solid var(--tf-text);
      outline-offset: 2px;
    }
  `,
})
export default class FarbenVariantComponent {
  protected readonly SWATCHES = SWATCHES;
  protected readonly paletteStyles = Object.fromEntries(SWATCHES.map(({ token, hex }) => [token, hex]));
}
