import { Binding, DirectiveWithBindings, Injector, StaticProvider, Type, ViewContainerRef } from '@angular/core';
import { OverlayStrategyBreakpoint } from './strategies/overlay-strategy.types';

export type OverlayAutoFocusTarget = 'container' | 'first-heading' | 'first-tabbable';

export type OverlayRole = 'dialog' | 'alertdialog';

export type OverlayMode = 'modal' | 'non-modal';

export type OverlayConfig = {
  viewContainerRef?: ViewContainerRef;
  injector?: Injector;
  id?: string;

  /**
   * The element or event the overlay was opened from. Used as the anchor reference
   * for anchored positioning and as the transform origin for strategy animations.
   * When omitted and strategies are used, falls back to the currently focused element; pass `null`
   * to open without an origin, which centers an anchored strategy.
   */
  origin?: Element | Event | null;

  role?: OverlayRole;
  hasBackdrop?: boolean;
  disableClose?: boolean;

  /**
   * The stacking level the overlay mounts at. Defaults to the nearest `data-et-overlay-layer`
   * ancestor of the origin. Origins inside a PiP window and origins without a declared layer use
   * `DEFAULT_OVERLAY_LAYER`.
   */
  zIndex?: number;

  /**
   * The element the overlay mounts into instead of the document body, e.g. a scaled preview frame.
   * The overlay, its backdrop and sheet or dialog strategies then cover this element instead of the
   * window, and an anchored overlay follows its origin inside it. The element must be positioned or
   * transformed and should not scroll itself. Breakpoints still follow the window, so pass the one
   * strategy that fits the element. Page scroll is not blocked for such an overlay.
   */
  container?: HTMLElement;

  /**
   * Bindings applied to the overlay component, using Angular's native binding API
   * (`inputBinding`, `outputBinding`, `twoWayBinding`).
   */
  bindings?: Binding[];

  /**
   * Directives applied to the overlay component, using Angular's `createComponent` directive API.
   *
   * This is how a consumer extends an overlay the SDK itself defines and opens: the component has no
   * template to place a directive in, so a self-registering feature - a scheduler edit field, a badge
   * adornment - reaches it here instead. Requires `strategies`; without them it throws `ET1211`.
   */
  directives?: (Type<unknown> | DirectiveWithBindings<unknown>)[];

  ariaDescribedBy?: string | null;
  ariaLabelledBy?: string | null;
  ariaLabel?: string | null;
  autoFocus?: OverlayAutoFocusTarget | string | false;
  restoreFocus?: boolean;
  providers?: StaticProvider[];
  hostClass?: string | string[];
  backdropClass?: string | string[];
  panelClass?: string | string[];
  mode?: OverlayMode;
  closeOnOutsidePointer?: boolean | 'except-origin';
  closeOnEscape?: boolean;

  /**
   * Closes the overlay with the source `'navigation'` when an Angular Router navigation to another path
   * starts. A navigation that only changes query params or the fragment keeps it open. Has no effect in an
   * app without `provideRouter()`. A query-param overlay never closes this way - its URL drives it.
   *
   * @default true, or false when `disableClose` is set
   */
  closeOnNavigation?: boolean;

  /**
   * Marks an overlay that never owns the interaction - a tooltip, a hover card, a drag preview.
   * The overlay below a passive one keeps answering Escape, an outside press and the focus trap
   * while it is shown.
   *
   * @default false
   */
  passive?: boolean;

  /**
   * Breakpoint-driven overlay strategies (dialog, sheets, full-screen, …).
   * When set, position, sizing and classes are controlled by the active strategy. Without them the
   * overlay mounts bare: no `directives`, no default animation and no color or surface theme context.
   * Include one entry without a `breakpoint` as the base strategy - an array without one falls back
   * to its smallest entry below every breakpoint it lists.
   */
  strategies?: () => OverlayStrategyBreakpoint[];

  /**
   * Disables the default overlay animations so custom ones can be applied. Requires `strategies`;
   * without them it throws `ET1211`.
   *
   * @default false
   */
  customAnimated?: boolean;
};
