import {
  booleanAttribute,
  Directive,
  HostAttributeToken,
  inject,
  Injector,
  input,
  OnChanges,
  SimpleChanges,
} from '@angular/core';
import { NgControl } from '@angular/forms';
import { AccessibleNameControlDirective } from './accessible-name-control.directive';
import { FieldWarningResult } from './field-warnings';

/** The base's own inputs, for a wrapper component's `hostDirectives` list. */
export const FIELD_STATE_INPUTS = ['hidden', 'warnings'] as const;

/**
 * The `hidden` and `warnings` inputs for a form-field control that does not render in the text
 * shell. Must be extended by an `@Directive` - Angular only surfaces inherited inputs from a
 * decorated base.
 */
@Directive()
export abstract class FieldStateControlDirective extends AccessibleNameControlDirective implements OnChanges {
  private controlInjector = inject(Injector);
  private staticValue = inject(new HostAttributeToken('value'), { optional: true });

  // eslint-disable-next-line ethlete/no-native-html-input-name -- form-field hidden state deliberately mirrors the native attribute
  public hidden = input(false, { transform: booleanAttribute });

  /**
   * Non-blocking advisories to show under the field, for a control that is not bound to a
   * signal-forms field (which would carry them through `warn()` rules instead). A bare string is
   * one advisory; `null` is none. They never reach validity.
   */
  public warnings = input<FieldWarningResult>(null);

  private valueWritten = false;

  // eslint-disable-next-line no-restricted-syntax -- a signal input cannot tell whether a template binds it
  public ngOnChanges(changes: SimpleChanges) {
    if ('value' in changes) this.valueWritten = true;
  }

  /**
   * @internal The text a native form reset gives a control that nothing binds: its static `value`, else
   * the native default. `null` while a form or a `value` binding owns the value, which then stays.
   */
  public unboundResetText(element: HTMLInputElement | HTMLTextAreaElement) {
    const isBound =
      (this.valueWritten && this.staticValue === null) ||
      this.controlInjector.get(NgControl, null, { self: true, optional: true }) !== null;

    return isBound ? null : (this.staticValue ?? element.defaultValue);
  }

  /**
   * @internal Hands `setValue` the reset text of a control that nothing binds. Call it after a native
   * reset and before the model is written back, which would restore the old text.
   */
  public resetUnboundControl(element: HTMLInputElement | HTMLTextAreaElement | null, setValue: (text: string) => void) {
    // A reset the application prevented leaves the typed text in the element.
    if (!element || element.value !== element.defaultValue) return;

    const text = this.unboundResetText(element);

    if (text !== null) setValue(text);
  }
}
