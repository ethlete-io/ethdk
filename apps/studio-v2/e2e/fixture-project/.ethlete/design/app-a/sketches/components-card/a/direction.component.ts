import { Component, ViewEncapsulation } from '@angular/core';

@Component({
  selector: 'et-variant-farben',
  template: `
    @for (swatch of SWATCHES; track swatch.name) {
      <div [style.background]="swatch.value" class="swatch">{{ swatch.name }}</div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  styles: `
    et-variant-farben {
      display: flex;
      gap: 8px;
    }
    et-variant-farben .swatch {
      width: 96px;
      height: 64px;
      padding: 4px;
      color: #fff;
      font: 12px sans-serif;
    }
  `,
})
export default class FarbenVariantComponent {
  protected readonly SWATCHES = [
    { name: 'night', value: '#0b0d12' },
    { name: 'screen', value: '#1b1f2a' },
    { name: 'accent', value: '#e50914' },
    { name: 'gold', value: '#f5c518' },
  ];
}
