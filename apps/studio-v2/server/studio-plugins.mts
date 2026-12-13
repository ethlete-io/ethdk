import type { HmrContext, Plugin } from 'vite';
import { drawingSortRoute } from './drawing-sort-route.mts';
import { drawingUtilitiesRoute } from './drawing-utilities.mts';
import { mergedPartUsersRoute } from './merged-part-users-route.mts';
import { partCasesRoute } from './part-cases-route.mts';
import { ownComponentIds } from './own-component-ids.mts';
import { stateTargets } from './click-targets.mts';
import { productAssetsRoute } from './product-assets-route.mts';
import { productFonts } from './product-fonts.mts';
import { productSamples } from './product-samples.mts';
import { productSdkIsolation, projectSdk } from './project-sdk.mts';
import { projectAssets } from './project-assets.mts';
import { sdkCheckoutsRoute } from './sdk-checkouts-route.mts';
import { productCreateRoute } from './product-create-route.mts';
import { designRootOf } from './sketch-actions.mts';
import { sketchPartHosts, sketchStore, withoutDesignReloads } from './sketch-store.mts';
import { viewLogRoute } from './view-log.mts';

export type StudioServerOptions = {
  root: string;
  workspaceRoot: string;
  projectRoot: string;
  sdkRoot: string | null;
};

type HotUpdateHook = Extract<Plugin['handleHotUpdate'], (...args: never[]) => unknown>;

/** Studio's server plugins, loaded per request through Vite's module runner by `studio-server-plugin.mts`. */
export const studioServer = (options: StudioServerOptions) => {
  const { projectRoot, sdkRoot } = options;

  return {
    plugins: [
      projectSdk(options),
      projectAssets(),
      productSamples(projectRoot),
      productFonts(projectRoot),
      drawingUtilitiesRoute(projectRoot),
      sketchPartHosts(projectRoot, sdkRoot),
      sketchStore(projectRoot, sdkRoot),
      sdkCheckoutsRoute(projectRoot, sdkRoot),
      productCreateRoute(projectRoot),
      mergedPartUsersRoute(projectRoot),
      drawingSortRoute(projectRoot),
      partCasesRoute({ project: projectRoot, sdk: sdkRoot }),
      productAssetsRoute({ project: projectRoot, sdk: sdkRoot }),
      viewLogRoute(designRootOf(projectRoot)),
      ownComponentIds(),
      stateTargets(),
    ] satisfies Plugin[],
    isolateProductSdk: productSdkIsolation(options),
    handleHotUpdate(hook: HotUpdateHook, context: unknown, ctx: HmrContext) {
      const [held] = withoutDesignReloads([{ name: 'held', handleHotUpdate: hook }], projectRoot, sdkRoot);

      return (held?.handleHotUpdate as (this: unknown, ctx: HmrContext) => unknown).call(context, ctx);
    },
  };
};
