import { InjectionToken, Signal } from '@angular/core';

export type ScrollableMaskHoleRef = {
  element: HTMLElement;
  dimensions: Signal<unknown>;
};

export type ScrollableMaskHoles = {
  registerMaskHole: (hole: ScrollableMaskHoleRef) => void;
  unregisterMaskHole: (hole: ScrollableMaskHoleRef) => void;
};

export const SCROLLABLE_MASK_HOLES = new InjectionToken<ScrollableMaskHoles>('SCROLLABLE_MASK_HOLES');
