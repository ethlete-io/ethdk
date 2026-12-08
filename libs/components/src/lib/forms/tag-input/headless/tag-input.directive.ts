import { Directive, booleanAttribute, computed, input, model, signal } from '@angular/core';
import { FormValueControl } from '@angular/forms/signals';
import { FORM_FIELD_CONTROL_TYPES } from '../../form-field/headless';
import { TagInputFieldDirective } from './tag-input-field.directive';
import { TextShellControlDirective } from '../../form-field/headless/text-shell-control.directive';

const defaultNormalizeValue = (raw: string) => {
  const trimmed = raw.trim();

  return trimmed.length ? trimmed : null;
};

// a form model can hold `null` for a `string[]` field (a JSON `null` from an API)
const tagsOf = (value: readonly string[] | null | undefined): readonly string[] => value ?? [];

/**
 * Headless tag input: turns typed text into a list of tag values using `separators`, with
 * duplicate and length rules.
 */
@Directive({
  selector: '[etTagInput]',
  exportAs: 'etTagInput',
  host: {
    '[attr.data-disabled]': 'disabled() || null',
    '[attr.data-readonly]': 'readonly() || null',
  },
})
export class TagInputDirective extends TextShellControlDirective implements FormValueControl<string[]> {
  public value = model<string[]>([]);

  /**
   * The bound field's `maxLength()` limit - for an array value that is the maximum number of tags.
   * Signal forms binds it automatically because this input exists, so `<et-counter />` picks the
   * limit up from the schema. Display only: the tag input does not refuse tags past it, so the
   * validator is still the thing that reports the violation.
   */
  public maxLength = input<number | undefined>(undefined);

  /**
   * True while an async validator is in flight for the bound field - bound automatically by signal
   * forms because this input exists. The field shell surfaces it as its busy state.
   */
  public pending = input(false, { transform: booleanAttribute });

  public placeholder = input('');
  public autocomplete = input('off');

  /**
   * What commits the pending text as a tag: multi-character entries are key names
   * (`'Enter'`), single characters commit as soon as they are typed (and split pastes).
   */
  public separators = input<string[]>(['Enter', ',']);
  public allowDuplicates = input(false, { transform: booleanAttribute });
  /** Maps raw text to the stored tag - return `null` to reject. Defaults to trimming. */
  public normalizeValue = input<(raw: string) => string | null>(defaultNormalizeValue);
  /** Maximum number of tags - further adds are ignored. */
  public maxSelection = input<number | undefined>(undefined);

  /** The raw value normalized to the tags the control currently shows. Mixed has no effective tags. */
  public effectiveValues = computed<readonly string[]>(() => (this.mixed() ? [] : tagsOf(this.value())));

  public hasValue = computed(() => this.mixed() || this.effectiveValues().length > 0);

  /** The placeholder the text field currently shows - `mixedLabel` while mixed. */
  public effectivePlaceholder = computed(() => (this.mixed() ? this.resolvedMixedLabel() : this.placeholder()));

  public controlType = signal(FORM_FIELD_CONTROL_TYPES.TAG_INPUT);

  /** @internal */
  public registeredField = signal<TagInputFieldDirective | null>(null);

  public interactive = computed(() => !this.disabled() && !this.readonly());

  /** True once `maxSelection` is reached - further adds are ignored. Mixed counts as no tags. */
  public isFull = computed(() => {
    const maxSelection = this.maxSelection();

    return maxSelection !== undefined && this.effectiveValues().length >= maxSelection;
  });

  /** @internal Single-character separators - they split pastes and commit while typing. */
  public characterSeparators = computed(() => this.separators().filter((separator) => separator.length === 1));
  /** @internal Multi-character separators are key names (e.g. `'Enter'`). */
  public keySeparators = computed(() => this.separators().filter((separator) => separator.length > 1));

  public focusControl(options?: FocusOptions) {
    this.registeredField()?.focus(options);
  }

  /**
   * Normalizes and appends a tag. Returns whether it was added. While mixed, the first
   * added tag REPLACES the hidden raw value (starting a fresh set) and resolves mixed.
   */
  public add(raw: string) {
    if (!this.interactive() || this.isFull()) {
      return false;
    }

    const tag = this.normalizeValue()(raw);

    if (tag === null) {
      return false;
    }

    // while mixed the effective set is empty - duplicates are checked against the fresh
    // set the user is building, never against the hidden raw value
    const current = this.effectiveValues();

    if (!this.allowDuplicates() && current.includes(tag)) {
      return false;
    }

    this.value.set([...current, tag]);
    this.mixed.set(false);

    return true;
  }

  /** Adds several raw values at once (a paste split by separators). */
  public addAll(raws: string[]) {
    for (const raw of raws) {
      this.add(raw);
    }
  }

  public remove(tag: string) {
    if (!this.interactive()) {
      return;
    }

    const index = this.effectiveValues().lastIndexOf(tag);

    if (index !== -1) {
      this.removeAt(index);
    }
  }

  public removeAt(index: number) {
    // while mixed there is no visible chip to delete - a removal (e.g. Backspace on the
    // empty field) must not touch the hidden raw tags of every edited record
    if (!this.interactive() || this.mixed()) {
      return;
    }

    const current = tagsOf(this.value());

    // a no-op removal must not write: `filter` always allocates, so the model would notify with
    // an equal-but-new array and dirty the bound form field on a keystroke that changed nothing
    if (index < 0 || index >= current.length) {
      return;
    }

    this.value.set(current.filter((_, candidate) => candidate !== index));
  }

  public removeLast() {
    this.removeAt(this.effectiveValues().length - 1);
  }
}
