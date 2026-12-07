import { angular } from '@oxc-angular/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const workspaceRoot = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  root,
  plugins: [angular({ tsconfig: `${root}tsconfig.app.json`, workspaceRoot })],
  resolve: { tsconfigPaths: true },
  server: { port: 4510, strictPort: true },
  build: { outDir: `${workspaceRoot}dist/apps/studio-v2`, emptyOutDir: true },
});
