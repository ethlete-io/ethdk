import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { caseDir } from './fixtures/case-dir.mjs';
import { splitStartPage } from './fixtures/split-case.mjs';

const source = caseDir('STUDIO_V3_CAROUSEL_EDGE_CASE');
const shot = process.env['STUDIO_V3_CAROUSEL_EDGE_SHOT'];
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

const ITEMS = [
  ['Fr, 9. Januar', 'Nordlicht gewinnt das Hallenturnier'],
  ['Do, 8. Januar', 'Anmeldung zum Winterpokal offen'],
  ['Mi, 7. Januar', 'Neuer Rasen im Hafenstadion'],
  ['Di, 6. Januar', 'Stadtliga startet in die Rückrunde'],
  ['Mo, 5. Januar', 'Trainerwechsel beim Tabellenführer'],
  ['So, 4. Januar', 'Jugendcup lockt 400 Teams'],
];

const withEdgeRow = async (product) => {
  const partsFile = join(product, 'parts.json');
  const parts = JSON.parse(await readFile(partsFile, 'utf8'));
  parts.parts['karussell-news'] = { name: 'News', kind: 'carousel', appearance: { itemSize: 'auto' } };
  await writeFile(partsFile, JSON.stringify(parts, null, 2));
  const pageFile = join(product, 'pages/start/page.json');
  const page = JSON.parse(await readFile(pageFile, 'utf8'));
  page.sections.push({
    id: 'edge-news',
    name: 'News',
    purpose: 'Die neuesten Meldungen als Reihe, die bis an den Rahmenrand läuft',
    why: 'Eine Reihe zum Wischen zeigt mehr Meldungen, ohne die Seite zu verlängern.',
    html:
      '<section class="edge"><h2 class="edge-title">News</h2><studio-part ref="karussell-news" class="edge-row">' +
      ITEMS.map(([date, title]) => `<article class="edge-item"><small>${date}</small><h3>${title}</h3></article>`).join(
        '',
      ) +
      '</studio-part></section>',
    css:
      '.edge { padding: var(--space-6) var(--space-5); }\n.edge-title { margin: 0 0 var(--space-3); font-size: 2rem; }\n' +
      '.edge-row { margin-inline: calc(var(--space-5) * -1); --et-carousel-track-inset: var(--space-5); --et-carousel-slide-gap: var(--space-3); }\n' +
      '.edge-item { inline-size: 24rem; display: grid; gap: var(--space-1); }\n.edge-item h3 { margin: 0; font-size: 1.8rem; }',
  });
  await writeFile(pageFile, JSON.stringify(page, null, 2));
};

test(
  'a carousel row with --et-carousel-track-inset and a negative margin runs to the frame edge, first item under the heading',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-carousel-edge-'));
    const project = join(dir, 'project');
    await cp(source, project, { recursive: true });
    await withEdgeRow(join(project, '.ethlete/design/tomflix'));
    await splitStartPage(join(project, '.ethlete/design/tomflix'));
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
    const page = await waitFor(
      async () =>
        browser
          .contexts()
          .flatMap((context) => context.pages())
          .find((candidate) => candidate.url().startsWith('http')),
      'Studio window',
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /tomflix/i })
      .first()
      .click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

      return frame && (await frame.locator('[data-frame-id="page:desktop"] [data-section="edge-news"]').count())
        ? frame
        : null;
    }, 'page frames');

    for (const device of ['desktop', 'phone']) {
      const section = root.locator(`[data-frame-box="page:${device}"] [data-section="edge-news"]`);
      const carousel = section.locator('et-carousel[data-part-id="karussell-news"]');
      await carousel.waitFor({ timeout: 30_000 });
      await section.locator('.edge-item').first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(500);
      const rectOf = (locator) => locator.first().boundingBox();
      const frame = await rectOf(section);
      const row = await rectOf(carousel);
      const title = await rectOf(section.locator('.edge-title'));
      const firstItems = await Promise.all(
        (await section.locator('.edge-item').filter({ hasText: ITEMS[0][1] }).all()).map((item) => item.boundingBox()),
      );
      const scrolls = await section
        .locator('.et-scrollable-container')
        .first()
        .evaluate((element) => element.scrollWidth > element.clientWidth);
      const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1.5, `${device}: ${what} (${a} vs ${b})`);

      near(row.x, frame.x, 'row starts at the frame edge');
      near(row.x + row.width, frame.x + frame.width, 'row ends at the frame edge');
      assert.ok(
        firstItems.some((first) => Math.abs(first.x - title.x) < 1.5),
        `${device}: first item sits under the heading (${firstItems.map((first) => first.x)} vs ${title.x})`,
      );
      if (device === 'phone') assert.ok(scrolls, 'phone: the row scrolls sideways');
    }
    if (shot) {
      const sectionOf = (device) => root.locator(`[data-frame-box="page:${device}"] [data-section="edge-news"]`);
      await sectionOf('desktop').evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'center' }));
      await page.setViewportSize({ width: 1440, height: 2600 });
      await page.waitForTimeout(1500);
      const boxes = await Promise.all(['desktop', 'phone'].map((device) => sectionOf(device).boundingBox()));
      const x = Math.min(...boxes.map((box) => box.x));
      const y = Math.min(...boxes.map((box) => box.y));
      await page.screenshot({
        path: shot,
        clip: {
          x,
          y,
          width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
          height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
        },
        scale: 'device',
      });
    }
  },
);
