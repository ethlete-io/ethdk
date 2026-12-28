import { FieldTree, FormFieldBinding } from '@angular/forms/signals';
import { focusElement, getFocusableElements, isFocusable, matchesReducedMotion } from '@ethlete/core';
import { tap, timer } from 'rxjs';
import { FORM_FIELD_TOKEN } from '../form-field/headless';

export type FocusFirstInvalidFieldOptions = {
  /** Where the field lands in its scroll container. @default 'center' */
  block?: ScrollLogicalPosition;
  /** @default 'smooth', or 'auto' when the user asked for reduced motion */
  behavior?: ScrollBehavior;
  /** Whether to move focus into the field's control. @default true */
  focus?: boolean;
};

const isRendered = (element: HTMLElement) => element.isConnected && element.getClientRects().length > 0;

const firstRenderedInvalidBinding = <T>(field: FieldTree<T>) => {
  let first: FormFieldBinding | null = null;

  for (const error of field().errorSummary()) {
    for (const binding of error.fieldTree().formFieldBindings()) {
      if (!isRendered(binding.element)) {
        continue;
      }

      const precedesFirst =
        !!first && (first.element.compareDocumentPosition(binding.element) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;

      if (!first || precedesFirst) {
        first = binding;
      }
    }
  }

  return first;
};

const SCROLL_ANCHORING_PAUSE_MS = 1000;

// WebKit's scroll anchoring stops a running smooth scroll when content in view moves, and the error
// messages of an invalid submit grow in during exactly that scroll.
const pauseScrollAnchoring = (element: HTMLElement) => {
  for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
    const { style } = ancestor;
    const previous = style.overflowAnchor;

    if (ancestor.scrollHeight <= ancestor.clientHeight || previous === 'none') {
      continue;
    }

    style.overflowAnchor = 'none';
    timer(SCROLL_ANCHORING_PAUSE_MS)
      .pipe(tap(() => (style.overflowAnchor = previous)))
      .subscribe();
  }
};

/**
 * Scrolls the first invalid field of `field` into view and focuses its control - what an invalid
 * submit attempt should do, now that a submit button stays enabled while the form is invalid.
 *
 * "First" is the first field in DOM order, not in field-tree order, and fields that are not
 * currently rendered (a collapsed section, another wizard step) are skipped - so the user lands on
 * an error they can see and fix.
 *
 * `[etForm]` calls this on every failed submit. Call it directly from a hand-written submit handler
 * or a `submission.onInvalid` hook.
 *
 * @returns Whether a field was found. `false` means no rendered field owns any of the form's errors -
 *   a form-level error, for instance.
 */
export const focusFirstInvalidField = <T>(field: FieldTree<T>, options?: FocusFirstInvalidFieldOptions) => {
  const binding = firstRenderedInvalidBinding(field);

  if (!binding) {
    return false;
  }

  const element = binding.element;
  const ownerDocument = element.ownerDocument;
  const fieldShell = binding.injector.get(FORM_FIELD_TOKEN, null);

  const target = fieldShell?.element ?? element;

  pauseScrollAnchoring(target);
  target.scrollIntoView({
    block: options?.block ?? 'center',
    inline: 'nearest',
    behavior: options?.behavior ?? (matchesReducedMotion(element) ? 'auto' : 'smooth'),
  });

  if (options?.focus !== false) {
    const activeBefore = ownerDocument.activeElement;

    binding.focus({ preventScroll: true });

    // Angular falls back to focusing the `[formField]` element itself for a control that implements
    // no `focus()` - a no-op on a wrapper like `<et-input>`. Nothing moved and nothing was already
    // focused inside, so go looking for the focusable descendant ourselves.
    if (ownerDocument.activeElement === activeBefore && !element.contains(ownerDocument.activeElement)) {
      focusElement(
        isFocusable(element, ownerDocument) ? element : (getFocusableElements(element, ownerDocument)[0] ?? null),
      );
    }
  }

  return true;
};
