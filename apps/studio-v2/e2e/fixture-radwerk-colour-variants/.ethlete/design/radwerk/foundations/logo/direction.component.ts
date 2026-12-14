import { Component, input } from '@angular/core';

@Component({
  selector: 'et-logo-mark',
  host: { '[style.font-size.px]': 'size()' },
  template: `
    <span class="inline-flex items-center gap-[0.45em] font-[Archivo]">
      <svg class="h-[1.5em] w-[1.5em] flex-none" viewBox="0 0 48 48" aria-hidden="true">
        <g class="teeth">
          @for (t of teeth; track t) {
            <rect [attr.transform]="'rotate(' + t + ' 24 24)'" x="21.5" y="1" width="5" height="7" rx="1.2" />
          }
        </g>
        <circle class="ring" cx="24" cy="24" r="16" />
        <circle class="ring" cx="24" cy="24" r="5" />
      </svg>
      <span class="font-extrabold tracking-[-0.02em] leading-[1]">Radwerk</span>
    </span>
  `,
  styles: `
    :host {
      --logo-background: var(--et-surface-background);
      --logo-text: var(--et-surface-text);
      --logo-accent: var(--et-tone-fill);
      display: inline-block;
      color: var(--logo-text);
    }
    :host(.tile) {
      background: var(--logo-background);
      padding: 1em 1.4em;
      border-radius: 0.3em;
    }
    :host(.inverse) {
      background: var(--logo-text);
      color: var(--logo-background);
    }
    :host(.inverse) .ring {
      stroke: var(--logo-background);
    }
    .ring {
      fill: none;
      stroke: var(--logo-text);
      stroke-width: 4.5;
    }
    .teeth rect {
      fill: var(--logo-accent);
    }
  `,
})
export class LogoMark {
  /** Schriftgröße der Wortmarke in px; die Bildmarke wächst mit. */
  size = input(24);
  teeth = [0, 45, 90, 135, 180, 225, 270, 315];
}

@Component({
  selector: 'et-radwerk-logo-board',
  template: `
    <div class="flex flex-wrap items-center gap-[24px] p-[32px]">
      <et-logo-mark [size]="40" class="tile" />
      <et-logo-mark [size]="40" class="tile inverse" />
      <et-logo-mark [size]="18" class="tile" />
    </div>
  `,
  imports: [LogoMark],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
  `,
})
export default class DirectionComponent {}

export const switches = {} as const;
