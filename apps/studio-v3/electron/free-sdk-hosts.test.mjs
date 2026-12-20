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

const source = process.env['STUDIO_V3_SDK_HOSTS_CASE'];
const shot = process.env['STUDIO_V3_SDK_HOSTS_SHOT'];
const port = Number(process.env['STUDIO_V3_PORT'] ?? 4617);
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

const withSdkHosts = async (product) => {
  const partsFile = join(product, 'parts.json');
  const parts = JSON.parse(await readFile(partsFile, 'utf8'));
  parts.parts['karussell-highlights'] = { name: 'Highlights', kind: 'carousel', appearance: { itemSize: 'full' } };
  await writeFile(partsFile, JSON.stringify(parts, null, 2));
  const pageFile = join(product, 'pages/start/page.json');
  const page = JSON.parse(await readFile(pageFile, 'utf8'));
  const hero = page.sections.find(({ id }) => id === 'hero');
  hero.html = hero.html
    .replace(
      '<studio-repeat set="highlights" class="slides">',
      '<studio-part ref="karussell-highlights" class="slides"><studio-repeat set="highlights">',
    )
    .replace('</studio-repeat>', '</studio-repeat></studio-part>');
  hero.css = hero.css.replace(/\.slides \{[^}]*\}/gu, '.slides { padding: var(--space-6) var(--space-7); }');
  await writeFile(pageFile, JSON.stringify(page, null, 2));
};

test(
  'a carousel part renders et-carousel with arrows and dots, every bare image renders et-picture',
  { skip: !source, timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-sdk-hosts-'));
    const project = join(dir, 'project');
    await cp(source, project, { recursive: true });
    await withSdkHosts(join(project, '.ethlete/design/tomflix'));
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

      return frame && (await frame.locator('[data-frame-id="page:desktop"] [data-section-id="hero"]').count())
        ? frame
        : null;
    }, 'page frames');

    for (const device of ['desktop', 'phone']) {
      const hero = root.locator(`[data-frame-box="page:${device}"] [data-section-id="hero"]`);
      const carousel = hero.locator('et-carousel[data-part-id="karussell-highlights"]');
      await carousel.waitFor({ timeout: 30_000 });
      assert.equal((await carousel.locator('[etCarouselItem], .et-carousel-slide-content').count()) > 0, true);
      assert.equal(await carousel.locator('.et-carousel-control').count(), 2, `${device}: arrows`);
      assert.ok((await carousel.locator('.et-carousel-dot').count()) > 1, `${device}: dots`);
      const picture = hero.locator('et-picture[data-image="highlight-cover"]').first();
      await picture.waitFor({ timeout: 30_000 });
      assert.equal(await picture.getAttribute('data-image-state'), 'placeholder');
      assert.equal(await picture.locator('img').getAttribute('alt'), 'Cover des Highlights');
      const pictures = hero.locator('et-picture');
      assert.ok((await pictures.count()) > 1, `${device}: pictures`);
      for (const one of await pictures.all()) {
        assert.equal(await one.getAttribute('data-image-state'), 'placeholder');
        assert.ok(await one.locator('img').getAttribute('alt'), `${device}: alt`);
      }
      assert.equal(await hero.locator('studio-media').count(), 0, `${device}: studio-media`);
      assert.equal(await hero.locator('img:not(et-picture img)').count(), 0, `${device}: bare img`);
      assert.equal(await hero.locator('[data-part-id="karussell-highlights"][et-button]').count(), 0);
      assert.ok(await carousel.locator('.et-carousel-control').first().isVisible(), `${device}: arrow visible`);
    }
    if (shot) {
      await page.waitForTimeout(1500);
      const boxes = await Promise.all(
        ['desktop', 'phone'].map((device) =>
          root.locator(`[data-frame-box="page:${device}"] [data-section-id="hero"]`).boundingBox(),
        ),
      );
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
