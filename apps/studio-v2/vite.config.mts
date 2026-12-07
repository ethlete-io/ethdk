import { angular } from '@oxc-angular/vite';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Plugin, defineConfig } from 'vite';
import { projectAssets } from './server/project-assets.mts';
import { sketchStore, withoutDesignReloads } from './server/sketch-store.mts';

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
const productSdkModule = `${root}src/app/product-sdk.ts`;
const importsProductSdk = (importer: string | undefined) => {
  const path = importer?.split('?')[0];

  if (!path) return false;

  return path === productSdkModule || !path.startsWith(workspaceRoot) || path.startsWith(`${projectRoot}/`);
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

      return target ? resolve(workspaceRoot, target) : null;
    }

    return this.resolve(id, resolve(projectRoot, 'package.json'), { ...options, skipSelf: true });
  },
});
const sdkAliases = Object.entries(basePaths)
  .filter(([name]) => name.startsWith('@ethlete/') && !projectOwnsSdk(packageOf(name)))
  .map(([name, [target]]) => ({
    find: new RegExp(`^${name}$`, 'u'),
    replacement: resolve(workspaceRoot, target ?? ''),
  }));
const port = Number(process.env['STUDIO_V2_PORT'] ?? 4510);
const watchesProjectOnly = process.env['STUDIO_V2_WATCH'] === 'project';
const outsideProject = (path: string) => path.startsWith(workspaceRoot) && !path.startsWith(projectRoot);

export default defineConfig({
  root,
  cacheDir: `${workspaceRoot}node_modules/.vite/studio-v2-${port}`,
  plugins: [
    projectSdk(),
    projectAssets(),
    withoutDesignReloads(angular({ tsconfig: `${root}tsconfig.app.json`, workspaceRoot }), projectRoot),
    sketchStore(projectRoot),
  ],
  resolve: {
    tsconfigPaths: true,
    alias: sdkAliases,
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
  optimizeDeps: {
    entries: ['index.html', `${projectRoot}/.ethlete/design/*/sketches/*/*/direction.component.ts`],
  },
  server: {
    port,
    strictPort: true,
    hmr: { overlay: false },
    watch: watchesProjectOnly ? { ignored: [outsideProject] } : undefined,
  },
  build: { outDir: `${workspaceRoot}dist/apps/studio-v2`, emptyOutDir: true },
});
