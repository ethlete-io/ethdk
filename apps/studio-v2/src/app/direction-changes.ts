/// <reference types="vite/client" />
import { DestroyRef, inject } from '@angular/core';

const DIRECTION_CHANGED_EVENT = 'studio:direction-changed';
const lastChanges = new Map<string, number>();

import.meta.hot?.on(DIRECTION_CHANGED_EVENT, ({ folder }: { folder: string }) => lastChanges.set(folder, Date.now()));

/**
 * When the dev server last saw the direction folder of `entry` change in this page, or 0. A sketch created again at
 * the same path reuses the module URL, so an import without it gets the browser's module of the deleted sketch.
 */
export const lastChangeOf = (entry: string) =>
  Math.max(0, ...[...lastChanges].flatMap(([folder, at]) => (entry.startsWith(`${folder}/`) ? [at] : [])));

/** Calls `listener` with the folder of each direction whose files the dev server saw change. */
export const onDirectionChange = (listener: (folder: string) => void) => {
  const hot = import.meta.hot;

  if (!hot) return;

  const handle = ({ folder }: { folder: string }) => listener(folder);

  hot.on(DIRECTION_CHANGED_EVENT, handle);
  inject(DestroyRef).onDestroy(() => hot.off(DIRECTION_CHANGED_EVENT, handle));
};
