import { inject, InjectionToken, Pipe, PipeTransform, Signal } from '@angular/core';
import { freeAssetPathOf } from '../app/free-page';
import { placeholderSrcOf } from '../app/picture-placeholder';
import { injectStudioData, StudioData } from './design-data';
import { designRefOf, fsUrlOf } from './design-frame-urls';

type Asset = { url: string; state: 'real' | 'placeholder' };
type Placeholder = { label?: string; aspect?: string };
type ResolveAsset = (ref: string | null | undefined, placeholder?: Placeholder) => Asset;

export const STUDIO_ASSETS = new InjectionToken<ResolveAsset>('STUDIO_ASSETS');

const productRootOf = (file: string) => /^(.*?\/\.ethlete\/design\/[^/]+\/)/u.exec(file.replaceAll('\\', '/'))?.[1];

const localRefOf = (ref: string) => {
  try {
    return designRefOf(ref);
  } catch {
    return '';
  }
};

export const studioAssetsOf =
  (file: Signal<string>, urls: Signal<Readonly<Record<string, string>>>): ResolveAsset =>
  (ref, { label = '', aspect } = {}) => {
    const local = localRefOf(ref ?? '');
    const path = freeAssetPathOf(local);
    const root = path && productRootOf(file());
    const assets = urls();
    const url = root
      ? `${assets[path] ?? fsUrlOf(root + path)}${/#.*$/u.exec(local)?.[0] ?? ''}`
      : Object.hasOwn(assets, local) && assets[local];

    return url
      ? { url, state: 'real' }
      : { url: placeholderSrcOf({ id: local || label, aspect }), state: 'placeholder' };
  };

/** Resolves an asset id or product-relative asset path against the live canvas assets. */
export const injectStudioAssets = () => inject(STUDIO_ASSETS);

@Pipe({ name: 'assetUrl', pure: false })
export class AssetUrlPipe implements PipeTransform {
  public transform = assetUrlOf(injectStudioAssets());
}

const assetUrlOf = (resolve: ResolveAsset) => (ref: string | null | undefined, placeholder?: Placeholder) =>
  resolve(ref, placeholder).url;

@Pipe({ name: 'studioMedia', pure: false })
export class StudioMediaPipe implements PipeTransform {
  public transform = injectStudioAssets();
}

const NO_ROWS: StudioData[string] = [];

const studioRowsOf = (data: Signal<StudioData>) => (set: string) => data()[set] ?? NO_ROWS;

@Pipe({ name: 'studioRows', pure: false })
export class StudioRowsPipe implements PipeTransform {
  public transform = studioRowsOf(injectStudioData());
}
