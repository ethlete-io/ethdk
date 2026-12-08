import {
  DestroyRef,
  Directive,
  ElementRef,
  Signal,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
  output,
  Renderer2,
  signal,
} from '@angular/core';
import { optionalBooleanAttribute, RuntimeError } from '@ethlete/core';
import { MENU_ERROR_CODES } from '../menu-errors';
import { MenuTriggerDirective } from './menu-trigger.directive';
import { MenuDirective } from './menu.directive';

export type MenuItemActivationSource = 'pointer' | 'keyboard-enter' | 'keyboard-space';

export type MenuItemActivationEvent = {
  source: MenuItemActivationSource;
};

/**
 * Headless menu item: keyboard navigation, `disabled` and `loading` state, an `activate` output,
 * and closing the menu on activation unless `closeOnActivate` is off.
 */
@Directive({
  selector: '[etMenuItem]',
  exportAs: 'etMenuItem',
  host: {
    '[attr.role]': 'role()',
    '[attr.tabindex]': 'tabIndex()',
    '[attr.aria-disabled]': 'isDisabled() || loading() || null',
    '[attr.aria-busy]': 'loading() || null',
    '[attr.data-loading]': 'loading() || null',
    '[attr.data-active]': 'isActive() || null',
    '[attr.data-active-source]': 'activeSource()',
    '[attr.data-highlight-held]': 'isHighlightHeld() || null',
    '(click)': 'handleClick($event)',
    '(keydown)': 'handleKeydown($event)',
    '(mousedown)': 'handleMousedown($event)',
    '(pointermove)': 'handlePointerMove($event)',
    '(pointerleave)': 'handlePointerLeave()',
    '(focus)': 'handleFocus()',
  },
})
export class MenuItemDirective {
  private nearestMenu = inject(MenuDirective, { optional: true });
  private sameElementTrigger = inject(MenuTriggerDirective, { self: true, optional: true });
  public elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private destroyRef = inject(DestroyRef);

  public disabled = input(false, { transform: booleanAttribute });
  /**
   * Shows a spinner and blocks activation while async work started by this item runs. Unlike `disabled`,
   * the item stays reachable with the arrow keys.
   */
  public loading = input(false, { transform: booleanAttribute });
  public closeOnActivate = input<boolean | undefined, unknown>(undefined, { transform: optionalBooleanAttribute });
  public activate = output<MenuItemActivationEvent>();

  /** @internal The menu whose item list this item belongs to. */
  public owner: MenuDirective | null = null;
  /** @internal The submenu this item opens when it doubles as a submenu trigger. */
  public submenu: MenuDirective | null = null;

  /** @internal Role source overriding the default `menuitem`, e.g. with `menuitemradio` or `menuitemcheckbox`. */
  public roleOverride = signal<Signal<string> | null>(null);
  /** @internal Additional disabled state source, e.g. from a composing selection item directive. */
  public disabledOverride = signal<Signal<boolean> | null>(null);
  private defaultCloseOnActivate = true;
  private pendingKeyboardSource: MenuItemActivationSource | null = null;
  private pointerInside = false;

  protected role = computed(() => this.roleOverride()?.() ?? 'menuitem');

  protected isActive = computed(() => this.owner?.activeItem() === this);

  protected activeSource = computed(() => (this.isActive() ? (this.owner?.activeItemSource() ?? null) : null));

  protected isHighlightHeld = computed(() => this.isActive() && !!this.owner?.holdsActiveHighlight());

  /** @internal Combines the item's own `disabled` input with a state pushed in by a composing directive. */
  public isDisabled = computed(() => this.disabled() || (this.disabledOverride()?.() ?? false));

  /** @internal */
  public blocksSubmenu = computed(() => this.isDisabled() || this.loading());

  protected tabIndex = computed(() => {
    const owner = this.owner;

    if (!owner || this.isDisabled()) {
      return -1;
    }

    const active = owner.activeItem();

    if (active && !active.isDisabled()) {
      return active === this ? 0 : -1;
    }

    return owner.enabledItems()[0] === this ? 0 : -1;
  });

  constructor() {
    const nearest = this.nearestMenu;
    const trigger = this.sameElementTrigger;

    // an item that is also a submenu trigger sits inside the nested [etMenu] element,
    // but as a focusable row it belongs to the parent menu's item list
    if (nearest && trigger && trigger.menu === nearest) {
      this.owner = nearest.parent;
      this.submenu = nearest;
      trigger.setHostItem(this);
    } else {
      this.owner = nearest;
    }

    this.owner?.registerItem(this);

    // Must stay a capture listener so it runs before a consumer's template `(click)` on the same element.
    const unlistenClick = inject(Renderer2).listen(
      this.elementRef.nativeElement,
      'click',
      (event: MouseEvent) => this.blockLoadingClick(event),
      { capture: true },
    );

    this.destroyRef.onDestroy(() => {
      unlistenClick();
      this.owner?.unregisterItem(this);
    });

    if (ngDevMode) {
      afterNextRender(() => {
        if (!this.owner) {
          throw new RuntimeError(
            MENU_ERROR_CODES.ITEM_OUTSIDE_MENU,
            '[MenuItemDirective] etMenuItem must be rendered inside the surface of an [etMenu] element. When combined with etMenuTrigger, the [etMenu] element must be nested inside a parent menu.',
            { element: this.elementRef.nativeElement },
          );
        }
      });
    }
  }

  /** @internal Sets whether activation closes the menu tree when the `closeOnActivate` input is not set. */
  public setDefaultCloseOnActivate(value: boolean) {
    this.defaultCloseOnActivate = value;
  }

  /** @internal */
  public focus() {
    const element = this.elementRef.nativeElement;

    element.focus({ preventScroll: true });
    element.scrollIntoView?.({ block: 'nearest' });
  }

  /** @internal Returns the visible label used for typeahead matching. */
  public textContent() {
    return this.elementRef.nativeElement.textContent?.trim() ?? '';
  }

  /** @internal Activates via a synthesized click so consumer (click) handlers fire for keyboard users too. */
  public activateFromKeyboard(source: MenuItemActivationSource) {
    if (this.isDisabled() || this.loading()) {
      return;
    }

    this.pendingKeyboardSource = source;
    this.elementRef.nativeElement.click();
  }

  protected handleClick(event: MouseEvent) {
    const source = this.pendingKeyboardSource ?? 'pointer';

    this.pendingKeyboardSource = null;

    // pointer clicks on submenu trigger items are handled by the trigger itself
    if (this.sameElementTrigger) {
      return;
    }

    if (this.isDisabled()) {
      event.preventDefault();
      event.stopPropagation();

      return;
    }

    this.activate.emit({ source });

    if (this.closeOnActivate() ?? this.defaultCloseOnActivate) {
      this.owner?.closeAll('item');
    }
  }

  protected handleKeydown(event: KeyboardEvent) {
    this.owner?.handleKeydown(event);
  }

  protected handleMousedown(event: MouseEvent) {
    // keeps focus where it is (menu or an outside editor) while still allowing the click
    event.preventDefault();
  }

  // A move rather than pointerenter: scrolling an item under a resting pointer fires pointerenter too, and
  // would pull focus away from the item the arrow keys just reached.
  protected handlePointerMove(event: PointerEvent) {
    if (event.pointerType === 'touch' || (this.pointerInside && !this.keyboardTookOver())) {
      return;
    }

    this.pointerInside = true;
    this.owner?.notifyItemPointerEnter(this);
  }

  protected handlePointerLeave() {
    this.pointerInside = false;
  }

  protected handleFocus() {
    this.owner?.activeItem.set(this);
  }

  private blockLoadingClick(event: MouseEvent) {
    if (!this.loading()) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
  }

  private keyboardTookOver() {
    return this.owner?.activeItemSource() === 'keyboard' && !this.isDisabled();
  }
}
