/** Tag names that are natively interactive - a click on one is the control's own, not the frame's. */
export const INTERACTIVE_TAGS = ['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA'];

/**
 * Whether `element` is (or behaves as) a natively-interactive control.
 */
export const isInteractiveElement = (element: HTMLElement) =>
  INTERACTIVE_TAGS.includes(element.tagName) || element.isContentEditable;

/**
 * Whether a pointer event on `target` belongs to an interactive element between it and `frame` -
 * the element itself or an ancestor, such as an icon inside a suffix button.
 *
 * @internal
 */
export const hitsInteractiveElement = (target: HTMLElement, frame: HTMLElement) => {
  for (let element: HTMLElement | null = target; element && element !== frame; element = element.parentElement) {
    if (isInteractiveElement(element)) {
      return true;
    }
  }

  return false;
};

/**
 * Keeps the focus where it is on a `mousedown` in `panel` that hits no interactive element.
 *
 * @internal
 */
export const keepFocusOnPanelPress = (event: MouseEvent, panel: HTMLElement) => {
  const element = event.composedPath().find((target) => target instanceof HTMLElement);

  if (element && !hitsInteractiveElement(element, panel)) {
    event.preventDefault();
  }
};
