import { Component, input } from '@angular/core';

@Component({
  selector: 'et-logo-mark',
  template: `
    <span
      class="inline-flex h-[1.25em] items-center gap-[0.09em] rounded-[0.32em] bg-[var(--logo-accent)] px-[0.22em]"
      aria-hidden="true"
    >
      <span class="block h-[0.36em] w-[0.12em] rounded-full bg-[var(--logo-background)]"></span>
      <span class="block h-[0.8em] w-[0.12em] rounded-full bg-[var(--logo-background)]"></span>
      <span class="block h-[0.56em] w-[0.12em] rounded-full bg-[var(--logo-background)]"></span>
      <span class="block h-[0.28em] w-[0.12em] rounded-full bg-[var(--logo-background)]"></span>
    </span>
    <span class="tracking-[-0.02em]">Hörbar</span>
  `,
  host: { '[style.font-size]': 'sizes[size()]' },
  styles: `
    :host {
      --logo-background: var(--et-surface-background);
      --logo-text: var(--et-surface-text);
      --logo-accent: var(--et-tone-fill);
      display: inline-flex;
      align-items: center;
      gap: 0.4em;
      font-family: var(--et-font-family-heading), sans-serif;
      font-weight: 800;
      line-height: 1;
      color: var(--logo-text);
    }
  `,
})
export class LogoMark {
  size = input<'sm' | 'md' | 'lg' | 'xl'>('md');
  protected sizes = { sm: '1.125rem', md: '1.5rem', lg: '2rem', xl: '3.5rem' };
}

@Component({
  selector: 'et-hoerbar-logo-board',
  template: `
    <et-logo-mark class="justify-center rounded-[16px] bg-[var(--logo-background)] px-[24px] py-[56px]" size="xl" />
    <et-logo-mark class="justify-center rounded-[16px] bg-[var(--logo-background)] p-[24px]" size="md" />
  `,
  imports: [LogoMark],
  styles: `
    :host {
      display: grid;
      gap: 16px;
      padding: 24px;
      container-type: inline-size;
    }
  `,
})
export default class DirectionComponent {}

export const switches = {} as const;
