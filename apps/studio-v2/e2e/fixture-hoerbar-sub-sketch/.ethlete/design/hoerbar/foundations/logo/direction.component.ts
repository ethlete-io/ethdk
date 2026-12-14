import { Component, input } from '@angular/core';

/** Hörbar-Logo: Mondsichel mit Schallwellen, optional mit Schriftzug. */
@Component({
  selector: 'et-logo-mark',
  template: `
    <svg
      [attr.viewBox]="wordmark() ? '0 0 232 72' : '0 0 72 72'"
      class="block h-full w-auto"
      role="img"
      aria-label="Hörbar"
    >
      <rect [attr.width]="wordmark() ? 232 : 72" class="bg" height="72" rx="18" />
      <g transform="translate(4 4)">
        <path class="moon" d="M34 8a24 24 0 1 0 18 40A20 20 0 0 1 34 8z" />
        <path class="wave" d="M42 27a7 7 0 0 1 0 10" />
        <path class="wave" d="M49 22a14 14 0 0 1 0 20" />
      </g>
      @if (wordmark()) {
        <text class="word font-heading text-[44px] font-extrabold tracking-[-0.3px]" x="76" y="50">Hörbar</text>
      }
    </svg>
  `,
  styles: `
    :host {
      --logo-background: var(--et-surface-background);
      --logo-text: var(--et-surface-text);
      --logo-accent: var(--et-tone-fill);
      display: inline-block;
      height: 100%;
      min-height: 16px;
    }
    .bg {
      fill: var(--logo-background);
    }
    .moon {
      fill: var(--logo-accent);
    }
    .wave {
      fill: none;
      stroke: var(--logo-accent);
      stroke-width: 3.5;
      stroke-linecap: round;
    }
    .word {
      fill: var(--logo-text);
    }
  `,
})
export class LogoMark {
  readonly wordmark = input(true);
}

@Component({
  selector: 'et-hoerbar-logo-board',
  template: `
    <div class="bg-surface-next-background text-surface-text grid gap-[48px] py-[56px] px-[40px]">
      <section class="grid justify-items-center gap-[16px]">
        <et-logo-mark style="height: 96px" />
        <p class="font-sans m-0 text-[18px] font-semibold">Gute Geschichten für den Abend</p>
      </section>
      <section class="flex flex-wrap items-center justify-center gap-[32px]">
        <et-logo-mark [wordmark]="false" style="height: 112px" />
        <et-logo-mark style="height: 48px" />
        <et-logo-mark style="height: 32px" />
        <et-logo-mark [wordmark]="false" style="height: 32px" />
      </section>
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
