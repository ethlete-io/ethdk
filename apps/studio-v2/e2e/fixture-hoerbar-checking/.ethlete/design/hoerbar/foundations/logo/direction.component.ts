import { Component } from '@angular/core';

/** Bildmarke: Mondsichel, in deren Öffnung ein leiser Klang liegt. Größe über font-size (1em). */
@Component({
  selector: 'et-logo-mark',
  template: `
    <svg class="w-full h-full" viewBox="0 0 64 64" role="img" aria-label="Hörbar">
      <path class="moon" d="M28.35 12 A20 20 0 1 0 45.81 41.1 A17 17 0 0 1 28.35 12 Z" />
      <circle class="dot" cx="34" cy="30" r="2.6" />
      <path class="wave" d="M39.4 25.5 A7 7 0 0 1 39.4 34.5" />
      <path class="wave" d="M44 21.6 A13 13 0 0 1 44 38.4" />
    </svg>
  `,
  styles: `
    :host {
      --logo-background: var(--et-surface-background);
      --logo-surface: color-mix(in srgb, var(--et-surface-text) 8%, var(--et-surface-background));
      --logo-text: var(--et-surface-text);
      --logo-muted: var(--et-surface-text-muted);
      --logo-accent: var(--et-tone-fill);
    }
    :host {
      display: inline-block;
      width: 1em;
      height: 1em;
      line-height: 0;
    }
    .moon,
    .dot {
      fill: var(--logo-accent);
    }
    .wave {
      fill: none;
      stroke: var(--logo-accent);
      stroke-width: 3.4;
      stroke-linecap: round;
    }
  `,
})
export class LogoMark {}

/** Bildmarke mit Schriftzug. Größe über font-size: der Schriftzug ist 1em hoch gesetzt. */
@Component({
  selector: 'et-logo',
  template: `<et-logo-mark class="text-[1.45em]" /><span
      class="font-extrabold text-[1em] tracking-[-0.01em] leading-none"
      >Hörbar</span
    >`,
  imports: [LogoMark],
  styles: `
    :host {
      --logo-background: var(--et-surface-background);
      --logo-surface: color-mix(in srgb, var(--et-surface-text) 8%, var(--et-surface-background));
      --logo-text: var(--et-surface-text);
      --logo-muted: var(--et-surface-text-muted);
      --logo-accent: var(--et-tone-fill);
    }
    :host {
      display: inline-flex;
      align-items: center;
      gap: 0.3em;
      color: var(--logo-text);
      font-family: 'Nunito', sans-serif;
    }
  `,
})
export class Logo {}

@Component({
  selector: 'et-hoerbar-logo-board',
  template: `
    <section class="flex flex-col items-center gap-5 pt-14 pb-16">
      <et-logo class="text-[72px]" />
      <p class="m-0 text-[18px] font-semibold tracking-[0.02em] text-[var(--logo-muted)]">
        Hörspiele und Wissen für den Abend
      </p>
    </section>

    <section class="flex flex-wrap gap-6">
      <div class="flex-[1_1_280px] flex items-center justify-center gap-8 p-8 rounded-[20px] bg-[var(--logo-surface)]">
        <et-logo-mark class="text-[96px]" />
        <et-logo-mark class="text-[48px]" />
        <et-logo-mark class="text-[24px]" />
      </div>
      <div class="flex-[1_1_280px] flex items-center justify-center gap-8 p-8 rounded-[20px] bg-[var(--logo-surface)]">
        <div class="w-24 h-24 rounded-[24px] grid place-items-center text-[64px] bg-[var(--logo-background)]">
          <et-logo-mark />
        </div>
        <div class="w-12 h-12 rounded-xl grid place-items-center text-[32px] bg-[var(--logo-background)]">
          <et-logo-mark />
        </div>
      </div>
    </section>

    <section class="mt-6 flex flex-wrap items-center gap-7 px-6 py-4 rounded-[16px] bg-[var(--logo-surface)]">
      <et-logo class="text-[24px] mr-auto" />
      <span class="font-bold text-[15px] text-[var(--logo-muted)]">Entdecken</span>
      <span class="font-bold text-[15px] text-[var(--logo-muted)]">Bibliothek</span>
    </section>
  `,
  imports: [Logo, LogoMark],
  styles: `
    :host {
      --logo-background: var(--et-surface-background);
      --logo-surface: color-mix(in srgb, var(--et-surface-text) 8%, var(--et-surface-background));
      --logo-text: var(--et-surface-text);
      --logo-muted: var(--et-surface-text-muted);
      --logo-accent: var(--et-tone-fill);
    }
    :host {
      display: block;
      container-type: inline-size;
      background: var(--logo-background);
      color: var(--logo-text);
      padding: 48px;
      font-family: 'Nunito', sans-serif;
    }
  `,
})
export default class DirectionComponent {}

export const switches = {} as const;
