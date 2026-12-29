import { angular } from '@oxc-angular/vite';
import tailwindcss from '@tailwindcss/postcss';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot } from 'vite';
import { designComponentIds } from './design-component-ids.mts';
import {
  designComponents,
  designStyles,
  designTailwindOutput,
  designTailwindSources,
  withoutDesignReloads,
} from './design-components.vite.mts';
import { sdkDirectImports } from './sdk-direct-imports.mts';
import { sdkProperties } from './sdk-properties.mts';
import { designPackageAlias, designSourceFence, designTemplateTransform } from './design-source-fence.mts';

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
const port = Number(process.env['STUDIO_V3_PORT'] ?? 4520);

export default defineConfig({
  root,
  css: {
    postcss: {
      plugins: [designStyles(), sdkProperties(`${workspaceRoot}libs/`), tailwindcss(), designTailwindOutput()],
    },
  },
  cacheDir: `${workspaceRoot}node_modules/.vite/studio-v3-${port}`,
  plugins: [
    designSourceFence(),
    ...withoutDesignReloads([
      angular({ tsconfig: `${root}tsconfig.app.json`, workspaceRoot, templateTransform: designTemplateTransform }),
    ]),
    designTailwindSources(),
    designComponentIds(),
    designComponents(),
    sdkDirectImports(`${workspaceRoot}libs/`),
  ],
  resolve: {
    tsconfigPaths: true,
    alias: [...sdkAliases, designPackageAlias],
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
  server: {
    fs: { allow: [searchForWorkspaceRoot(root)] },
    port,
    strictPort: true,
    hmr: { overlay: false },
    ws: { host: '127.0.0.1', ...(port ? { clientPort: port } : {}) },
  },
  build: {
    outDir: `${workspaceRoot}dist/apps/studio-v3`,
    emptyOutDir: true,
    rollupOptions: { input: { main: `${root}index.html`, canvas: `${root}canvas.html` } },
  },
});
