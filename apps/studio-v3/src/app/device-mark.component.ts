import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { ICON_IMPORTS, IconDefinition, provideIcons } from '@ethlete/components';

const PHONE_ICON: IconDefinition = {
  name: 'studio-phone',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2" /></svg>`,
};

const DESKTOP_ICON: IconDefinition = {
  name: 'studio-desktop',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8 20h8M12 16v4" /></svg>`,
};

/** The device a tree row's section or element exists on, drawn as an icon. */
@Component({
  selector: 'et-device-mark',
  template: `<i [etIcon]="icon()" class="block size-3.5"></i>`,
  encapsulation: ViewEncapsulation.None,
  imports: [ICON_IMPORTS],
  providers: [provideIcons(PHONE_ICON, DESKTOP_ICON)],
  host: {
    class: 'inline-flex shrink-0 self-center text-et-surface-text-muted',
    role: 'img',
    '[attr.aria-label]': 'label()',
    '[attr.data-only]': 'device()',
  },
})
export class DeviceMarkComponent {
  public device = input.required<'phone' | 'desktop'>();
  protected icon = computed(() => (this.device() === 'phone' ? 'studio-phone' : 'studio-desktop'));
  protected label = computed(() => (this.device() === 'phone' ? 'Nur Mobil' : 'Nur Desktop'));
}
