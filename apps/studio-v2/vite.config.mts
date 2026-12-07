import { angular } from '@oxc-angular/vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { sketchStore, withoutDesignReloads } from './server/sketch-store.mts';

const root = fileURLToPath(new URL('.', import.meta.url));
const workspaceRoot = fileURLToPath(new URL('../..', import.meta.url));
const basePaths = (
  JSON.parse(readFileSync(`${workspaceRoot}tsconfig.base.json`, 'utf8')) as {
    compilerOptions: { paths: Record<string, string[]> };
  }
).compilerOptions.paths;
const sdkAliases = Object.entries(basePaths)
  .filter(([name]) => name.startsWith('@ethlete/'))
  .map(([name, [target]]) => ({
    find: new RegExp(`^${name}$`, 'u'),
    replacement: resolve(workspaceRoot, target ?? ''),
  }));
const projectRoot = resolve(process.env['STUDIO_V2_PROJECT'] ?? workspaceRoot);
const port = Number(process.env['STUDIO_V2_PORT'] ?? 4510);

export default defineConfig({
  root,
  cacheDir: `${workspaceRoot}node_modules/.vite/studio-v2-${port}`,
  plugins: [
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
  server: { port, strictPort: true, hmr: { overlay: false } },
  build: { outDir: `${workspaceRoot}dist/apps/studio-v2`, emptyOutDir: true },
});
