import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';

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
  'a scaffolded free variant resolves ./assets in src and inline css and sizes vh in an inline style to its frame',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-free-inline-'));
    const { project, roundDir } = await productOf(dir);
    await mkdir(join(project, '.ethlete', 'design', 'produkt-a', 'assets'), { recursive: true });
    await writeFile(
      join(project, '.ethlete', 'design', 'produkt-a', 'assets', 'logo.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="red"/></svg>',
    );
    await writeFile(
      join(roundDir, 'variante-c.html'),
      `<section class="kopf" data-section="kopf" style="height: 100vh; box-sizing: border-box; background: #eee url(./assets/logo.svg) no-repeat">
  <p class="marke">html</p>
  <img class="logo" src="./assets/logo.svg" alt="" />
</section>
`,
    );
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

    const host = (frameId) => `[data-frame-id="${frameId}"] [data-design-host="${frameId}"]`;
    const frames = ['desktop', 'phone'].map((device) => `r1:variante-c:${device}`);
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));
      if (!frame) return null;
      const counts = await Promise.all(
        frames.map((id) => frame.locator(`${host(id)}[data-free-root] > [data-free-body] .logo`).count()),
      );

      return counts.every((count) => count === 1) ? frame : null;
    }, 'the scaffolded free variant paints on desktop and phone');
    const heights = { 'r1:variante-c:desktop': 800, 'r1:variante-c:phone': 844 };
    for (const id of frames) {
      const measured = await waitFor(
        async () =>
          root.locator(`${host(id)} .logo`).evaluate((image) => ({
            loaded: image.complete && image.naturalWidth === 40,
            src: image.getAttribute('src'),
            section: image.parentElement.offsetHeight,
            background: getComputedStyle(image.parentElement).backgroundImage,
          })),
        `the free variant measures (${id})`,
        30_000,
      );
      assert.equal(
        measured.src.startsWith('/@fs/'),
        true,
        `./assets resolves to the product file (${id}): ${measured.src}`,
      );
      assert.equal(measured.loaded, true, `the product asset loads (${id})`);
      assert.match(measured.background, /\/@fs\/.*assets\/logo\.svg/u, `inline css url() resolves (${id})`);
      assert.equal(measured.section, heights[id], `100vh in an inline style is the frame's height (${id})`);
    }
    const shotOf = async (path, from, to) => {
      await page.setViewportSize({ width: 2400, height: 1100 });
      await page.waitForTimeout(500);
      const first = await root.locator(`[data-frame-box="${from}"]`).boundingBox();
      const last = await root.locator(`[data-frame-box="${to}"]`).boundingBox();
      const clip = await page.evaluate(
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
      await page.waitForTimeout(500);
      await page.screenshot({ path, clip });
    };
    const freeShot = process.env['STUDIO_V3_FREE_INLINE_SHOT'];
    if (freeShot) await shotOf(freeShot, 'r1:variante-c:desktop', 'r1:variante-c:phone');
  },
);
