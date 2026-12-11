import { angular } from '@oxc-angular/vite';
import tailwindcss from '@tailwindcss/postcss';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss, { type AtRule, type Root } from 'postcss';
import { type Plugin, defineConfig } from 'vite';
import { drawingSortRoute } from './server/drawing-sort-route.mts';
import { mergedPartUsersRoute } from './server/merged-part-users-route.mts';
import { partCasesRoute } from './server/part-cases-route.mts';
import { productSdkRoots } from './server/product-sdk-roots.mts';
import { ownComponentIds } from './server/own-component-ids.mts';
import { stateTargets } from './server/click-targets.mts';
import { productAssetsRoute } from './server/product-assets-route.mts';
import { productFonts } from './server/product-fonts.mts';
import { productSamples } from './server/product-samples.mts';
import { projectAssets } from './server/project-assets.mts';
import { sdkCheckoutsRoute } from './server/sdk-checkouts-route.mts';
import { productCreateRoute } from './server/product-create-route.mts';
import { sdkRootOf } from './server/sketch-actions.mts';
import { sketchPartHosts, sketchStore, withoutDesignReloads } from './server/sketch-store.mts';
import { resolvesProductSdk, type SdkScope } from './src/app/sdk-scope.mts';

const root = fileURLToPath(new URL('.', import.meta.url));
const workspaceRoot = fileURLToPath(new URL('../..', import.meta.url));
const projectRoot = resolve(process.env['STUDIO_V2_PROJECT'] ?? workspaceRoot);
const productSdkRootPaths = productSdkRoots(projectRoot);
const packageOf = (id: string) => id.split('/').slice(0, 2).join('/');
const projectOwnsSdk = (name: string) =>
  projectRoot !== resolve(workspaceRoot) && existsSync(resolve(projectRoot, 'node_modules', name, 'package.json'));
const basePaths = (
  JSON.parse(readFileSync(`${workspaceRoot}tsconfig.base.json`, 'utf8')) as {
    compilerOptions: { paths: Record<string, string[]> };
  }
).compilerOptions.paths;
const productSdkModule = `${root}src/app/product-sdk.ts`;
const productSdkScanModule = `${root}src/app/product-sdk-scan.ts`;
const sdkScope: SdkScope = { workspaceRoot, projectRoot };
const workspaceRequire = createRequire(`${workspaceRoot}package.json`);
const importsProductSdk = (importer: string | undefined) => {
  const path = importer?.split('?')[0];

  if (!path) return false;

  return path === productSdkModule || path === productSdkScanModule || resolvesProductSdk(path, sdkScope);
};
/** The product's own `@ethlete/*` serves only its design files (and `product-sdk.ts`); the shell keeps this repo's. */
const projectSdk = (): Plugin => ({
  name: 'studio-v2-project-sdk',
  enforce: 'pre',
  async resolveId(id, importer, options) {
    const name = /^(@ethlete\/[^/]+)(?:\/.*)?$/u.exec(id)?.[1];

    if (!name || !projectOwnsSdk(packageOf(name))) return null;
    if (!importsProductSdk(importer)) {
      const target = basePaths[id]?.[0];

      // A bare id would be served the product's prebundled copy of the same subpath.
      return resolve(workspaceRoot, target ?? workspaceRequire.resolve(id));
    }

    return this.resolve(id, resolve(projectRoot, 'package.json'), { ...options, skipSelf: true });
  },
  transform: { filter: { id: /\/node_modules\/@ethlete\// }, handler: isolateProductSdk },
});
const unscopableAtRules = new Set(['property', 'keyframes', 'font-face', 'counter-style', 'font-feature-values']);
const scopeToCells = (container: Root | AtRule) => {
  const scope = postcss.atRule({ name: 'scope', params: '([data-sk-frame][data-sk-sdk="product"])' });

  for (const node of [...(container.nodes ?? [])]) {
    if (node.type === 'atrule' && node.name === 'layer') {
      if (node.nodes) scopeToCells(node);
    } else if (node.type !== 'atrule' || !unscopableAtRules.has(node.name)) {
      scope.append(node);
    }
  }

  if (scope.nodes?.length) container.append(scope);
};
/**
 * Angular derives a component's id from its metadata and prototype members, so the shell's and the product's copy of one
 * SDK component would share it: NG0912, and the renderer cache serves the product's component the shell's styles.
 */
const PRODUCT_SDK_SALT = "Object.defineProperty(this.prototype, 'ɵetProductSdk', { value: true });";
function isolateProductSdk(code: string, id: string) {
  if (projectRoot === resolve(workspaceRoot) || !productSdkRootPaths.some((path) => id.startsWith(path))) return null;

  let changed = false;
  const scoped = code.replace(/"@layer (?:[^"\\\n]|\\.)*"/gu, (literal) => {
    let css: string;

    try {
      css = JSON.parse(literal) as string;
    } catch {
      return literal;
    }

    const root = postcss.parse(css);

    scopeToCells(root);
    changed = true;

    return JSON.stringify(root.toString());
  });

  const salted = scoped.replace(
    /^([ \t]*)(static ɵcmp = |this\.ɵcmp = )/gmu,
    (_definition, indent: string, member: string) =>
      member.startsWith('static')
        ? `${indent}static { ${PRODUCT_SDK_SALT} }\n${indent}${member}`
        : `${PRODUCT_SDK_SALT}\n${indent}${member}`,
  );

  return changed || salted !== scoped ? { code: salted, map: null } : null;
}
const sdkAliases = Object.entries(basePaths)
  .filter(([name]) => name.startsWith('@ethlete/') && !projectOwnsSdk(packageOf(name)))
  .map(([name, [target]]) => ({
    find: new RegExp(`^${name}$`, 'u'),
    replacement: resolve(workspaceRoot, target ?? ''),
  }));
const port = Number(process.env['STUDIO_V2_PORT'] ?? 4510);
const projectCacheKey = createHash('sha256').update(projectRoot).digest('hex').slice(0, 12);
const watchesProjectOnly = process.env['STUDIO_V2_WATCH'] === 'project';
const sdkRoot = sdkRootOf();
const watchedRoots = [projectRoot, sdkRoot].filter((path): path is string => path !== null);
const outsideProject = (path: string) =>
  path.startsWith(workspaceRoot) && !watchedRoots.some((watched) => path.startsWith(watched));
// Vite full-reloads the page on any changed tsconfig.json; the server rewrites this editor-only one on every sketch change.
const isEditorTsconfig = (path: string) => /\/\.ethlete\/design\/[^/]+\/tsconfig\.json$/u.test(path);

export default defineConfig({
  root,
  define: { STUDIO_V2_SDK_SCOPE: JSON.stringify(sdkScope) },
  css: { postcss: { plugins: [tailwindcss()] } },
  cacheDir: `${workspaceRoot}node_modules/.vite/studio-v2-${port}-${projectCacheKey}`,
  plugins: [
    projectSdk(),
    projectAssets(),
    productSamples(projectRoot),
    productFonts(projectRoot),
    sketchPartHosts(projectRoot, sdkRoot),
    withoutDesignReloads(angular({ tsconfig: `${root}tsconfig.app.json`, workspaceRoot }), projectRoot, sdkRoot),
    sketchStore(projectRoot, sdkRoot),
    sdkCheckoutsRoute(projectRoot, sdkRoot),
    productCreateRoute(projectRoot),
    mergedPartUsersRoute(projectRoot),
    drawingSortRoute(projectRoot),
    partCasesRoute({ project: projectRoot, sdk: sdkRoot }),
    productAssetsRoute({ project: projectRoot, sdk: sdkRoot }),
    ownComponentIds(),
    stateTargets(),
  ],
  resolve: {
    tsconfigPaths: true,
    alias: [
      { find: /^@design-system$/u, replacement: resolve(workspaceRoot, 'libs/studio/design/define-part.ts') },
      ...sdkAliases,
    ],
    dedupe: [
      '@angular/common',
      '@angular/core',
      '@angular/forms',
      '@angular/platform-browser',
      '@angular/router',
      'rxjs',
      'tslib',
    ],
  },
  ssr: { noExternal: [/^@ethlete\/.+\/design\//u] },
  optimizeDeps: {
    rolldownOptions: {
      plugins: [
        {
          // Vite keys the prebundle cache on this name: bump it when isolateProductSdk changes.
          name: 'studio-v2-product-sdk-scope@5',
          transform: { filter: { id: /\/node_modules\/@ethlete\// }, handler: isolateProductSdk },
        },
      ],
    },
    entries: [
      'index.html',
      productSdkScanModule,
      `${projectRoot}/.ethlete/design/*/sketches/*/*/direction.component.ts`,
    ],
  },
  server: {
    port,
    strictPort: true,
    hmr: { overlay: false },
    watch: { ignored: watchesProjectOnly ? [isEditorTsconfig, outsideProject] : [isEditorTsconfig] },
  },
  build: { outDir: `${workspaceRoot}dist/apps/studio-v2`, emptyOutDir: true },
});
