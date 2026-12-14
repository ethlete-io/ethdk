import { Component, input, output } from '@angular/core';
import { ButtonComponent } from '@ethlete/components';
import { FormAlert } from '@design/components/form-alert';

@Component({
  selector: 'et-radwerk-booking-summary',
  template: `
    <footer
      class="flex flex-col gap-3 border-t border-surface-border p-5 text-surface-text @[640px]:flex-row @[640px]:items-center @[640px]:justify-between @[640px]:p-7"
    >
      <div class="min-w-0 flex-1">
        <ng-content />
      </div>
      <button (click)="submit.emit()" class="rounded-full bg-tone-fill text-[16px] text-tone-on-fill" et-button>
        Termin anfragen
      </button>
    </footer>
  `,
  imports: [ButtonComponent],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
      font-family: var(--et-font-family), sans-serif;
    }
  `,
})
export class BookingSummary {
  /** Links steht der projizierte Inhalt: Hinweis oder Fehlermeldung. */
  readonly submit = output<void>();
}

export const switches = { fehler: [false, true] } as const;

@Component({
  selector: 'et-radwerk-booking-summary-board',
  template: `
    <div class="bg-surface-background p-5">
      <div class="overflow-hidden rounded-xl border border-surface-border bg-surface-next-background">
        <et-radwerk-booking-summary>
          @if (fehler()) {
            <et-radwerk-form-alert message="Bitte gib Telefon oder E-Mail an, damit wir dich erreichen." />
          } @else {
            <p class="text-[14px] text-surface-text-muted">Unverbindlich. Wir bestätigen den Termin.</p>
          }
        </et-radwerk-booking-summary>
      </div>
    </div>
  `,
  imports: [BookingSummary, FormAlert],
})
export default class DirectionComponent {
  readonly fehler = input(false);
}
