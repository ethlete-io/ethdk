import { applyHostListeners, injectHostElement } from '@ethlete/core';
import { SortableItemDirective } from '../sortable-item.directive';

/** Sorts by keyboard from the host element while `isActive`. Keys pressed on a control inside it stay with that control. */
export const applySortableKeys = (options: { item: () => SortableItemDirective | null; isActive: () => boolean }) => {
  const source = injectHostElement();

  applyHostListeners({
    keydown: (event) => {
      if (event.target !== source || !options.isActive()) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (!options.item()?.pressKey({ key: event.key, isRepeat: event.repeat, source })) return;

      event.preventDefault();
      event.stopPropagation();
    },
    // Firefox clicks a button on the keyup of Space, whatever happened to the keydown.
    keyup: (event) => {
      if (event.target === source && event.key === ' ' && options.isActive()) event.preventDefault();
    },
    blur: () => options.item()?.leave(source),
  });
};

/** The role for an element that has none, neither its own nor by its tag. */
export const roleForGeneric = (element: HTMLElement, role: string) => {
  const own = element.getAttribute('role');
  const isGeneric = element.tagName === 'DIV' || element.tagName === 'SPAN' || element.tagName.includes('-');

  return own ?? (isGeneric ? role : null);
};
