import { Directive } from '@angular/core';
import { injectStyleManager } from '@ethlete/core';
import { ButtonPropertiesStylesComponent } from './button-properties-styles.component';

/**
 * Applies the shared button look (`et-button` styles) to a host element without the button
 * component, so a link or custom element can look like a button.
 */
@Directive({
  selector: '[etButtonStyles]',
})
export class ButtonStylesDirective {
  private styleManager = injectStyleManager();

  constructor() {
    this.styleManager.mount(ButtonPropertiesStylesComponent);
  }
}
