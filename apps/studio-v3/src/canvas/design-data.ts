import { computed, ElementRef, inject, InjectionToken, Signal } from '@angular/core';
import { FrameDevice } from '../app/canvas-layout';
import { DataRow } from '../app/studio-state';
import { StudioRow } from './design-sets';

export type StudioData = Readonly<Partial<Record<string, readonly Readonly<DataRow>[]>>>;

type StudioFrame = {
  readonly device: Signal<FrameDevice>;
  readonly width: Signal<number>;
};

export const STUDIO_DATA = new InjectionToken<Signal<StudioData>>('STUDIO_DATA');
/** The data sets a round variant brings along, and the class that reads them: without a `reader` the page itself. */
export const STUDIO_OWN_SETS = new InjectionToken<Signal<{ rows: StudioData; reader: string | null }>>(
  'STUDIO_OWN_SETS',
);
export const STUDIO_FRAME = new InjectionToken<StudioFrame>('STUDIO_FRAME');

/** Returns the live data rows of the product, keyed by data set id. */
export const injectStudioData = () => inject(STUDIO_DATA);

/** Returns the live rows of the data set `id`: a round variant reads its own set first, every other part of its frame the product's; empty while neither exists. */
export const injectStudioRows = <TId extends string>(id: TId) => {
  const data = injectStudioData();
  const ownSets = inject(STUDIO_OWN_SETS);
  const host = inject<ElementRef<HTMLElement>>(ElementRef);
  const reader = host.nativeElement.getAttribute('data-studio-class');
  const rows = computed(() => {
    const own = ownSets();
    const [first, second] = own.reader === reader ? [own.rows, data()] : [data(), own.rows];

    return first[id] ?? second[id];
  });

  return computed(() => (rows() ?? []) as unknown as readonly StudioRow<TId>[]);
};

/** Returns the device and width signals of the frame rendering this design. */
export const injectStudioFrame = () => inject(STUDIO_FRAME);
