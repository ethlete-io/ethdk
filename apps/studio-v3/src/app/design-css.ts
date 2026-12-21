import { freeAssetPathsOf, freePageCssOf, freePageWithAssetUrlsOf } from './free-page.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping, which needs a type-only import
import type { FreePageViewport } from './free-page.ts';

/** The product asset path a design stylesheet's `url()` points to, resolved to the url it is served at. Null keeps the url as written. */
export type DesignAssetUrlOf = (assetPath: string) => string | null;

/**
 * A design stylesheet as the canvas frame needs it, whoever wrote it (a component's css file or a stylesheet generated
 * from its templates): width `@media` as `@container studio-free-page` on the frame, `vh`/`vmin`/`vmax` against the frame
 * height (`--studio-vh`), `vw` against the frame width (`--studio-vw`), height, ratio and orientation features as `--studio-device` style queries,
 * `:root`/`html`/`body` as `:host`, product `assets/` urls through `assetUrlOf`. Scoping stays with Angular.
 */
export type DesignCssOptions = {
  devices: Readonly<Record<string, FreePageViewport>>;
  assetUrlOf?: DesignAssetUrlOf;
  /** A free page's stylesheet: its `*` and bare-tag subjects reach only the page's own elements, never the SDK parts in it. */
  freePage?: boolean;
};

export const designCssOf = (css: string, { devices, assetUrlOf = () => null, freePage = false }: DesignCssOptions) => {
  const urls = Object.fromEntries(
    freeAssetPathsOf({ html: '', css }).flatMap((path) => {
      const url = assetUrlOf(path);

      return url ? [[path, url]] : [];
    }),
  );
  const { css: withAssets } = freePageWithAssetUrlsOf({ html: '', css }, urls);

  return freePageCssOf(withAssets, {
    scope: null,
    ownElements: freePage,
    suffix: 'design',
    viewport: Object.values(devices)[0] as FreePageViewport,
    devices,
  });
};
