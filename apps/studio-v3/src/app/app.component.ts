import { Component, ViewEncapsulation } from '@angular/core';
import { StudioShellComponent } from './studio-shell.component';
import { StudioLogoComponent } from './studio-logo.component';

@Component({
  selector: 'et-studio-v3-root',
  template: `
    <header class="flex h-14 shrink-0 items-center gap-3 border-b border-et-surface-border px-4">
      <et-studio-logo />
      <span class="text-base font-semibold">Studio</span>
    </header>
    <et-studio-shell class="min-h-0 flex-1" />
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [StudioLogoComponent, StudioShellComponent],
  host: { class: 'flex h-dvh flex-col' },
})
export class AppComponent {}
