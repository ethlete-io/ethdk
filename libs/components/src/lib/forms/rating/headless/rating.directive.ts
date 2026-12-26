import {
  DestroyRef,
  Directive,
  ElementRef,
  booleanAttribute,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { outputFromObservable } from '@angular/core/rxjs-interop';
import { FormValueControl, ValidationError } from '@angular/forms/signals';
import { FORM_FIELD_CONTROL_TYPES, FORM_FIELD_TOKEN, FormFieldControl } from '../../form-field/headless';
import { FieldStateControlDirective } from '../../form-field/headless/field-state-control.directive';
import { RatingIconDirective } from './rating-icon.directive';
import { injectFormFieldLabels } from '../../../forms/form-field/form-field-labels';
import { createHiddenDescription } from '../../../internals/hidden-description';
import { controlTouches } from '../../../internals/touch-output';

const PAGE_STEP_MULTIPLIER = 10;

export type RatingIconState = 'full' | 'half' | 'empty';

/**
 * Headless rating form control: a numeric `value` picked on a scale, with a mixed state.
 */
@Directive({
  selector: '[etRating]',
  exportAs: 'etRating',
  host: {
    role: 'slider',
    'aria-orientation': 'horizontal',
    '[attr.tabindex]': 'disabled() ? -1 : 0',
    'aria-valuemin': '0',
    '[attr.aria-valuemax]': 'effectiveMax()',
    // a removed aria-valuenow is the ARIA-sanctioned "indeterminate value" - the valuetext
    // then carries the mixed label so assistive tech announces the bulk-edit state
    '[attr.aria-valuenow]': 'mixed() ? null : (clampedValue() ?? 0)',
    '[attr.aria-valuetext]': 'valueText()',
    '[attr.data-mixed]': 'mixed() || null',
    '[attr.aria-readonly]': 'readonly() || null',
    '[attr.aria-disabled]': 'disabled() || null',
    '[attr.aria-invalid]': 'shouldDisplayError() || null',
    '[attr.aria-label]': 'ariaLabel() || null',
    '[attr.aria-labelledby]': 'labelId() || null',
    '[attr.aria-describedby]': 'ariaDescribedBy()',
    '[attr.data-disabled]': 'disabled() || null',
    '[attr.data-readonly]': 'readonly() || null',
    '(keydown)': 'handleKeydown($event)',
    '(focus)': 'focused.set(true)',
    '(blur)': 'handleBlur()',
    '(pointerleave)': 'clearHover()',
  },
})
export class RatingDirective
  extends FieldStateControlDirective
  implements FormValueControl<number | null>, FormFieldControl
{
  private formFieldLabels = injectFormFieldLabels();

  private formField = inject(FORM_FIELD_TOKEN, { optional: true });
  private destroyRef = inject(DestroyRef);
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);

  public value = model<number | null>(null);
  /** View state for a field whose source values disagree. The raw form value stays untouched. */
  public mixed = model(false);
  /** `aria-valuetext` announced while `mixed` is set. */
  public mixedLabel = input<string | null>(null);
  public touched = model(false);
  public disabled = input(false, { transform: booleanAttribute });
  public readonly = input(false, { transform: booleanAttribute });
  public invalid = input(false, { transform: booleanAttribute });
  public errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
  public required = input(false, { transform: booleanAttribute });
  public name = input('');

  /**
   * Typed `number | undefined` because signal forms reserves `max` on value controls -
   * a schema `max(...)` validator binds straight into this input.
   */
  public max = input<number | undefined>(5);
  public allowHalf = input(false, { transform: booleanAttribute });
  public touch = outputFromObservable(controlTouches(this.touched));

  /** The string in effect: this instance's `mixedLabel`, else `FORM_FIELD_LABELS`. */
  public resolvedMixedLabel = computed(() => this.mixedLabel() ?? this.formFieldLabels().mixed);

  public effectiveMax = computed(() => this.max() ?? 5);

  public step = computed(() => (this.allowHalf() ? 0.5 : 1));

  /** The committed value kept within `0..max` - a lowered `max` leaves the model untouched for its validator to report. */
  public clampedValue = computed(() => {
    const value = this.value();

    return value === null || Number.isNaN(value) ? null : Math.min(Math.max(value, 0), this.effectiveMax());
  });

  /** The value previewed under the pointer, set by the rendered icons. */
  public hoverValue = signal<number | null>(null);

  /**
   * What the icons render: the hover preview wins over the committed value. While mixed,
   * the hidden raw value contributes nothing - no icon fills until the user hovers or commits.
   */
  public displayValue = computed(() => this.hoverValue() ?? (this.mixed() ? 0 : (this.clampedValue() ?? 0)));

  public interactive = computed(() => !this.disabled() && !this.readonly());

  public shouldDisplayError = computed(() => this.touched() && this.invalid());
  public hasValue = computed(() => this.mixed() || this.value() !== null);

  public describedBy = signal<string | null>(null);
  public controlType = signal(FORM_FIELD_CONTROL_TYPES.RATING);
  public focused = signal(false);

  /** @internal */
  public registeredIconTemplate = signal<RatingIconDirective | null>(null);

  protected ariaDescribedBy = createHiddenDescription({
    describedBy: this.describedBy,
    texts: () => [this.required() && this.formFieldLabels().required],
  });

  protected valueText = computed(() => {
    if (this.mixed()) {
      return this.resolvedMixedLabel();
    }

    const value = this.clampedValue();

    const labels = this.formFieldLabels();

    return value === null ? labels.ratingEmpty : labels.ratingValue(value, this.effectiveMax());
  });

  constructor() {
    super();

    this.formField?.registerControl(this);
    this.destroyRef.onDestroy(() => this.formField?.unregisterControl(this));
  }

  public activate() {
    this.focus({ preventScroll: true });
  }

  public focus(options?: FocusOptions) {
    if (this.disabled()) {
      return;
    }

    this.elementRef.nativeElement.focus(options);
  }

  /** The state icon `index` (1-based) renders for a given display value. */
  public iconState(index: number): RatingIconState {
    const display = this.displayValue();

    if (display >= index) {
      return 'full';
    }

    return display >= index - 0.5 ? 'half' : 'empty';
  }

  public setHoverValue(value: number) {
    if (!this.interactive()) {
      return;
    }

    this.hoverValue.set(this.clamp(value));
  }

  public clearHover() {
    this.hoverValue.set(null);
  }

  /** Commits from a pointer interaction - picking the current value again clears the rating. */
  public commitPointer(value: number) {
    if (!this.interactive()) {
      return;
    }

    const clamped = this.clamp(value);

    // while mixed there is no visible current value, so a pick always commits - the
    // clear-by-repick shortcut must never fire against the hidden raw value
    if (this.mixed()) {
      this.commitUserValue(clamped);

      return;
    }

    this.value.set(clamped === this.clampedValue() ? null : clamped);
  }

  protected handleBlur() {
    this.focused.set(false);
    this.touched.set(true);
  }

  protected handleKeydown(event: KeyboardEvent) {
    if (!this.interactive() || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    // while mixed, nothing reads as filled - keyboard steps start from that visible zero
    const current = this.mixed() ? 0 : (this.clampedValue() ?? 0);
    const rtl = getComputedStyle(this.elementRef.nativeElement).direction === 'rtl';
    const key =
      rtl && event.key === 'ArrowLeft' ? 'ArrowRight' : rtl && event.key === 'ArrowRight' ? 'ArrowLeft' : event.key;

    switch (key) {
      case 'ArrowRight':
      case 'ArrowUp': {
        event.preventDefault();
        this.commitUserValue(Math.min(this.effectiveMax(), this.stepFrom(current, 1)));

        return;
      }
      case 'ArrowLeft':
      case 'ArrowDown': {
        event.preventDefault();

        const next = Math.max(0, this.stepFrom(current, -1));

        this.commitUserValue(next === 0 ? null : next);

        return;
      }
      case 'PageUp': {
        event.preventDefault();
        this.commitUserValue(Math.min(this.effectiveMax(), this.stepFrom(current, PAGE_STEP_MULTIPLIER)));

        return;
      }
      case 'PageDown': {
        event.preventDefault();

        const next = Math.max(0, this.stepFrom(current, -PAGE_STEP_MULTIPLIER));

        this.commitUserValue(next === 0 ? null : next);

        return;
      }
      case 'Home': {
        event.preventDefault();
        this.commitUserValue(this.step());

        return;
      }
      case 'End': {
        event.preventDefault();
        this.commitUserValue(this.effectiveMax());

        return;
      }
      // rating's clear affordance - a deliberate act on a focused single-value control,
      // so unlike a multi-select mass-clear it also resolves mixed
      case 'Backspace':
      case 'Delete': {
        event.preventDefault();
        this.commitUserValue(null);

        return;
      }
    }
  }

  /** Writes a user-chosen value with replace semantics - user commits resolve mixed. */
  private commitUserValue(value: number | null) {
    this.mixed.set(false);
    this.value.set(value);
  }

  private stepFrom(current: number, steps: number) {
    const step = this.step();
    const onGrid = steps > 0 ? Math.floor(current / step) : Math.ceil(current / step);

    return (onGrid + steps) * step;
  }

  private clamp(value: number) {
    const step = this.step();
    const snapped = Math.round(value / step) * step;

    return Math.min(this.effectiveMax(), Math.max(step, snapped));
  }
}
