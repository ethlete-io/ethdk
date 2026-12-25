import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';

const bindingShot = process.env['STUDIO_V3_TEMPLATE_HMR_SHOT'];
const sectionShot = process.env['STUDIO_V3_TEMPLATE_HMR_SECTION_SHOT'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const round = fileURLToPath(new URL('./fixtures/design-component-round/layouts-round-1', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

const productOf = async (dir) => {
  const project = join(dir, 'project');
  await cp(checkedInCase, project, { recursive: true });
  const design = join(project, '.ethlete', 'design');
  const [[name, entry]] = Object.entries(JSON.parse(await readFile(join(design, 'config.json'), 'utf8')).products);
  await rename(join(design, name), join(design, 'produkt-a'));
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { 'produkt-a': entry } }, null, 2));
  await writeFile(join(design, 'produkt-a', 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  const start = join(design, 'produkt-a', 'pages', 'start');
  await rm(start, { recursive: true, force: true });
  await cp(round, join(start, 'layouts-round-1'), { recursive: true });

  return { project, roundDir: join(start, 'layouts-round-1') };
};

test(
  'a template edit that needs a new import keeps Studio open and remounts its frames; a bound section without an id shows the section error in the frame',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-template-hmr-'));
    const { project, roundDir } = await productOf(dir);
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        PATH: `${dirname(process.execPath)}:${process.env.PATH}`,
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
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /Produkt A/u })
      .first()
      .click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });

    const frames = ['desktop', 'phone'].map((device) => `r1:variante-c:${device}`);
    const host = (frameId) => `[data-frame-id="${frameId}"] [data-design-host="${frameId}"]`;
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));
      if (!frame) return null;
      const counts = await Promise.all(frames.map((id) => frame.locator(`${host(id)} .marke`).count()));

      return counts.every((count) => count === 1) ? frame : null;
    }, 'the free variant painted on desktop and phone');
    let reloads = 0;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) reloads += 1;
    });
    await page.evaluate(() => {
      window.studioSession = 'before the edit';
    });

    let zoomed = null;
    const shotOf = async (path) => {
      if (!zoomed) {
        await page.setViewportSize({ width: 2400, height: 1100 });
        await page.waitForTimeout(500);
        const first = await root.locator(`[data-frame-box="${frames[0]}"]`).boundingBox();
        const last = await root.locator(`[data-frame-box="${frames[1]}"]`).boundingBox();
        zoomed = await page.evaluate(
          ({ start, end }) => {
            const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
            const view = canvas.viewport().nativeElement.getBoundingClientRect();
            const left = view.left + 24;
            const factor = Math.min(4, (view.right - 24 - left) / (end - start));
            const origin = (start * factor - left) / (factor - 1);
            canvas.zoomBy(factor, { x: origin - view.left, y: 0 });

            return { x: view.left, y: view.top, width: view.width, height: view.height };
          },
          { start: first.x, end: last.x + last.width },
        );
      }
      await page.waitForTimeout(500);
      await page.screenshot({ path, clip: zoomed });
    };

    const html = join(roundDir, 'variante-c.html');
    const sectioned = await readFile(html, 'utf8');
    await writeFile(
      html,
      sectioned.replace(
        '</section>',
        `<div class="flaeche" style="width: 40px; height: 40px" [style.background-image]="'url(' + ('assets/logo.svg' | assetUrl) + ')'"></div></section>`,
      ),
    );
    for (const id of frames) {
      const background = await waitFor(async () => {
        if (reloads > 0 || page.isClosed()) return 'reloaded';
        const image = await root
          .locator(`${host(id)} .flaeche`)
          .evaluate((element) => getComputedStyle(element).backgroundImage, null, { timeout: 500 });

        return image.startsWith('url(') ? image : null;
      }, `the bound asset background paints in ${id}`);
      assert.equal(reloads, 0, 'Studio does not reload for a template that needs a new pipe import');
      assert.match(background, /^url\(".*\/@fs\/.*\/produkt-a\/assets\/logo\.svg(?:\?[^"]*)?"\)$/u);
    }
    assert.equal(await page.evaluate(() => window.studioSession), 'before the edit', 'the Studio document lives on');
    if (bindingShot) await shotOf(bindingShot);

    await writeFile(html, '<section class="ohne-id" [attr.data-section]="null">Inhalt</section>');
    for (const id of frames) {
      const sectionError = await waitFor(
        () => root.locator(`[data-section-error="${id}"]`).textContent({ timeout: 500 }),
        `the bound section without an id shows its section error in ${id}`,
        30_000,
      );
      assert.match(sectionError, /data-section/u);
      assert.equal(await root.locator(`${host(id)} section.ohne-id`).count(), 1);
    }
    if (sectionShot) await shotOf(sectionShot);

    await writeFile(html, sectioned);
    for (const id of frames) {
      await waitFor(
        async () => (await root.locator(`[data-section-error="${id}"]`).count()) === 0,
        `the section error leaves ${id} once the sections are back`,
        30_000,
      );
    }
    assert.equal(reloads, 0);
  },
);
