import { NgZone, ɵINTERNAL_APPLICATION_ERROR_HANDLER as INTERNAL_APPLICATION_ERROR_HANDLER } from '@angular/core';

/**
 * Hands `fail` what the design code of one frame throws in an event or while an update draws it anew. Its stack cannot
 * name the frame when several place the same component. Angular draws an update (`recreateLView`) in the zone it finds
 * from the frame's own injector, and stops at the first throw: caught here, the other frames still get the update.
 */
export const provideFrameErrors = (zone: NgZone, fail: (error: unknown) => void) => [
  { provide: INTERNAL_APPLICATION_ERROR_HANDLER, useValue: fail },
  {
    provide: NgZone,
    useValue: Object.create(zone, {
      run: {
        value: (...args: Parameters<NgZone['run']>) => {
          try {
            return zone.run(...args);
          } catch (error) {
            return fail(error);
          }
        },
      },
    }),
  },
];
