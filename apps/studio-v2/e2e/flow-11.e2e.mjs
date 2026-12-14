import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import { designRootOf } from '../server/sketch-actions.mts';

const root = mkdtempSync(join(tmpdir(), 'studio-v2-flow11-'));
const project = join(root, 'consumer');
const sdk = mkdtempSync(fileURLToPath(new URL('../../../.studio-v2-flow11-sdk-', import.meta.url)));
const product = 'tomflix';
const surface = 'dark-elevated';
const realSdkDesign = fileURLToPath(new URL('../../../.ethlete/design/sdk', import.meta.url));
const SKIPPED_SDK_ENTRIES = new Set(['sketches', 'comments', 'tsconfig.json']);

const write = (dir, file, value) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, file), typeof value === 'string' ? value : JSON.stringify(value));
};

let server;
let browser;
try {
  write(project, 'package.json', { name: 'flow-11-consumer', private: true });
  write(designRootOf(project), 'config.json', {
    products: { [product]: { base: '@ethlete/components', themes: { surface: [surface], color: [] } } },
  });
  write(join(designRootOf(project), product), 'merged.json', {});
  cpSync(realSdkDesign, join(designRootOf(sdk), 'sdk'), {
    recursive: true,
    filter: (path) => !SKIPPED_SDK_ENTRIES.has(relative(realSdkDesign, path).split(sep)[0] ?? ''),
  });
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
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: 'de-DE' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));

  await page.goto(`${base}?surface=${surface}`);
  const parts = page.locator('nav button[data-product="sdk"][aria-label*=" · "]');
  await parts.first().waitFor({ timeout: 60_000 });
  const labels = await parts.evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label') ?? ''));
  for (const part of ['foundations/colors', 'foundations/elevation', 'components/badge'])
    assert.ok(
      labels.some((label) => label.startsWith(`${part} · `)),
      `the SDK navigation lists ${part}: ${labels.join(', ')}`,
    );

  const colors = labels.find((label) => label.startsWith('foundations/colors · '));
  await page.locator(`nav button[data-product="sdk"][aria-label="${colors}"]`).click();
  const cells = page.locator('[data-part-case]');
  await expect(cells.first(), 'foundations/colors shows its cells').toBeVisible({ timeout: 60_000 });
  await expect
    .poll(async () => (await cells.locator('[data-direction-root]').count()) - (await cells.count()), {
      timeout: 60_000,
    })
    .toBe(0);
  await expect(page.locator('[data-direction-failed]'), 'foundations/colors throws in no cell').toHaveCount(0);
  const light = page.locator('[data-part-case="surface-light"] [data-direction-root]').first();
  const widths = await light.evaluate((root) => ({
    frame: root.closest('[data-sk-frame]')?.getBoundingClientRect().width ?? 0,
    board: root.querySelector('.sdk-colors')?.getBoundingClientRect().width ?? 0,
  }));
  const shadowColor = await light.evaluate((root) =>
    getComputedStyle(root).getPropertyValue('--et-shadow-color').trim(),
  );
  assert.ok(shadowColor, 'the light surface cell has a shadow colour, so Resting and Raised cast shadows');
  assert.ok(
    widths.frame > 0 && Math.abs(widths.board - widths.frame) <= 1,
    `the light surface board fills its cell (${widths.board} of ${widths.frame} px)`,
  );
  if (process.env['STUDIO_V2_FLOW11_SHOT']) await page.screenshot({ path: process.env['STUDIO_V2_FLOW11_SHOT'] });
  assert.deepEqual(errors, []);
  console.log('PASS the SDK navigation lists every SDK board, also without a grid');
} finally {
  await browser?.close();
  await server?.close();
  rmSync(root, { recursive: true, force: true });
  rmSync(sdk, { recursive: true, force: true });
}
