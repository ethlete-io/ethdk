import {
  Event,
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
} from '@angular/router';

export const readHistoryIndex = (document: Document) => document.defaultView?.navigation?.currentEntry?.index ?? null;

export const isSettledNavigation = (event: Event) =>
  event instanceof NavigationEnd ||
  event instanceof NavigationSkipped ||
  event instanceof NavigationError ||
  (event instanceof NavigationCancel &&
    event.code !== NavigationCancellationCode.Redirect &&
    event.code !== NavigationCancellationCode.SupersededByNewNavigation);
