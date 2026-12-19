import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';

const source = fileURLToPath(new URL('./fixtures/video-logo-project', import.meta.url));
const shot = process.env['STUDIO_V3_CUT_TEXT_SHOT'];
const port = Number(process.env['STUDIO_V3_PORT'] ?? 4644);
const cdpPort = port + 1000;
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

const pageFixture = JSON.parse(readFileSync(new URL('./fixtures/video-logo-page.json', import.meta.url), 'utf8'));
const tickerSection = {
  id: 'ticker',
  name: 'Ticker',
  purpose: 'Eine Zeile mit Kurzmeldungen.',
  why: 'Kurzmeldungen ohne Platz am Rand.',
  html: '<section class="ticker"><div class="strip"><p class="lead">Heute im Ticker</p><p class="gone">Weit draußen</p></div></section>',
  css: '.ticker{padding:var(--space-4) var(--space-7) 0}.strip{display:flex;overflow:hidden;max-width:20rem}.lead{flex:none;width:20rem;margin:0}.gone{flex:none;margin:0}',
};
const page = {
  ...pageFixture,
  sections: [...pageFixture.sections.slice(0, -1), tickerSection, ...pageFixture.sections.slice(-1)],
};
const dataFixtures = fileURLToPath(new URL('./fixtures/cut-text-data', import.meta.url));
const PRODUCT = 'product-a';
const TICKER_NOTICE = 'In Ticker (Desktop und Mobil) ist der Text „Weit draußen“ am Rand abgeschnitten.';
const LIVE_NOTICE =
  'In Live-Pille (Mobil) sind die Texte „Südkurve Gaming“, „Blauwal Club“, „Kanal 7 FC“, „Hafenkante“, „Pixel United“ am Rand abgeschnitten.';

test(
  'cut text is noticed with its section once the page is mounted, also when Startseite opens again after the data changed; carousel slides count at their snap position',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-cut-text-'));
    const project = join(dir, 'project');
    await cp(source, project, { recursive: true });
    const productDir = join(project, '.ethlete/design', PRODUCT);
    await mkdir(join(productDir, 'pages/start'), { recursive: true });
    await writeFile(join(productDir, 'pages/start/page.json'), JSON.stringify(page));
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: project,
        STUDIO_V3_PORT: String(port),
      },
      stdio: 'ignore',
      detached: true,
    });
    t.after(async () => {
      await stopApp(app);
      await rm(dir, { recursive: true, force: true });
    });
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
    t.after(() => browser.close().catch(() => undefined));
    const studio = await waitFor(
      async () =>
        browser
          .contexts()
          .flatMap((context) => context.pages())
          .find((candidate) => candidate.url().startsWith('http')),
      'Studio window',
    );
    await studio.setViewportSize({ width: 1440, height: 900 });
    await studio.evaluate(() => {
      window.cutTextNotices = [];
      window.cutTextStarts = 0;
      window.studioV3.onEvent((event) => {
        if (event.type === 'notice' && event.text.includes('abgeschnitten')) window.cutTextNotices.push(event.text);
        if (event.type === 'start') window.cutTextStarts++;
      });
    });
    const noticed = (text, what) =>
      waitFor(() => studio.evaluate((expected) => window.cutTextNotices.includes(expected), text), what, 60_000).catch(
        async (error) => {
          throw new Error(
            `${error.message}; notices: ${JSON.stringify(await studio.evaluate(() => window.cutTextNotices))}`,
          );
        },
      );
    const desktopFrame = studio.frameLocator('iframe[src="canvas.html"]').locator('[data-frame-id="page:desktop"]');

    await studio.locator('et-select').first().click({ timeout: 90_000 });
    await studio
      .locator('et-select-option')
      .filter({ hasText: new RegExp(PRODUCT.replace('-', '.?'), 'i') })
      .first()
      .click();
    await studio.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    await noticed(TICKER_NOTICE, 'the notice for text beyond a clipping edge that cannot scroll');

    await studio.getByText('Farben', { exact: true }).first().click({ timeout: 30_000 });
    await desktopFrame.waitFor({ state: 'detached', timeout: 30_000 });
    const starts = await studio.evaluate(() => window.cutTextStarts);
    await cp(dataFixtures, join(productDir, 'data'), { recursive: true });
    await waitFor(
      () => studio.evaluate((before) => window.cutTextStarts > before, starts),
      'the start state with the data',
    );
    await new Promise((resolve) => setTimeout(resolve, 6000));
    await studio.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    await noticed(LIVE_NOTICE, 'the live pill notice after Startseite opens again');
    await desktopFrame.locator('[data-section-id="kurznews"] et-carousel').first().waitFor({ state: 'attached' });
    await new Promise((resolve) => setTimeout(resolve, 3000));

    const notices = await studio.evaluate(() => window.cutTextNotices);
    console.log(JSON.stringify(notices));
    assert.deepEqual(notices.toSorted(), [LIVE_NOTICE, TICKER_NOTICE]);
    if (shot) await studio.screenshot({ path: shot });
  },
);
