import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { readFirstInFrame } from './fixtures/read-in-frame.mjs';

const source = fileURLToPath(new URL('./fixtures/video-logo-project', import.meta.url));
const splitPage = fileURLToPath(new URL('./fixtures/video-logo-split', import.meta.url));
const shot = process.env['STUDIO_V3_VIDEO_LOGO_SHOT'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const PRODUCT = 'product-a';

test(
  'a video placeholder keeps its height on the phone and the footer logo follows the agent rule',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-video-logo-'));
    const project = join(dir, 'project');
    await cp(source, project, { recursive: true });
    await cp(splitPage, join(project, '.ethlete/design', PRODUCT), { recursive: true });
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
      .filter({ hasText: new RegExp(PRODUCT.replace('-', '.?'), 'i') })
      .first()
      .click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

      return frame && (await frame.locator('[data-frame-id="page:phone"] [data-section="footer"]').count())
        ? frame
        : null;
    }, 'page frames');
    const sectionOf = (device, id) => root.locator(`[data-frame-box="page:${device}"] [data-section="${id}"]`);

    for (const device of ['phone', 'desktop']) {
      const video = sectionOf(device, 'stream').locator('[data-media="video"]').first();
      await video.waitFor({ timeout: 30_000 });
      await page.waitForTimeout(500);
      const box = await video.boundingBox();
      assert.ok(box.height > 0, `${device}: the video placeholder has a height (${box.height})`);
      const drawn = await readFirstInFrame(
        root,
        `[data-frame-box="page:${device}"] [data-section="stream"] [data-media="video"]`,
        (element) => {
          const { backgroundImage, borderTopLeftRadius } = getComputedStyle(element);

          return { tag: element.localName, backgroundImage, radius: parseFloat(borderTopLeftRadius) };
        },
      );
      assert.equal(drawn.tag, 'studio-media', `${device}: the page's css on the tag still matches`);
      assert.match(drawn.backgroundImage, /^url\("data:image\/svg/u, `${device}: the placeholder is drawn`);
      assert.ok(drawn.radius > 0, `${device}: the page's radius on studio-media takes effect (${drawn.radius})`);
      if (device === 'phone') {
        assert.ok(
          Math.abs(box.width / box.height - 16 / 9) < 0.05,
          `phone: video is 16:9 (${box.width}x${box.height})`,
        );
      }
      const logo = sectionOf(device, 'footer').locator('.brand > :first-child').first();
      await logo.waitFor({ timeout: 30_000 });
      const logoBox = await readFirstInFrame(
        root,
        `[data-frame-box="page:${device}"] [data-section="footer"] .brand > :first-child`,
        (element) => ({ height: element.offsetHeight, width: element.offsetWidth }),
      );
      const rem = await logo.evaluate((element) =>
        parseFloat(getComputedStyle(element.ownerDocument.documentElement).fontSize),
      );
      assert.ok(
        Math.abs(logoBox.height - 3.2 * rem) < 1.5,
        `${device}: logo height follows the agent's 3.2rem (${logoBox.height})`,
      );
      assert.ok(logoBox.width < 250, `${device}: logo is no giant pill (${logoBox.width})`);
    }
    if (shot) {
      await page.setViewportSize({ width: 1440, height: 2600 });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 1440,
        height: 2600,
        deviceScaleFactor: 3,
        mobile: false,
      });
      for (const [id, name] of [
        ['stream', 'v3-b1896-phone.png'],
        ['footer', 'v3-b1897-footer.png'],
      ]) {
        const target = sectionOf('phone', id);
        await target.evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'center' }));
        await page.waitForTimeout(1000);
        const box = await target.boundingBox();
        await page.screenshot({ path: join(shot, name), clip: box });
      }
    }
  },
);
