import { computed, inject, InjectionToken, Pipe, PipeTransform, Signal, signal } from '@angular/core';
import { FreePart, freePartOf } from '../app/free-part';
import { frameBoxOf } from '../app/sheet-trigger.directive';
import { PartRecord } from '../app/studio-bridge';

export { SheetTriggerDirective } from '../app/sheet-trigger.directive';
export { AssetUrlPipe, injectStudioAssets, StudioRowsPipe } from './design-assets';
export { StudioIconComponent, StudioLogoComponent } from './design-brand';
export { injectStudioData, injectStudioFrame, injectStudioRows } from './design-data';
export { StudioMediaComponent } from './design-media';

/** The product's part records a design component's `studioPart` pipe reads, provided by the canvas site that mounts it. */
export const STUDIO_PARTS = new InjectionToken<Signal<readonly PartRecord[]>>('STUDIO_PARTS');

const partLookupOf = (parts: Signal<readonly PartRecord[]>) => {
  const byRef = new Map<string, Signal<FreePart>>();

  return (ref: string): FreePart => {
    let part = byRef.get(ref);
    if (!part) {
      part = computed(() => freePartOf(parts(), ref));
      byRef.set(ref, part);
    }

    return part();
  };
};

/** `'ref' | studioPart`: the inputs and style of the product part `ref`, live from the provided part records. */
@Pipe({ name: 'studioPart', pure: false })
export class StudioPartPipe implements PipeTransform {
  public transform = partLookupOf(inject(STUDIO_PARTS, { optional: true }) ?? signal<readonly PartRecord[]>([]));
}

/** `element | studioFrameBox`: the canvas frame box `element` sits in, the container an overlay opens inside. */
@Pipe({ name: 'studioFrameBox', pure: false })
export class StudioFrameBoxPipe implements PipeTransform {
  public transform = frameBoxOf;
}
