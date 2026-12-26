import { claimsPointerAxis } from '../../../internals/pointer-gesture-target';

const CONTROL =
  'button, a[href], input, select, textarea, summary, audio[controls], video[controls], [contenteditable]:not([contenteditable="false"]), [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="radio"], [role="slider"], [role="spinbutton"], [role="textbox"], [role="combobox"], [role="menuitem"], [role="tab"]';

/** Whether a press inside `boundary` belongs to a control of the item and not to the drag. */
export const pressesControl = (event: Event, boundary: HTMLElement) => {
  const target = event.target;

  if (!(target instanceof HTMLElement || target instanceof SVGElement)) return false;

  for (let node: Element | null = target; node && node !== boundary; node = node.parentElement) {
    if (node.matches(CONTROL)) return true;
  }

  let element: Element = target;

  while (!(element instanceof HTMLElement) && element.parentElement) element = element.parentElement;

  if (!(element instanceof HTMLElement)) return false;

  const pressed = element;

  return (['x', 'y'] as const).some((axis) => claimsPointerAxis(pressed, { boundary, axis }));
};
