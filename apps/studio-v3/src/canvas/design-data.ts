import { computed, inject, InjectionToken, Signal } from '@angular/core';
import { FrameDevice } from '../app/canvas-layout';
import { DataRow } from '../app/studio-bridge';
import { StudioRow } from './design-sets';

export type StudioData = Readonly<Partial<Record<string, readonly Readonly<DataRow>[]>>>;

type StudioFrame = {
  readonly device: Signal<FrameDevice>;
  readonly width: Signal<number>;
};

export const STUDIO_DATA = new InjectionToken<Signal<StudioData>>('STUDIO_DATA');
export const STUDIO_FRAME = new InjectionToken<StudioFrame>('STUDIO_FRAME');

/** Returns the live data rows of the product, keyed by data set id. */
export const injectStudioData = () => inject(STUDIO_DATA);

/** Returns the live rows of the product's data set `id`; empty while the product has no such set. */
export const injectStudioRows = <TId extends string>(id: TId) => {
  const data = injectStudioData();

  return computed(() => (data()[id] ?? []) as unknown as readonly StudioRow<TId>[]);
};

/** Returns the device and width signals of the frame rendering this design. */
export const injectStudioFrame = () => inject(STUDIO_FRAME);
