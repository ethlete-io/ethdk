import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const root = mkdtempSync(join(tmpdir(), 'studio-v2-flow17-'));
const project = join(root, 'blank');
const sdk = mkdtempSync(join(tmpdir(), 'studio-v2-flow17-sdk-'));
const shot = process.argv[2];

let server;
let browser;
try {
  mkdirSync(join(project, '.ethlete', 'design'), { recursive: true });
  writeFileSync(join(project, 'package.json'), '{"name":"blank","private":true}\n');
  writeFileSync(join(project, '.ethlete', 'design', 'config.json'), '{"products":[]}\n');
  process.env['STUDIO_V2_PROJECT'] = project;
  process.env['STUDIO_V2_SDK'] = sdk;
  process.env['STUDIO_V2_WATCH'] = 'project';
  server = await createServer({
    configFile: fileURLToPath(new URL('../vite.config.mts', import.meta.url)),
    cacheDir: join(root, 'vite'),
    server: { host: '127.0.0.1', port: 0 },
  });
  await server.listen();
  const base = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'de-DE' });

  await page.goto(base);
  const hint = page.locator('[data-no-products]');
  await hint.waitFor({ timeout: 90_000 });
  if (shot) await page.screenshot({ path: shot });
  const text = (await hint.textContent()).replace(/\s+/gu, ' ');
  assert.match(text, /Noch kein Produkt/u);
  assert.match(text, /Erster Schritt/u);
  console.log('flow-17 ok');
} finally {
  await browser?.close();
  await server?.close();
  rmSync(root, { recursive: true, force: true });
  rmSync(sdk, { recursive: true, force: true });
}
