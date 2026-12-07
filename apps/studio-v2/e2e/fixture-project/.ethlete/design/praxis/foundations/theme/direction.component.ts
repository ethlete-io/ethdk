import { Component } from '@angular/core';

const rgb = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)).join(' ');

const tone = (fill: string, hover: string) => ({
  color: { default: rgb(fill), hover: rgb(hover), active: rgb(hover), disabled: rgb('#DCE6E9') },
  onColor: { default: rgb('#FFFFFF') },
});

const surface = (name: string, elevation: number, background: string) => ({
  name,
  type: 'light',
  elevation,
  isDefault: elevation === 0,
  background: rgb(background),
  color: rgb('#14272E'),
  colorMuted: rgb('#55707A'),
  colorSubtle: rgb('#55707A'),
  border: rgb('#DCE6E9'),
});

export const themes = {
  colorThemes: [
    { name: 'accent', isDefault: true, primary: tone('#1F6F8B', '#185A72') },
    { name: 'success', type: 'success', primary: tone('#2E7D5B', '#256649') },
    { name: 'warning', type: 'warning', primary: tone('#B26A00', '#8F5500') },
    { name: 'error', type: 'error', primary: tone('#B3261E', '#8F1E18') },
  ],
  surfaceThemes: [
    surface('surface-1', 0, '#F4F8F9'),
    surface('surface-2', 1, '#FFFFFF'),
    surface('surface-3', 2, '#EAF1F3'),
  ],
};

@Component({
  selector: 'et-variant-praxis-theme',
  template: '<p>Hell, ruhig, Petrolblau</p>',
})
export default class PraxisThemeComponent {}
