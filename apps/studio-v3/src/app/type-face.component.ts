import { Component, input, ViewEncapsulation } from '@angular/core';
import { directionStyleOf, headingFontOf } from './direction-theme';
import { Direction } from './studio-bridge';

export type ShownFace = { role: string; name: string; family: string; weight: number };

export const facesOfDirection = (direction: Direction): ShownFace[] => [
  { role: 'Überschrift', name: direction.fonts.heading, family: headingFontOf(direction), weight: 700 },
  { role: 'Text', name: direction.fonts.body, family: directionStyleOf(direction)['font-family'] ?? '', weight: 400 },
];

@Component({
  selector: 'et-type-face',
  template: `
    <span class="text-2xl text-(--et-surface-text-muted)">{{ face().role }} · {{ face().weight }}</span>
    <div [style.font-family]="face().family" [style.font-weight]="face().weight" class="flex flex-col gap-2">
      <span class="text-[5.6rem] leading-tight">{{ face().name }}</span>
      <div class="flex flex-col text-[3.2rem] leading-snug">
        @for (line of lines(); track line) {
          <span>{{ line }}</span>
        }
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'flex flex-col gap-2' },
})
export class TypeFaceComponent {
  public face = input.required<ShownFace>();
  public lines = input.required<readonly string[]>();
}
