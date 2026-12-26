import { Directive, ElementRef, HostAttributeToken, afterNextRender, inject, input } from '@angular/core';
import { RuntimeError } from '@ethlete/core';
import { createHiddenDescription } from '../../../internals/hidden-description';
import { registerSingleton } from '../../form-field/headless';
import { injectFormFieldLabels } from '../../form-field/form-field-labels';
import { injectColorInputLabels } from '../color-input-labels';
import { COLOR_INPUT_ERROR_CODES } from '../color-input-errors';
import { COLOR_INPUT_TOKEN } from './color-input.directive';

/** The button that opens a color control's picker overlay, and the field's single tab stop. */
@Directive({
  selector: 'button[etColorPickerTrigger]',
  exportAs: 'etColorPickerTrigger',
  host: {
    type: 'button',
    'aria-haspopup': 'dialog',
    '[attr.aria-expanded]': 'colorInput?.pickerOpen() || false',
    '[attr.aria-invalid]': 'colorInput?.shouldDisplayError() || null',
    '[attr.aria-describedby]': 'describedBy()',
    '[attr.aria-label]': 'colorInput?.ariaLabel() || staticAriaLabel || fallbackAriaLabel() || null',
    '[attr.aria-labelledby]': 'colorInput?.labelId() || null',
    '[attr.data-readonly]': 'colorInput?.readonly() || null',
    '[disabled]': 'colorInput?.disabled() || false',
    '(click)': 'colorInput?.togglePicker()',
    '(focus)': 'handleFocus()',
    '(blur)': 'handleBlur()',
  },
})
export class ColorPickerTriggerDirective {
  /** @internal */
  public colorInput = inject(COLOR_INPUT_TOKEN, { optional: true });
  public elementRef = inject<ElementRef<HTMLButtonElement>>(ElementRef);
  private labels = injectColorInputLabels();
  private formFieldLabels = injectFormFieldLabels();
  protected staticAriaLabel = inject(new HostAttributeToken('aria-label'), { optional: true });

  /** The accessible name used while the color input has no `aria-label` of its own. */
  public fallbackAriaLabel = input<string | null>(null);

  protected describedBy = createHiddenDescription({
    describedBy: () => this.colorInput?.describedBy(),
    texts: () => [
      this.colorInput?.required() && this.formFieldLabels().required,
      this.colorInput?.readonly() && this.labels().readonly,
    ],
  });

  constructor() {
    const colorInput = this.colorInput;

    registerSingleton(colorInput?.registeredTrigger, this);

    if (colorInput) {
      colorInput.focusTarget.set(this.elementRef.nativeElement);
    }

    if (ngDevMode) {
      afterNextRender(() => {
        if (!this.colorInput) {
          throw new RuntimeError(
            COLOR_INPUT_ERROR_CODES.TRIGGER_OUTSIDE_COLOR_INPUT,
            '[ColorPickerTriggerDirective] etColorPickerTrigger must be placed inside an [etColorInput] element.',
            { element: this.elementRef.nativeElement },
          );
        }
      });
    }
  }

  protected handleFocus() {
    this.colorInput?.focused.set(true);
  }

  protected handleBlur() {
    this.colorInput?.focused.set(false);

    if (!this.colorInput?.pickerOpen()) {
      this.colorInput?.touched.set(true);
    }
  }
}
