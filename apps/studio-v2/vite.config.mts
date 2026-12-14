import { angular } from '@oxc-angular/vite';
import tailwindcss from '@tailwindcss/postcss';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createLogger, defineConfig, searchForWorkspaceRoot } from 'vite';
import { guardOptimizerReloads } from './server/optimizer-reload-guard.mts';
import { studioServerHost } from './server/studio-server-plugin.mts';

const root = fileURLToPath(new URL('.', import.meta.url));
const workspaceRoot = fileURLToPath(new URL('../..', import.meta.url));
const projectRoot = resolve(process.env['STUDIO_V2_PROJECT'] ?? workspaceRoot);
const packageOf = (id: string) => id.split('/').slice(0, 2).join('/');
const projectOwnsSdk = (name: string) =>
  projectRoot !== resolve(workspaceRoot) && existsSync(resolve(projectRoot, 'node_modules', name, 'package.json'));
const basePaths = (
  JSON.parse(readFileSync(`${workspaceRoot}tsconfig.base.json`, 'utf8')) as {
    compilerOptions: { paths: Record<string, string[]> };
  }
).compilerOptions.paths;
const productSdkScanModule = `${root}src/app/product-sdk-scan.ts`;
const sdkScope = { workspaceRoot, projectRoot };
// A static import would make sdk-checkouts.mts a config dependency, and Vite restarts the server when one changes.
const sdkCheckouts = (await import(pathToFileURL(`${root}server/sdk-checkouts.mts`).href)) as {
  sdkRootOf: () => string | null;
};
const sdkRoot = sdkCheckouts.sdkRootOf();
const studio = studioServerHost(`${root}server/studio-plugins.mts`, { root, workspaceRoot, projectRoot, sdkRoot });
const sdkAliases = Object.entries(basePaths)
  .filter(([name]) => name.startsWith('@ethlete/') && !projectOwnsSdk(packageOf(name)))
  .map(([name, [target]]) => ({
    find: new RegExp(`^${name}$`, 'u'),
    replacement: resolve(workspaceRoot, target ?? ''),
  }));
// The scan keys a dependency by its bare id, so once the product's copy of an `@ethlete/*` package is found, the shell's
// imports of that id stop at it and the workspace source behind them (with its dependencies) is never crawled.
const shellSdkEntries = Object.entries(basePaths)
  .filter(([name]) => /^@ethlete\/[^*]+$/u.test(name) && !name.endsWith('/testing') && projectOwnsSdk(packageOf(name)))
  .map(([, [target]]) => resolve(workspaceRoot, target ?? ''));
const port = Number(process.env['STUDIO_V2_PORT'] ?? 4510);
const projectCacheKey = createHash('sha256').update(projectRoot).digest('hex').slice(0, 12);
const watchesProjectOnly = process.env['STUDIO_V2_WATCH'] === 'project';
const watchedRoots = [projectRoot, sdkRoot].filter((path): path is string => path !== null);
const outsideProject = (path: string) =>
  path.startsWith(workspaceRoot) && !watchedRoots.some((watched) => path.startsWith(watched));
// Vite full-reloads the page on any changed tsconfig.json; the server rewrites this editor-only one on every sketch change.
const isEditorTsconfig = (path: string) => /\/\.ethlete\/design\/[^/]+\/tsconfig\.json$/u.test(path);

export default defineConfig({
  root,
  define: { STUDIO_V2_SDK_SCOPE: JSON.stringify(sdkScope) },
  css: { postcss: { plugins: [tailwindcss()] } },
  customLogger: watchesProjectOnly ? guardOptimizerReloads(createLogger()) : undefined,
  cacheDir: `${workspaceRoot}node_modules/.vite/studio-v2-${port}-${projectCacheKey}`,
  plugins: [
    ...studio.plugins,
    studio.withEntryHotUpdates(angular({ tsconfig: `${root}tsconfig.app.json`, workspaceRoot })),
  ],
  environments: studio.environments,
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
          transform: { filter: { id: /\/node_modules\/@ethlete\// }, handler: studio.isolateProductSdk },
        },
      ],
    },
    entries: [
      'index.html',
      productSdkScanModule,
      ...shellSdkEntries,
      `${projectRoot}/.ethlete/design/*/{foundations,components,elements,pages}/*/direction.component.ts`,
      `${projectRoot}/.ethlete/design/*/sketches/*/*/direction.component.ts`,
    ],
  },
  server: {
    fs: { allow: [searchForWorkspaceRoot(root), projectRoot, ...(sdkRoot ? [sdkRoot] : [])] },
    port,
    strictPort: true,
    hmr: { overlay: false },
    watch: { ignored: watchesProjectOnly ? [isEditorTsconfig, outsideProject] : [isEditorTsconfig] },
  },
  build: { outDir: `${workspaceRoot}dist/apps/studio-v2`, emptyOutDir: true },
});
