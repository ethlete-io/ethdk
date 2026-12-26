import {
  booleanAttribute,
  computed,
  Directive,
  effect,
  input,
  linkedSignal,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { injectRenderer } from '@ethlete/core';
import { signalNativeFormResets } from '../../../internals/native-form-reset';
import { TextShellControlDirective } from './text-shell-control.directive';

/**
 * The base's inputs, for a wrapper component's `hostDirectives` list. Spread it instead of copying
 * the names - a dropped entry makes that binding an NG0303 on the wrapper.
 */
export const TEXT_FIELD_CONTROL_INPUTS = [
  'touched',
  'mixed',
  'mixedLabel',
  'disabled',
  'readonly',
  'hidden',
  'invalid',
  'errors',
  'warnings',
  'required',
  'name',
  'maxLength',
  'enforceMaxLength',
  'pending',
  'aria-label',
  'aria-labelledby',
] as const;

/**
 * Shared wiring for the native-input-backed controls that render inside the text-field shell
 * (`et-input`, `et-number-input`, `et-password-input`, `et-color-input`, `et-textarea`).
 *
 * Subclasses add their own `value` model, `controlType`, `hasValue`, and any control-specific
 * surface (placeholder, native element wiring, etc.). Must be extended by an `@Directive` - Angular
 * only surfaces inherited inputs/outputs from a decorated base.
 */
@Directive()
export abstract class TextFieldControlDirective extends TextShellControlDirective {
  private nativeHostRenderer = injectRenderer();

  /**
   * The bound field's `maxLength()` limit, bound automatically by signal forms because this input
   * exists - so `<et-counter />` needs no `[max]` for a schema-validated field.
   *
   * Not forwarded to the native `maxlength` attribute unless `enforceMaxLength` is set.
   */
  public maxLength = input<number | undefined>(undefined);

  /**
   * Stops typing and pasting at `maxLength` through the native `maxlength` attribute. Applies to the
   * text input, password input and textarea; the number, color and phone inputs ignore it.
   */
  public enforceMaxLength = input(false, { transform: booleanAttribute });

  /**
   * True while an async validator is in flight for the bound field - bound automatically by signal
   * forms because this input exists.
   */
  public pending = input(false, { transform: booleanAttribute });

  private nativeMaxLength = computed(() => (this.enforceMaxLength() ? (this.maxLength() ?? null) : null));

  /** @internal The element `focus()` targets - the native control by default. */
  public focusTarget = signal<HTMLElement | null>(null);

  /**
   * @internal The value for a wrapper template's `[value]` binding: it follows `value` until the native
   * control is attached, then holds, and {@link mirrorValueOntoNativeControl} takes over. Chromium
   * drops the user's selection when a render writes back the text the element already holds. The
   * server never attaches a control, so there the binding keeps rendering the value.
   */
  protected valueUntilAttached(control: () => HTMLElement | null, value: () => string) {
    return linkedSignal<{ text: string; attached: boolean }, string>({
      source: () => ({ text: value(), attached: control() !== null }),
      computation: (source, previous) => (source.attached && previous ? previous.value : source.text),
    }).asReadonly();
  }

  /**
   * @internal Keeps the native control's `value` in sync with the model. Writes whenever the DOM
   * differs: a template `[value]` binding (or an effect on a computed display value) skips a reset
   * back to the value it last saw, so a reset after an edit no render saw would never reach the DOM.
   */
  protected mirrorValueOntoNativeControl(
    control: () => HTMLInputElement | HTMLTextAreaElement | null,
    state: { value: () => string; model: WritableSignal<string>; skip?: () => boolean },
  ) {
    const nativeFormResets = signalNativeFormResets(control);

    this.resetUnboundValue({ control, nativeFormResets, setValue: (text) => state.model.set(text) });

    effect(() => {
      const element = control();

      nativeFormResets();
      state.model();
      const value = state.value();

      if (element && !state.skip?.() && element.value !== value) {
        this.nativeHostRenderer.setProperty(element, 'value', value);
      }
    });
  }

  /** @internal Must run before the effect that writes the model back, which would restore the old text. */
  protected resetUnboundValue(state: {
    control: () => HTMLInputElement | HTMLTextAreaElement | null;
    nativeFormResets: () => number;
    setValue: (text: string) => void;
  }) {
    effect(() => {
      if (state.nativeFormResets() === 0) return;

      untracked(() => {
        const element = state.control();

        // A reset the application prevented leaves the typed text in the element.
        if (!element || element.value !== element.defaultValue) return;

        const text = this.unboundResetText(element);

        if (text !== null) state.setValue(text);
      });
    });
  }

  /** @internal Leaves a `maxlength` the consumer set on the native element alone while there is no limit to enforce. */
  protected mirrorMaxLengthOntoNativeControl(
    control: () => HTMLInputElement | HTMLTextAreaElement | null,
    state?: { skip?: () => boolean },
  ) {
    effect((onCleanup) => {
      const element = control();
      const limit = this.nativeMaxLength();

      if (!element || limit === null || state?.skip?.()) return;

      const consumerLimit = element.getAttribute('maxlength');

      this.nativeHostRenderer.setAttribute(element, 'maxlength', `${limit}`);
      onCleanup(() => this.nativeHostRenderer.setAttribute(element, 'maxlength', consumerLimit));
    });
  }

  /** @internal For a directive placed on the native element itself - a wrapper component binds these in its template. */
  protected mirrorOntoNativeHost(
    element: HTMLInputElement | HTMLTextAreaElement,
    state: {
      placeholder: () => string;
      type?: () => string;
      attributes?: () => Record<string, string | null>;
    },
  ) {
    const type = state.type;

    if (type) {
      effect(() => this.nativeHostRenderer.setProperty(element, 'type', type()));
    }

    effect(() =>
      this.nativeHostRenderer.setProperties(element, {
        disabled: this.disabled(),
        readOnly: this.readonly(),
        required: this.required(),
      }),
    );

    const staticDescribedBy = element.getAttribute('aria-describedby');

    effect(() =>
      this.nativeHostRenderer.setAttributes(element, {
        placeholder: state.placeholder() || null,
        name: this.name() || null,
        'aria-invalid': this.shouldDisplayError() ? 'true' : null,
        'aria-describedby': [staticDescribedBy, this.describedBy()].filter(Boolean).join(' ') || null,
        ...state.attributes?.(),
      }),
    );
  }

  protected focusControl(options?: FocusOptions) {
    this.focusTarget()?.focus(options);
  }

  protected handleNativeFocus(event: FocusEvent) {
    if (event.target !== this.focusTarget()) return;

    this.focused.set(true);
  }

  protected handleNativeBlur(event: FocusEvent) {
    if (event.target !== this.focusTarget()) return;

    this.focused.set(false);
    this.touched.set(true);
  }
}
