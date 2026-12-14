import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const fixture = fileURLToPath(new URL('./fixture-hoerbar-checking', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'studio-v2-flow12-'));
const project = join(root, 'hoerbar');
const sdk = mkdtempSync(join(tmpdir(), 'studio-v2-flow12-sdk-'));
const shot = process.argv[2];

let server;
let browser;
try {
  cpSync(fixture, project, { recursive: true });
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
  const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, locale: 'de-DE' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.addInitScript(() => {
    window.__loadingdone = 0;
    window.__styleAdds = 0;
    document.fonts.addEventListener('loadingdone', () => window.__loadingdone++);
    new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes) if (node.localName === 'style') window.__styleAdds++;
    }).observe(document, { childList: true, subtree: true });
  });

  await page.goto(`${base}#${encodeURIComponent('hoerbar/components-app-header')}`);
  const adapted = page.locator('[data-adapted]');
  await adapted.locator('et-direction-cell [data-direction-root] > :not(style)').first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(3_000);
  const counts = () => page.evaluate(() => ({ loadingdone: window.__loadingdone, styleAdds: window.__styleAdds }));
  const before = await counts();
  await page.waitForTimeout(5_000);
  const after = await counts();
  const loadingdone = after.loadingdone - before.loadingdone;
  const styleAdds = after.styleAdds - before.styleAdds;
  console.log(JSON.stringify({ before, after }));
  assert.ok(
    loadingdone < 20 && styleAdds < 20,
    `the comparison settles: ${loadingdone} loadingdone and ${styleAdds} style adds in 5 s after it shows`,
  );
  if (shot) await adapted.first().screenshot({ path: shot });
  assert.deepEqual(errors, []);
  console.log('flow-12 ok');
} finally {
  await browser?.close();
  await server?.close();
  rmSync(root, { recursive: true, force: true });
  rmSync(sdk, { recursive: true, force: true });
}
