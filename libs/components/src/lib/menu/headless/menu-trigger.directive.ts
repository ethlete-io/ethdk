import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';
import { RuntimeError, createComponentId } from '@ethlete/core';
import { MENU_ERROR_CODES } from '../menu-errors';
import { MenuItemDirective } from './menu-item.directive';
import { MENU_TRIGGER_ROOT_ALIGNMENT } from './menu-trigger.tokens';
import { MenuDirective } from './menu.directive';

/**
 * Opens its `[etMenu]` on click and gives the host the matching ARIA attributes.
 */
@Directive({
  selector: '[etMenuTrigger]',
  exportAs: 'etMenuTrigger',
  host: {
    'aria-haspopup': 'menu',
    '[attr.aria-expanded]': 'expanded()',
    '[attr.aria-controls]': 'controls()',
    '[attr.data-menu-open]': 'isOpen() || null',
    '(click)': 'handleClick()',
    '(keydown)': 'handleKeydown($event)',
  },
})
export class MenuTriggerDirective {
  /** @internal The menu this trigger opens - for submenu trigger items, that is the submenu. */
  public menu = inject(MenuDirective, { optional: true });
  public elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private destroyRef = inject(DestroyRef);
  private rootAlignment = inject(MENU_TRIGGER_ROOT_ALIGNMENT, { optional: true, self: true });

  /** @internal The same-element menu item this trigger is combined with, if any. Set by the item. */
  public hostItem: MenuItemDirective | null = null;

  constructor() {
    const element = this.elementRef.nativeElement;

    if (!element.id) {
      element.id = createComponentId('et-menu-trigger');
    }

    if (this.rootAlignment) {
      this.menu?.rootAlignment.set(this.rootAlignment);
    }

    this.menu?.registeredTrigger.set(this);

    this.destroyRef.onDestroy(() => {
      this.menu?.unregisterTrigger(this);
    });

    if (ngDevMode) {
      afterNextRender(() => {
        if (!this.menu) {
          throw new RuntimeError(
            MENU_ERROR_CODES.TRIGGER_OUTSIDE_MENU,
            '[MenuTriggerDirective] etMenuTrigger must be placed inside an [etMenu] element.',
            { element: this.elementRef.nativeElement },
          );
        }
      });
    }
  }

  /** @internal */
  public setHostItem(item: MenuItemDirective) {
    this.hostItem = item;
  }

  public isOpen() {
    return this.menu?.open() ?? false;
  }

  protected expanded() {
    return this.menu?.open() ?? null;
  }

  protected controls() {
    if (!this.menu?.open()) {
      return null;
    }

    return this.menu.registeredPanel()?.elementRef.nativeElement.id ?? null;
  }

  protected handleClick() {
    if (this.hostItem?.blocksSubmenu()) {
      return;
    }

    this.menu?.toggle({ source: 'click' });
  }

  protected handleKeydown(event: KeyboardEvent) {
    const menu = this.menu;

    // submenu trigger items are driven by the menu's central keyboard handling
    if (!menu || this.hostItem) {
      return;
    }

    if (menu.open()) {
      switch (event.key) {
        case 'Escape': {
          event.preventDefault();
          menu.closeAll('escape');

          return;
        }
        case 'ArrowDown':
        case 'ArrowUp': {
          event.preventDefault();
          menu.focusEntry(event.key === 'ArrowDown' ? 'first' : 'last');

          return;
        }
      }

      return;
    }

    switch (event.key) {
      case 'Enter':
      case ' ':
      case 'ArrowDown': {
        event.preventDefault();
        menu.show({ source: 'keyboard' });

        return;
      }
      case 'ArrowUp': {
        event.preventDefault();
        menu.show({ source: 'keyboard', focus: 'last' });

        return;
      }
    }
  }
}
