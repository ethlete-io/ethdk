import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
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
const wideSlidesSection = {
  id: 'breite-karten',
  name: 'Breite Karten',
  purpose: 'Kurznews als Karten in voller Breite.',
  why: 'Eine Meldung pro Blick.',
  html: '<section class="wide" aria-label="Breite Karten"><studio-part ref="kurznews-carousel" class="row"><studio-repeat set="kurznews" class="slides"><studio-part ref="kurznews-card"><article class="slide"><h3><studio-field name="title"></studio-field></h3></article></studio-part></studio-repeat></studio-part></section>',
  css: '.wide{padding:var(--space-4) 2.4rem 0}.row{margin-inline:-2.4rem;--et-carousel-track-inset:2.4rem}.slide{width:calc(100cqw - 2.8rem);display:flex;justify-content:flex-end}h3{margin:0;white-space:nowrap;font-size:1rem}',
};
const page = {
  ...pageFixture,
  sections: [...pageFixture.sections.slice(0, -1), tickerSection, wideSlidesSection, ...pageFixture.sections.slice(-1)],
};
const dataFixtures = fileURLToPath(new URL('./fixtures/cut-text-data', import.meta.url));
const PRODUCT = 'product-a';
const WIDE_SLIDES_NOTICE =
  'In Breite Karten (Desktop und Mobil) sind die Texte „Rheinwerk Gaming stellt neuen Coach vor“, „Pixel United zieht ins Halbfinale ein“, „Nordlicht holt Mittelfeld-Talent aus Wien“, „Winter Masters: Auslosung fürs Viertelfinale steht“, „Kanal 7 FC bleibt seit fünf Spielen ungeschlagen“ am Rand abgeschnitten.';
const TICKER_NOTICE = 'In Ticker (Desktop und Mobil) ist der Text „Weit draußen“ am Rand abgeschnitten.';
const LIVE_NOTICE =
  'In Live-Pille (Mobil) sind die Texte „Südkurve Gaming“, „Blauwal Club“, „Kanal 7 FC“, „Hafenkante“, „Pixel United“ am Rand abgeschnitten.';

test(
  'cut text reaches the agent with its section once the page is mounted, also when Startseite opens again after the data changed; carousel slides count at their snap position',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-cut-text-'));
    const project = join(dir, 'project');
    await cp(source, project, { recursive: true });
    const productDir = join(project, '.ethlete/design', PRODUCT);
    await mkdir(join(productDir, 'pages/start'), { recursive: true });
    await writeFile(join(productDir, 'pages/start/page.json'), JSON.stringify(page));
    const agentLog = join(dir, 'agent.log');
    await writeFile(
      join(dir, 'claude'),
      `#!${process.execPath}
const { appendFileSync } = require('node:fs');
const { createInterface } = require('node:readline');
createInterface({ input: process.stdin }).on('line', (line) => {
  appendFileSync(${JSON.stringify(agentLog)}, JSON.parse(line).message.content);
  console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: '' }));
});`,
      { mode: 0o755 },
    );
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        PATH: [dir, process.env.PATH].join(delimiter),
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: project,
        STUDIO_V3_PORT: String(port),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    const started = Date.now();
    const record = [];
    const note = (line) => record.push(`${((Date.now() - started) / 1000).toFixed(2)}s ${line}`);
    app.stdout.on('data', (chunk) => note(`out: ${chunk}`.trimEnd()));
    app.stderr.on('data', (chunk) => note(`err: ${chunk}`.trimEnd()));
    app.once('exit', (code, signal) => note(`launcher exit code=${code} signal=${signal}`));
    const withRecord = async (run) => {
      try {
        await run();
      } catch (error) {
        error.message += `\napp record:\n${record.join('\n')}`;
        throw error;
      }
    };
    t.after(async () => {
      await stopApp(app);
      await rm(dir, { recursive: true, force: true });
    });
    await withRecord(async () => {
      const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
      t.after(() => browser.close().catch(() => undefined));
      browser.once('disconnected', () => note('browser disconnected'));
      const studio = await waitFor(
        async () =>
          browser
            .contexts()
            .flatMap((context) => context.pages())
            .find((candidate) => candidate.url().startsWith('http')),
        'Studio window',
      );
      studio.once('close', () => note('page close'));
      studio.once('crash', () => note('page crash'));
      await studio.setViewportSize({ width: 1440, height: 900 });
      await studio.evaluate(() => {
        window.cutTextStarts = [];
        window.cutTextSettled = [];
        window.studioV3.onEvent((event) => {
          if (event.type === 'start') {
            window.cutTextKey = event.key;
            window.cutTextStarts.push({
              revision: event.revision,
              page: Boolean(event.page),
              data: event.dataSets.length,
            });
          }
          if (event.type === 'covered-text-settled') {
            window.cutTextSettled.push(event.revision);
          }
        });
      });
      const desktopFrame = studio.frameLocator('iframe[src="canvas.html"]').locator('[data-frame-id="page:desktop"]');

      await studio.locator('et-select').first().click({ timeout: 90_000 });
      await studio
        .locator('et-select-option')
        .filter({ hasText: new RegExp(PRODUCT.replace('-', '.?'), 'i') })
        .first()
        .click();
      await studio.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      await waitFor(() => studio.evaluate(() => window.cutTextSettled.length > 0), 'the first covered-text scan');

      await studio.getByText('Farben', { exact: true }).first().click({ timeout: 30_000 });
      await desktopFrame.waitFor({ state: 'detached', timeout: 30_000 });
      const dataSets = (await readdir(dataFixtures)).length;
      await cp(dataFixtures, join(productDir, 'data'), { recursive: true });
      const revision = await waitFor(
        () =>
          studio.evaluate(
            (count) => window.cutTextStarts.find((start) => start.page && start.data === count)?.revision,
            dataSets,
          ),
        'the start state with the page and all data sets',
      );
      await waitFor(
        () => studio.evaluate((expected) => window.cutTextSettled.includes(expected), revision),
        'the covered-text wait of the start state with the data',
      );
      await studio.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      await desktopFrame.locator('[data-section-id="kurznews"] et-carousel').first().waitFor({ state: 'attached' });
      await new Promise((resolve) => setTimeout(resolve, 3000));

      const newsFile = join(productDir, 'data/kurznews.json');
      const news = JSON.parse(readFileSync(newsFile, 'utf8'));
      news.rows[0].time = 'vor 13 Min.';
      const canvasFrame = studio.frames().find((candidate) => candidate.url().includes('canvas.html'));
      await canvasFrame.evaluate(() => {
        Object.defineProperty(document.fonts, 'ready', {
          configurable: true,
          get: () => new Promise((resolve) => (window.releaseScan = resolve)),
        });
      });
      const startsBefore = await studio.evaluate(() => window.cutTextStarts.length);
      await writeFile(newsFile, JSON.stringify(news));
      const visibleStart = await waitFor(
        () => studio.evaluate((count) => window.cutTextStarts[count], startsBefore),
        'the start state of the data edit while the page is visible',
      );
      await new Promise((resolve) => setTimeout(resolve, 1500));
      assert.equal(
        await studio.evaluate((expected) => window.cutTextSettled.includes(expected), visibleStart.revision),
        false,
        'a visible page released its revision before the canvas scanned it',
      );
      await waitFor(() => canvasFrame.evaluate(() => Boolean(window.releaseScan)), 'the held scan');
      await canvasFrame.evaluate(() => window.releaseScan());
      await waitFor(
        () => studio.evaluate((expected) => window.cutTextSettled.includes(expected), visibleStart.revision),
        'the covered-text wait of the data edit while the page is visible',
      );

      await studio.evaluate(
        (productId) => window.studioV3.send({ key: window.cutTextKey, productId, text: 'Prüfe die Seite.' }),
        PRODUCT,
      );
      const agentText = await waitFor(
        async () =>
          (await readFile(agentLog, 'utf8')).includes('Verdeckter Text auf ') ? readFile(agentLog, 'utf8') : null,
        'cut text sent to the agent',
        30_000,
      );
      for (const notice of [LIVE_NOTICE, TICKER_NOTICE, WIDE_SLIDES_NOTICE])
        assert.ok(agentText.includes(notice), notice);
      if (shot) await studio.screenshot({ path: shot });
    });
  },
);
