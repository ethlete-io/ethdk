import { Component, ViewEncapsulation } from '@angular/core';
import { ButtonComponent } from '@ethlete/components';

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

const HEX = Object.fromEntries(SWATCHES.map(({ role, hex }) => [role, hex]));

const rgb = (role: (typeof SWATCHES)[number]['role']) =>
  [1, 3, 5].map((start) => parseInt((HEX[role] ?? '').slice(start, start + 2), 16)).join(' ');

const tone = (fill: string, hover: string) => ({
  color: { default: fill, hover, active: hover, disabled: rgb('Surface 3') },
  onColor: { default: rgb('Surface 1') },
});

const surface = (name: string, elevation: number, background: string) => ({
  name,
  type: 'dark',
  elevation,
  isDefault: elevation === 0,
  background,
  color: rgb('Text Primary'),
  colorMuted: rgb('Text Muted'),
  colorSubtle: rgb('Text Muted'),
  border: rgb('Surface 3'),
});

export const themes = {
  colorThemes: [
    { name: 'accent', isDefault: true, primary: tone(rgb('Accent'), rgb('Accent Hover')) },
    { name: 'success', type: 'success', primary: tone(rgb('Success'), rgb('Success')) },
    { name: 'warning', type: 'warning', primary: tone(rgb('Warning'), rgb('Warning')) },
    { name: 'error', type: 'error', primary: tone(rgb('Error'), rgb('Error')) },
  ],
  surfaceThemes: [
    surface('surface-1', 0, rgb('Surface 1')),
    surface('surface-2', 1, rgb('Surface 2')),
    surface('surface-3', 2, rgb('Surface 3')),
  ],
};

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
        <button et-button type="button">Film ansehen</button>
      </div>
    </article>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ButtonComponent],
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
      background: var(--tf-surface-3);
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
  `,
})
export default class FarbenVariantComponent {
  protected readonly SWATCHES = SWATCHES;
  protected readonly paletteStyles = Object.fromEntries(SWATCHES.map(({ token, hex }) => [token, hex]));
}
