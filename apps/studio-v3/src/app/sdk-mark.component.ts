import { Component, ViewEncapsulation } from '@angular/core';
import { ICON_IMPORTS, IconDefinition, provideIcons } from '@ethlete/components';

const SDK_ICON: IconDefinition = {
  name: 'studio-sdk',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M8 6l-6 6 6 6m8-12l6 6-6 6m-2-15l-4 18" /></svg>`,
};

@Component({
  selector: 'et-sdk-mark',
  template: `<i class="block size-3.5" etIcon="studio-sdk"></i>`,
  encapsulation: ViewEncapsulation.None,
  imports: [ICON_IMPORTS],
  providers: [provideIcons(SDK_ICON)],
  host: {
    class: 'inline-flex shrink-0 self-center text-et-surface-text-muted',
    role: 'img',
    'aria-label': 'SDK',
  },
})
export class SdkMarkComponent {}
