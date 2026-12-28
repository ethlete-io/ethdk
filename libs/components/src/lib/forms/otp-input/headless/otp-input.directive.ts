import {
  DestroyRef,
  Directive,
  ElementRef,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  model,
  numberAttribute,
  output,
  signal,
  untracked,
} from '@angular/core';
import { outputFromObservable } from '@angular/core/rxjs-interop';
import { FormValueControl, ValidationError } from '@angular/forms/signals';
import { injectRenderer } from '@ethlete/core';
import { FORM_FIELD_CONTROL_TYPES, FORM_FIELD_TOKEN, FormFieldControl } from '../../form-field/headless';
import { FieldStateControlDirective } from '../../form-field/headless/field-state-control.directive';
import { signalNativeFormResets } from '../../../internals/native-form-reset';
import { controlTouches } from '../../../internals/touch-output';

export type OtpInputCharset = 'numeric' | 'alphanumeric' | RegExp;

const DEFAULT_OTP_LENGTH = 6;

const otpLengthAttribute = (value: unknown) => {
  const parsed = Math.trunc(numberAttribute(value, DEFAULT_OTP_LENGTH));

  return Number.isFinite(parsed) && parsed >= 1 ? parsed : DEFAULT_OTP_LENGTH;
};

const CHARSET_PATTERNS: Record<'numeric' | 'alphanumeric', RegExp> = {
  numeric: /[0-9]/,
  alphanumeric: /[a-zA-Z0-9]/,
};

/**
 * Headless one-time-code form control: a `value` entered across several cells with paste and
 * auto-advance.
 */
@Directive({
  selector: '[etOtpInput]',
  exportAs: 'etOtpInput',
  host: {
    '(input)': 'handleNativeInput($event)',
    '(focus)': 'isFromNativeControl($event) && handleNativeFocus()',
    '(blur)': 'isFromNativeControl($event) && handleNativeBlur()',
    '(keyup)': 'isFromNativeControl($event) && handleNativeSelectionEvent()',
    '(mouseup)': 'isFromNativeControl($event) && handleNativeSelectionEvent()',
  },
})
export class OtpInputDirective
  extends FieldStateControlDirective
  implements FormValueControl<string>, FormFieldControl
{
  private formField = inject(FORM_FIELD_TOKEN, { optional: true });
  private destroyRef = inject(DestroyRef);

  public value = model('');
  public touched = model(false);
  public disabled = input(false, { transform: booleanAttribute });
  public readonly = input(false, { transform: booleanAttribute });
  public invalid = input(false, { transform: booleanAttribute });
  public errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
  public required = input(false, { transform: booleanAttribute });
  public name = input('');

  /** Number of characters/segments. Anything below 1 or unparseable falls back to 6. */
  public length = input(DEFAULT_OTP_LENGTH, { transform: otpLengthAttribute });
  /** Which characters are accepted - anything else is stripped (also from pastes). */
  public charset = input<OtpInputCharset>('numeric');
  /** Renders dots instead of the typed characters (PIN entry). */
  public masked = input(false, { transform: booleanAttribute });
  public touch = outputFromObservable(controlTouches(this.touched));

  /** Emits once each time the value reaches the full length. */
  public complete = output<string>();

  public shouldDisplayError = computed(() => this.touched() && this.invalid());
  private text = computed(() => this.value() ?? '');

  public hasValue = computed(() => this.text().length > 0);

  public describedBy = signal<string | null>(null);
  public controlType = signal(FORM_FIELD_CONTROL_TYPES.OTP_INPUT);
  public focused = signal(false);
  public showsCaret = computed(() => this.focused() && !this.readonly());

  /**
   * The native input this directive controls. Auto-initialized when the directive sits on
   * an `<input>` (headless usage); otherwise set by the hosting component (`et-otp-input`).
   */
  public nativeControl = signal<HTMLInputElement | null>(null);

  public inputMode = computed(() => (this.charset() === 'numeric' ? 'numeric' : 'text'));

  /** The native `type` the input carries - `password` while `masked`, so the value is not read aloud. */
  public nativeType = computed(() => (this.masked() ? 'password' : 'text'));

  /** The character each segment displays (`null` for empty slots). */
  public segmentChars = computed(() => {
    const value = this.text();
    const masked = this.masked();

    return Array.from({ length: this.length() }, (_, index) => {
      const char = value[index];

      return char === undefined ? null : masked ? '•' : char;
    });
  });

  /** The segment the synthetic caret sits on while focused - the next empty slot, or the last one when full. */
  public caretIndex = computed(() => Math.min(this.text().length, this.length() - 1));

  private charPattern = computed(() => {
    const charset = this.charset();

    if (typeof charset === 'string') {
      return CHARSET_PATTERNS[charset];
    }

    // `test` on a global/sticky regex advances its `lastIndex`, so the per-character scan in
    // `sanitize` would alternate true/false - strip both flags off a consumer's charset
    return charset.global || charset.sticky ? new RegExp(charset.source, charset.flags.replace(/[gy]/g, '')) : charset;
  });

  private completedValue: string | null = null;
  private lastSeenValue: string | null = null;

  constructor() {
    super();

    this.formField?.registerControl(this);
    this.destroyRef.onDestroy(() => this.formField?.unregisterControl(this));

    // the segments follow `length`/`charset`, an already committed value does not - so
    // re-sanitize it here, and emit `complete` from the value rather than from the `input`
    // handler, which never sees a programmatic write
    effect(() => {
      const raw = this.text();
      const sanitized = this.sanitize(raw);
      const isComplete = sanitized.length === this.length();

      untracked(() => {
        const written = raw !== this.lastSeenValue;

        this.lastSeenValue = sanitized;

        if (sanitized !== raw) {
          this.value.set(sanitized);
        }

        if (!isComplete) {
          this.completedValue = null;

          return;
        }

        if (sanitized !== this.completedValue) {
          this.completedValue = sanitized;

          if (written) this.complete.emit(sanitized);
        }
      });
    });

    const nativeFormResets = signalNativeFormResets(this.nativeControl);

    effect(() => {
      if (nativeFormResets() === 0) return;

      untracked(() => {
        const element = this.nativeControl();

        this.resetUnboundControl(element, (text) => this.value.set(text));

        if (element) element.value = this.text();
      });
    });

    const hostRef = inject<ElementRef<HTMLElement | null>>(ElementRef);
    const hostElement = hostRef.nativeElement;

    if (hostElement?.tagName === 'INPUT') {
      this.nativeControl.set(hostElement as HTMLInputElement);
      this.mirrorOntoNativeHost(hostElement as HTMLInputElement);
    }
  }

  public activate() {
    this.focus({ preventScroll: true });
  }

  public focus(options?: FocusOptions) {
    if (this.disabled()) {
      return;
    }

    this.nativeControl()?.focus(options);
  }

  /** Strips characters outside the charset and truncates to `length` - pastes included. */
  public sanitize(raw: string) {
    const pattern = this.charPattern();

    return Array.from(raw)
      .filter((char) => pattern.test(char))
      .join('')
      .slice(0, this.length());
  }

  protected isFromNativeControl(event: Event) {
    return event.target === this.nativeControl();
  }

  /** @internal Wired to the native input's `input` event. */
  public handleNativeInput(event: Event) {
    const element = this.nativeControl();

    if (!element) {
      // Before the first render `length` and `charset` hold their defaults; sanitizing here would cut valid text.
      this.value.set((event.target as HTMLInputElement).value);

      return;
    }

    if (event.target !== element) return;

    const sanitized = this.sanitize(element.value);

    // normalize the element (rejected characters must not linger) and pin the caret to the
    // end - editing is append/delete-at-end only, which keeps segment display and caret in
    // lockstep without tracking native selection over invisible text
    if (element.value !== sanitized) {
      element.value = sanitized;
    }

    element.setSelectionRange(sanitized.length, sanitized.length);
    this.value.set(sanitized);
  }

  /** @internal */
  public handleNativeFocus() {
    this.focused.set(true);

    const element = this.nativeControl();

    element?.setSelectionRange(element.value.length, element.value.length);
  }

  /** @internal */
  public handleNativeBlur() {
    this.focused.set(false);
    this.touched.set(true);
  }

  /** @internal Keeps the caret at the end - arrow/Home keys would detach it from the segment display. */
  public handleNativeSelectionEvent() {
    const element = this.nativeControl();

    if (!element || this.focused() === false) {
      return;
    }

    const end = element.value.length;

    if (element.selectionStart !== end || element.selectionEnd !== end) {
      element.setSelectionRange(end, end);
    }
  }

  private mirrorOntoNativeHost(element: HTMLInputElement) {
    const renderer = injectRenderer();
    const staticDescribedBy = element.getAttribute('aria-describedby');

    renderer.setAttributes(element, {
      autocomplete: element.getAttribute('autocomplete') ?? 'one-time-code',
      autocapitalize: element.getAttribute('autocapitalize') ?? 'off',
      spellcheck: element.getAttribute('spellcheck') ?? 'false',
    });

    effect(() => {
      const value = this.text();

      if (element.value !== value) renderer.setProperty(element, 'value', value);
    });

    effect(() =>
      renderer.setProperties(element, {
        type: this.nativeType(),
        disabled: this.disabled(),
        readOnly: this.readonly(),
        required: this.required(),
      }),
    );

    effect(() =>
      renderer.setAttributes(element, {
        inputmode: this.inputMode(),
        name: this.name() || null,
        'aria-label': this.ariaLabel() || null,
        'aria-labelledby': this.labelId() || null,
        'aria-invalid': this.shouldDisplayError() ? 'true' : null,
        'aria-describedby': [staticDescribedBy, this.describedBy()].filter(Boolean).join(' ') || null,
      }),
    );
  }
}
