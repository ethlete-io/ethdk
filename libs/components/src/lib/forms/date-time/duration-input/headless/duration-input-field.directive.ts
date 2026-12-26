import { Directive, ElementRef, effect, inject, untracked } from '@angular/core';
import { nullableNumberAttribute } from '../../../../internals/number-attributes';
import { signalNativeFormResets } from '../../../../internals/native-form-reset';
import { registerSingleton } from '../../../form-field/headless';
import { RuntimeError } from '@ethlete/core';
import { DURATION_INPUT_ERROR_CODES } from '../duration-input-errors';
import { DurationInputDirective } from './duration-input.directive';

/**
 * The text field of a duration input: shows the committed value in the format layout,
 * commits typed text (lenient parse) on blur/Enter, and keeps unparseable text visible.
 */
@Directive({
  selector: 'input[etDurationInputField]',
  exportAs: 'etDurationInputField',
  host: {
    type: 'text',
    inputmode: 'numeric',
    '[attr.autocomplete]': '(durationInput?.autocomplete() ?? "off") || null',
    '[attr.placeholder]': 'durationInput?.effectivePlaceholder() || null',
    '[attr.aria-required]': 'durationInput?.required() || null',
    '[attr.aria-invalid]': 'durationInput?.shouldDisplayError() || null',
    '[attr.aria-describedby]': 'durationInput?.describedBy() || null',
    '[attr.aria-label]': 'durationInput?.ariaLabel() || null',
    '[attr.aria-labelledby]': 'durationInput?.labelId() || null',
    '[disabled]': 'durationInput?.disabled() || false',
    '[readOnly]': 'durationInput?.readonly() || false',
    '(input)': 'handleInput()',
    '(focus)': 'handleFocus()',
    '(blur)': 'handleBlur()',
    '(keydown)': 'handleKeydown($event)',
  },
})
export class DurationInputFieldDirective {
  protected durationInput = inject(DurationInputDirective, { optional: true });
  public elementRef = inject<ElementRef<HTMLInputElement>>(ElementRef);

  constructor() {
    registerSingleton(this.durationInput?.registeredField, this);

    // mid-typing rewrites would fight the caret, so the element only mirrors while unfocused
    effect(() => {
      const durationInput = this.durationInput;

      if (!durationInput) {
        return;
      }

      const text = durationInput.parseError() ? durationInput.inputText() : durationInput.displayValue();

      if (!durationInput.focused() && this.elementRef.nativeElement.value !== text) {
        this.elementRef.nativeElement.value = text;
      }
    });

    const nativeFormResets = signalNativeFormResets(() => this.elementRef.nativeElement);

    effect(() => {
      if (nativeFormResets() === 0) return;

      untracked(() => {
        this.durationInput?.resetUnboundControl(this.elementRef.nativeElement, (text) =>
          this.durationInput?.resetValue(nullableNumberAttribute(text)),
        );
        this.syncText();
      });
    });

    if (ngDevMode && !this.durationInput) {
      throw new RuntimeError(
        DURATION_INPUT_ERROR_CODES.FIELD_OUTSIDE_DURATION_INPUT,
        '[DurationInputFieldDirective] etDurationInputField must be placed inside an [etDurationInput] element.',
        { element: this.elementRef.nativeElement },
      );
    }
  }

  /** @internal */
  public focus(options?: FocusOptions) {
    this.elementRef.nativeElement.focus(options ?? { preventScroll: true });
  }

  protected handleInput() {
    this.durationInput?.inputText.set(this.elementRef.nativeElement.value);
  }

  protected handleFocus() {
    this.durationInput?.focused.set(true);
  }

  protected handleBlur() {
    const durationInput = this.durationInput;

    if (!durationInput) {
      return;
    }

    durationInput.commitInput(this.elementRef.nativeElement.value);
    durationInput.focused.set(false);
    durationInput.touched.set(true);
  }

  protected handleKeydown(event: KeyboardEvent) {
    const durationInput = this.durationInput;

    if (!durationInput || event.key !== 'Enter' || event.isComposing) {
      return;
    }

    durationInput.commitInput(this.elementRef.nativeElement.value);

    // the display effect only runs unfocused, so a successful commit reformats in place here
    if (!durationInput.parseError()) {
      this.elementRef.nativeElement.value = durationInput.displayValue();
    }
  }

  private syncText() {
    const durationInput = this.durationInput;

    if (!durationInput) return;

    this.elementRef.nativeElement.value = durationInput.parseError()
      ? durationInput.inputText()
      : durationInput.displayValue();
  }
}
