/// <reference types="vite/client" />
import { DestroyRef, inject } from '@angular/core';

const DIRECTION_CHANGED_EVENT = 'studio:direction-changed';

/** Calls `listener` with the folder of each direction whose files the dev server saw change. */
export const onDirectionChange = (listener: (folder: string) => void) => {
  const hot = import.meta.hot;

  if (!hot) return;

  const handle = ({ folder }: { folder: string }) => listener(folder);

  hot.on(DIRECTION_CHANGED_EVENT, handle);
  inject(DestroyRef).onDestroy(() => hot.off(DIRECTION_CHANGED_EVENT, handle));
};
