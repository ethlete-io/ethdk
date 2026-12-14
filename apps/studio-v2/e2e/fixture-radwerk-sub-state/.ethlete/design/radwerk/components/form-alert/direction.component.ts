import { Component, input } from '@angular/core';
import { IconDirective, provideIcons, TRIANGLE_EXCLAMATION_ICON } from '@ethlete/components';

@Component({
  selector: 'et-radwerk-form-alert',
  template: `
    <p
      class="flex items-center gap-2 rounded-sm border-l-4 border-surface-text bg-surface-background px-3 py-2 text-[15px] font-semibold text-surface-text"
      role="alert"
    >
      <i class="size-[18px] flex-none" etIcon="et-triangle-exclamation" aria-hidden="true"></i>
      {{ message() }}
    </p>
  `,
  imports: [IconDirective],
  providers: [provideIcons(TRIANGLE_EXCLAMATION_ICON)],
  styles: `
    :host {
      display: block;
      font-family: var(--et-font-family), sans-serif;
    }
  `,
})
export class FormAlert {
  /** Was fehlt und was zu tun ist, in einem Satz. */
  readonly message = input('Bitte gib Telefon oder E-Mail an, damit wir dich erreichen.');
}

export const switches = {} as const;

@Component({
  selector: 'et-radwerk-form-alert-board',
  template: `
    <div class="bg-surface-next-background p-6">
      <et-radwerk-form-alert message="Bitte gib Telefon oder E-Mail an, damit wir dich erreichen." />
    </div>
  `,
  imports: [FormAlert],
})
export default class DirectionComponent {}
