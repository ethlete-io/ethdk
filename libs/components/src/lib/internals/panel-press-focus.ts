import { isInteractiveElement } from '../forms/form-field/headless/interactive-element';

const takesFocusOnPress = (element: HTMLElement) =>
  isInteractiveElement(element) || element.tabIndex >= 0 || element.hasAttribute('tabindex');

export const keepFocusOnPanelPress = (event: MouseEvent, panel: HTMLElement) => {
  const path = event.composedPath();
  const hitsFocusable = path
    .slice(0, path.indexOf(panel))
    .some((target) => target instanceof HTMLElement && takesFocusOnPress(target));

  if (!hitsFocusable) event.preventDefault();
};
