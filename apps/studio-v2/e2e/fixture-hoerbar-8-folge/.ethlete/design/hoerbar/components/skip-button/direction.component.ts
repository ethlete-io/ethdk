import { Component, computed, input, output } from '@angular/core';
import { ButtonComponent } from '@ethlete/components';

@Component({
  selector: 'et-hoerbar-skip-button',
  template: `
    <button
      [attr.aria-label]="label()"
      (click)="skip.emit(seconds())"
      et-button
      variant="transparent"
      size="sm"
      type="button"
    >
      {{ seconds() < 0 ? '−' + -seconds() : '+' + seconds() }}
    </button>
  `,
  imports: [ButtonComponent],
})
export class SkipButton {
  /** Sprungweite in Sekunden, negativ für zurück. */
  seconds = input(30);
  skip = output<number>();

  protected label = computed(() =>
    this.seconds() < 0 ? `${-this.seconds()} Sekunden zurück` : `${this.seconds()} Sekunden vor`,
  );
}

@Component({
  selector: 'et-hoerbar-skip-button-board',
  template: `
    <div class="flex gap-6">
      <et-hoerbar-skip-button [seconds]="-15" />
      <et-hoerbar-skip-button [seconds]="30" />
    </div>
  `,
  imports: [SkipButton],
  styles: `
    :host {
      display: block;
      padding: 16px;
      background: var(--et-surface-background);
    }
  `,
})
export default class DirectionComponent {}

export const switches = {} as const;
