import { signal } from '@angular/core';
import { defineRootProvider, toInjectFn } from '@ethlete/core';

const CANVAS_ZOOM_DEF = /* @__PURE__ */ defineRootProvider(
  () => ({
    shown: signal(1),
    /** The zoom the view drawn unseen will stand at. */
    next: signal(1),
  }),
  { name: 'CanvasZoom' },
);

export const injectCanvasZoom = /* @__PURE__ */ toInjectFn(CANVAS_ZOOM_DEF);
