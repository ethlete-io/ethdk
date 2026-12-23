import { InjectionToken, Signal } from '@angular/core';
import { PartRecord } from '../app/studio-bridge';

export { SheetTriggerDirective } from '../app/sheet-trigger.directive';
export { AssetUrlPipe, injectStudioAssets } from './design-assets';
export { StudioIconComponent, StudioLogoComponent } from './design-brand';
export { injectStudioData, injectStudioFrame, injectStudioRows } from './design-data';
export { StudioMediaComponent } from './design-media';

/** The product's part records the canvas site provides. */
export const STUDIO_PARTS = new InjectionToken<Signal<readonly PartRecord[]>>('STUDIO_PARTS');
