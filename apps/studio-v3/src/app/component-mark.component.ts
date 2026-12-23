import { Component, ViewEncapsulation } from '@angular/core';
import { ICON_IMPORTS, IconDefinition, provideIcons } from '@ethlete/components';

const COMPONENT_ICON: IconDefinition = {
  name: 'studio-component',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" /></svg>`,
};

/** Marks a tree row that leads to a component. */
@Component({
  selector: 'et-component-mark',
  template: `<i class="block size-3.5" etIcon="studio-component"></i>`,
  encapsulation: ViewEncapsulation.None,
  imports: [ICON_IMPORTS],
  providers: [provideIcons(COMPONENT_ICON)],
  host: {
    class: 'inline-flex shrink-0 self-center text-et-surface-text-muted',
    role: 'img',
    'aria-label': 'Komponente',
  },
})
export class ComponentMarkComponent {}
