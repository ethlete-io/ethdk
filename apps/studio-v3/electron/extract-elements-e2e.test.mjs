import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';

const project = copyOfCase(
  'STUDIO_V3_EXTRACT_CASE',
  'studio-v3-extract-',
  fileURLToPath(new URL('./fixtures/b1979-test-8', import.meta.url)),
);
after(() => rmSync(project, { recursive: true, force: true }));
const shotDir = process.env['STUDIO_V3_EXTRACT_SHOTS'];
const product = join(project, '.ethlete/design/tomflix');
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

test(
  'picking a free start page splits it into one element per section, listed as Bausteine, without changing its look',
  { timeout: 240_000 },
  async () => {
    const roundHtml = await readFile(join(product, 'pages/start/layouts-round-2/stoebern.html'), 'utf8');
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: { ...process.env, STUDIO_V3_PROJECT: project, STUDIO_V3_PORT: String(port), STUDIO_V3_RECORD: '' },
      stdio: 'ignore',
      detached: true,
    });
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
    try {
      const page = await waitFor(
        async () =>
          browser
            .contexts()
            .flatMap((context) => context.pages())
            .find((candidate) => candidate.url().startsWith('http') && !candidate.url().includes('canvas.html')),
        'Studio window',
      );
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.locator('et-select').first().click({ timeout: 90_000 });
      await page
        .locator('et-select-option')
        .filter({ hasText: /tomflix/i })
        .first()
        .click();
      const explorer = page.getByRole('navigation', { name: 'Explorer' });
      await explorer.locator('.et-tree-node-label').first().waitFor({ timeout: 60_000 });

      const request = { key: 'extract-e2e', productId: 'tomflix' };
      await page.evaluate((request) => window.studioV3.watchProduct(request), request);
      await page.evaluate(
        (request) =>
          window.studioV3.adopt({
            ...request,
            step: 'startseite',
            round: 2,
            id: 'stoebern',
            text: 'Startseite „Stöbern“ übernommen.',
          }),
        request,
      );

      const pageJson = await waitFor(async () => {
        const json = JSON.parse(await readFile(join(product, 'pages/start/page.json'), 'utf8'));

        return json.composed ? json : null;
      }, 'composed page.json');
      assert.equal(pageJson.free, undefined);
      const elements = (await readdir(join(product, 'elements'), { withFileTypes: true })).filter((entry) =>
        entry.isDirectory(),
      );
      assert.equal(elements.length, 10);
      assert.equal(await readFile(join(product, 'pages/start/free.html'), 'utf8'), roundHtml);
      await assert.rejects(readdir(join(product, 'pages/start/extract')));

      const rows = () =>
        explorer
          .locator('.et-tree-node-label')
          .evaluateAll((labels) =>
            labels.map((label) =>
              [label.querySelector('[title]'), label.querySelector('.text-xs')].map((span) => span?.textContent.trim()),
            ),
          );
      const listed = await waitFor(async () => {
        const all = await rows();
        const at = all.findIndex(([name]) => name === 'Bausteine');

        return at >= 0 && all.length > at + 10 ? all.slice(at) : null;
      }, 'Bausteine rows');
      const elementRows = listed.slice(1).filter(([, used]) => used === 'Startseite');
      assert.equal(elementRows.length, 10, JSON.stringify(listed));
      if (shotDir) {
        await page.setViewportSize({ width: 1440, height: 1100 });
        await page.screenshot({ path: join(shotDir, 'bausteine.png') });
      }

      const pages = explorer.getByRole('tree', { name: 'Seiten' });
      await pages.locator('.et-tree-node-label span[title]').filter({ hasText: elementRows[1][0] }).click();
      await pages
        .getByRole('treeitem', { name: new RegExp(`^${elementRows[1][0]}`), selected: true })
        .waitFor({ timeout: 30_000 });
      if (shotDir) await page.screenshot({ path: join(shotDir, 'baustein-markiert.png') });
    } finally {
      await browser.close().catch(() => undefined);
      await stopApp(app);
    }
  },
);
