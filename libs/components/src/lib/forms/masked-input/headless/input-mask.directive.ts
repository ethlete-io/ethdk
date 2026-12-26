import {
  Directive,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { injectHostElement, injectRenderer, RuntimeError } from '@ethlete/core';
import { signalNativeFormResets } from '../../../internals/native-form-reset';
import { MASKED_INPUT_ERROR_CODES } from '../masked-input-errors';
import { INPUT_MASK_HOST } from './input-mask-host';
import { MASK_VALUE_MODES, MaskSpec, MaskValueMode } from './input-mask.types';
import { advanceCaretPastLiterals, applyMaskEdit, caretForRawCount, renderMaskDisplay } from './internals/mask-engine';
import { compilePatternMask, isDigitOnlyPattern } from './internals/pattern-mask';

/**
 * Layers input masking onto an existing input control - place it on the same element
 * as `et-input` / `input[etInput]`, or any control providing `INPUT_MASK_HOST`. The
 * native element always shows the masked text; the form value stays raw by default
 * (`maskValueMode`).
 */
@Directive({
  selector: '[etInputMask]',
  exportAs: 'etInputMask',
  host: {
    '(input)': 'handleInput($event)',
    '(compositionstart)': 'handleCompositionStart($event)',
    '(compositionend)': 'handleCompositionEnd($event)',
  },
})
export class InputMaskDirective {
  private host = inject(INPUT_MASK_HOST, { optional: true });
  private hostElement = injectHostElement();
  private renderer = injectRenderer();

  /**
   * The mask: a pattern string (`0` digit, `9` optional digit, `a` letter, `*`
   * alphanumeric, `\` escapes, anything else literal) or a `MaskSpec` object
   * (see `createCurrencyMask` / `createIbanMask` / `createCardMask`). `null`
   * disables the mask entirely - the host's own value-sync stays (or resumes)
   * in charge, so a mask can be applied conditionally.
   */
  public mask = input.required<string | MaskSpec | null>({ alias: 'etInputMask' });

  /** Whether the form value is the raw text (default) or the masked display text. */
  public maskValueMode = input<MaskValueMode>(MASK_VALUE_MODES.RAW);

  /**
   * Renders unfilled slots with this character while the field is focused
   * (e.g. `12-__-____`). Pattern-string masks only.
   */
  public placeholderChar = input<string | null>(null);

  /**
   * `true` between `compositionstart` and `compositionend`. Rewriting `value` +
   * `setSelectionRange` mid-composition - on an intermediate `input` event or in the render-time
   * repaint - cancels the IME candidate window (CJK, dead keys), so both wait until composition ends.
   */
  public composing = signal(false);

  private spec = computed(() => {
    const mask = this.mask();

    if (mask === null) {
      return null;
    }

    return typeof mask === 'string' ? compilePatternMask(mask, { placeholderChar: this.placeholderChar() }) : mask;
  });

  /** The unmasked value, regardless of `maskValueMode` (the value as-is while the mask is `null`). */
  public rawValue = computed(() => {
    const value = this.host?.value() ?? '';

    return this.spec()?.toRaw(value) ?? value;
  });

  /**
   * Whether the raw value fills every required slot - `true`/`false` for pattern masks
   * (`0`/`a`/`*` required, `9` optional), `null` when the mask does not track completeness
   * (the shipped factories, custom specs without `isComplete`, a `null` mask).
   */
  public complete = computed(() => this.spec()?.isComplete?.(this.rawValue()) ?? null);

  private nativeAttributes = computed<Record<string, string>>(() => {
    const mask = this.mask();

    if (!this.spec()) {
      return {};
    }

    return {
      autocorrect: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      ...(typeof mask === 'string' && isDigitOnlyPattern(mask) ? { inputmode: 'numeric' } : {}),
    };
  });

  private appliedAttributes: { element: HTMLInputElement; attributes: Record<string, string> } | null = null;

  /**
   * The raw value as of the last reconciliation - `applyMaskEdit` needs the pre-edit
   * raw to detect edits that only removed formatting. Kept as a plain field (not the
   * model) so event-listener ordering can't pollute it.
   */
  private committedRaw = '';

  private paintedMask = false;

  private nativeFormResets = signalNativeFormResets(() => this.host?.nativeControl() ?? null);

  /** Caret produced by the last handled edit - consumed once by the display enforcement. */
  private caret: number | null = null;

  constructor() {
    // we own value-sync (raw/display split) in `handleInput` - stop the base input's native
    // `(input)` handler from also writing the model and clobbering the masked value.
    // Suppression tracks mask presence: a `null` mask leaves (or hands back) native sync
    effect(() => {
      if (this.spec()) {
        this.host?.suppressNativeSync();
      } else {
        this.host?.resumeNativeSync?.();
      }
    });

    if (ngDevMode) {
      afterNextRender(() => {
        if (!this.host) {
          throw new RuntimeError(
            MASKED_INPUT_ERROR_CODES.MASK_OUTSIDE_INPUT,
            'An [etInputMask] must be placed on an input control element (et-input / input[etInput]) or one that provides INPUT_MASK_HOST.',
            { element: this.hostElement },
          );
        }
      });
    }

    // runs after render so a consumer's own attribute (static or bound) is already on the element
    afterRenderEffect(() => {
      this.applyNativeAttributes(this.host?.nativeControl() ?? null, this.nativeAttributes());
    });

    // keep the model in its declared shape - this also normalizes programmatic
    // writes (a form reset with masked text, a consumer setting raw text, …)
    effect(() => {
      const host = this.host;
      const spec = this.spec();

      if (!host || !spec) {
        return;
      }

      // while the host is mixed the raw value is hidden state that must survive untouched -
      // normalizing it would count as a value edit the bulk-edit flow never made
      if (host.mixed?.()) {
        return;
      }

      const value = host.value();
      const raw = spec.toRaw(value);
      const normalized = this.maskValueMode() === MASK_VALUE_MODES.MASKED ? spec.toDisplay(raw) : raw;

      if (normalized !== value) {
        untracked(() => host.value.set(normalized));
      }
    });

    // the element always shows the masked text. This runs after the render because the hosting
    // component's first [value] write puts the model (raw in raw mode) straight into the
    // element - the rewrite happens before paint, so it's invisible.
    afterRenderEffect(() => {
      const host = this.host;
      const element = host?.nativeControl();
      const spec = this.spec();

      this.nativeFormResets();

      if (host && element && !spec && this.paintedMask) {
        this.paintedMask = false;
        element.value = host.value();
      }

      if (!host || !element || !spec || this.composing()) {
        return;
      }

      this.paintedMask = true;

      // a mixed host renders empty with its mixed label as placeholder - repainting the masked
      // raw value here would leak the hidden value into the DOM. The next edit starts from an
      // empty committed raw, so the first typed content replaces the hidden value outright.
      if (host.mixed?.()) {
        this.committedRaw = '';

        if (element.value) element.value = '';

        return;
      }

      const raw = this.rawValue();
      const focused = host.focused();
      const display = renderMaskDisplay({ spec, raw, guide: focused });

      this.committedRaw = raw;

      if (element.value !== display) {
        element.value = display;

        if (focused) {
          const caret =
            this.caret ??
            advanceCaretPastLiterals({ spec, display, caret: caretForRawCount({ spec, display, count: raw.length }) });

          element.setSelectionRange(caret, caret);
        }
      }

      this.caret = null;
    });
  }

  protected handleInput(event: Event) {
    if (event.target !== this.host?.nativeControl()) {
      return;
    }

    // an IME is mid-composition - reconcile once it settles (`compositionend`), not on every
    // intermediate `input`, or the candidate window is torn down on the first keystroke
    if (this.composing() || (event as InputEvent).isComposing) {
      return;
    }

    this.reconcile((event as InputEvent).inputType);
  }

  protected handleCompositionStart(event: CompositionEvent) {
    if (event.target !== this.host?.nativeControl()) {
      return;
    }

    this.composing.set(true);
  }

  protected handleCompositionEnd(event: CompositionEvent) {
    if (event.target !== this.host?.nativeControl()) {
      return;
    }

    this.composing.set(false);

    // `compositionend` carries the committed text; reconcile it now that the IME is done
    this.reconcile((event as unknown as InputEvent).inputType);
  }

  private applyNativeAttributes(element: HTMLInputElement | null, wanted: Record<string, string>) {
    const previous = this.appliedAttributes;
    const kept: Record<string, string> = {};

    if (previous) {
      for (const [name, value] of Object.entries(previous.attributes)) {
        const stillOurs = previous.element.getAttribute(name) === value;

        if (stillOurs && previous.element === element && wanted[name] === value) {
          kept[name] = value;
        } else if (stillOurs) {
          this.renderer.removeAttribute(previous.element, name);
        }
      }
    }

    if (element) {
      for (const [name, value] of Object.entries(wanted)) {
        if (!(name in kept) && !element.hasAttribute(name)) {
          this.renderer.setAttribute(element, name, value);
          kept[name] = value;
        }
      }
    }

    this.appliedAttributes = element && Object.keys(kept).length ? { element, attributes: kept } : null;
  }

  private reconcile(inputType: string | undefined) {
    const host = this.host;
    const element = host?.nativeControl();
    // a `null` mask never reconciles - the host's own native sync is in charge
    const spec = this.spec();

    if (!host || !element || !spec) {
      return;
    }

    const result = applyMaskEdit({
      spec,
      previousRaw: this.committedRaw,
      text: element.value,
      caret: element.selectionStart ?? element.value.length,
      inputType,
      // typing implies focus, so the guide display (when available) applies
      guide: true,
    });

    if (host.mixed?.()) {
      // an edit that produced no raw content is an empty commit - it keeps the mixed state
      // (and the hidden raw value); clear the element so no stray literals linger
      if (!result.raw) {
        element.value = '';

        return;
      }

      // typing is the commit: the first raw content replaces the hidden value and resolves mixed
      host.mixed.set(false);
    }

    this.committedRaw = result.raw;
    this.caret = result.caret;
    element.value = result.display;
    element.setSelectionRange(result.caret, result.caret);
    host.value.set(this.maskValueMode() === MASK_VALUE_MODES.MASKED ? spec.toDisplay(result.raw) : result.raw);
  }
}
