import { Component, input } from '@angular/core';

@Component({
  selector: 'et-logo-mark',
  template: `
    <span [style.font-size.px]="size()" class="inline-flex items-center gap-[0.5em]" role="img" aria-label="Radwerk">
      <svg class="wheel" viewBox="0 0 48 48" aria-hidden="true">
        <circle class="rim" cx="24" cy="24" r="21" fill="none" stroke-width="4" />
        <g class="spokes" stroke-width="2.4" stroke-linecap="round">
          <line x1="24" y1="7" x2="24" y2="41" />
          <line x1="7" y1="24" x2="41" y2="24" />
          <line x1="12" y1="12" x2="36" y2="36" />
          <line x1="36" y1="12" x2="12" y2="36" />
        </g>
        <circle class="hub" cx="24" cy="24" r="5.5" />
      </svg>
      <span class="word font-extrabold text-[1.25em] tracking-[-0.02em] leading-[1]"
        >Rad<span class="accent">werk</span></span
      >
    </span>
  `,
  styles: `
    :host {
      --logo-background: var(--et-surface-background);
      --logo-text: var(--et-surface-text);
      --logo-accent: var(--et-tone-text);
      display: inline-flex;
      color: var(--logo-text);
      font-family: var(--et-font-family-heading), sans-serif;
    }
    .wheel {
      width: 1.6em;
      height: 1.6em;
    }
    .rim {
      stroke: var(--logo-text);
    }
    .hub {
      fill: var(--logo-accent);
    }
    .spokes {
      stroke: var(--logo-text);
    }
    .accent {
      color: var(--logo-accent);
    }
  `,
})
export class LogoMark {
  /** Schriftgröße der Wortmarke in px; das Rad wächst mit. */
  readonly size = input(20);
}

@Component({
  selector: 'et-radwerk-logo-board',
  template: `
    <div class="flex flex-col gap-8 p-8">
      <div class="board bg-surface-background p-[3rem] rounded-[1rem] flex justify-center">
        <et-logo-mark [size]="40" />
      </div>
      <div class="board bg-surface-text p-[3rem] rounded-[1rem] flex justify-center">
        <et-logo-mark [size]="40" class="on-dark" />
      </div>
      <div class="flex items-center gap-8 p-4">
        <et-logo-mark />
        <et-logo-mark [size]="14" />
      </div>
    </div>
  `,
  imports: [LogoMark],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    .on-dark {
      --logo-text: var(--et-surface-background);
      --logo-accent: var(--et-surface-background);
    }
  `,
})
export default class DirectionComponent {}

export const switches = {} as const;
