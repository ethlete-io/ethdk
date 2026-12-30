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
export const STUDIO_OWN_SETS = new InjectionToken<
  Signal<{ rows: StudioData; renamed: Readonly<Record<string, string>> | null; reader: string | null }>
>('STUDIO_OWN_SETS');
export const STUDIO_FRAME = new InjectionToken<StudioFrame>('STUDIO_FRAME');

/** Returns the live data rows in the frame, keyed by data set id. */
export const injectStudioData = () => {
  const data = inject(STUDIO_DATA);
  const own = inject(STUDIO_OWN_SETS, { optional: true });

  return computed(() => {
    const frame = own?.();

    return frame?.renamed ? (Object.assign(Object.create(null), data(), frame.rows) as StudioData) : data();
  });
};

/** Returns the live rows of the data set `id`, or an empty list when the set is absent. */
export const injectStudioRows = <TId extends string>(id: TId) => {
  const data = inject(STUDIO_DATA);
  const ownSets = inject(STUDIO_OWN_SETS);
  const host = inject<ElementRef<HTMLElement>>(ElementRef);
  const reader = host.nativeElement.getAttribute('data-studio-class');
  const rows = computed(() => {
    const own = ownSets();
    const renamed =
      own.renamed && own.reader === reader && Object.hasOwn(own.renamed, id) ? own.renamed[id] : undefined;
    const key = renamed ?? id;
    const ownRows = Object.hasOwn(own.rows, key) ? own.rows[key] : undefined;

    return own.renamed === null && own.reader !== reader ? (data()[key] ?? ownRows) : (ownRows ?? data()[key]);
  });

  return computed(() => (rows() ?? []) as unknown as readonly StudioRow<TId>[]);
};

/** Returns the device and width signals of the frame rendering this design. */
export const injectStudioFrame = () => inject(STUDIO_FRAME);
