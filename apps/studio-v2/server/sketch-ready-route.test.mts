import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createServer } from 'vite';
import { designRootOf, sketchDirOf } from './sketch-actions.mts';
import { sketchStore } from './sketch-store.mts';

test('POST /api/ready of an SDK sketch checks tokens against the theme CSS of the asking project', async (context) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-ready-route-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const projectRoot = join(root, 'project');
  const sdkRoot = join(root, 'sdk');
  const themeDir = join(projectRoot, 'node_modules', '@ethlete', 'core', 'design');
  mkdirSync(themeDir, { recursive: true });
  writeFileSync(join(themeDir, 'package.json'), '{"type":"module"}');
  writeFileSync(
    join(themeDir, 'theme-css.js'),
    `export const themeCss = () => ':root { --et-surface-background-solid: red; }';`,
  );

  const part = join(designRootOf(projectRoot), 'tomflix', 'foundations', 'colors');
  mkdirSync(part, { recursive: true });
  writeFileSync(join(part, 'direction.component.ts'), 'export const themes = { colorThemes: [] };');
  writeFileSync(
    join(designRootOf(projectRoot), 'tomflix', 'merged.json'),
    JSON.stringify({ 'foundations/colors': { variant: 'a' } }),
  );

  const sketchDir = sketchDirOf(designRootOf(sdkRoot), 'sdk', 'button');
  mkdirSync(join(sketchDir, 'a'), { recursive: true });
  writeFileSync(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({
      target: 'components/button',
      sdkFor: { project: projectRoot, product: 'tomflix' },
      rounds: [{ directions: ['a'] }],
      status: 'in progress',
    }),
  );
  writeFileSync(
    join(sketchDir, 'a', 'direction.component.ts'),
    'export const chip = { styles: `.chip { background: var(--et-surface-background-solid); }` };',
  );

  const server = await createServer({
    root: projectRoot,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
    plugins: [sketchStore(projectRoot, sdkRoot)],
  });
  context.after(() => server.close());

  const http = createHttpServer(server.middlewares);
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  context.after(() => http.close());
  const { port } = http.address() as AddressInfo;

  const response = await fetch(`http://127.0.0.1:${port}/api/ready`, {
    method: 'POST',
    body: JSON.stringify({ product: 'sdk', sketch: 'button' }),
  });

  assert.equal(response.status, 200, await response.text());
});
