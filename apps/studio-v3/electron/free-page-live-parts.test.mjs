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

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8', import.meta.url));
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const shot = process.env['STUDIO_V3_FREE_PAGE_LIVE_SHOT'];

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const PAGE_HTML = `<header data-section="kopf" class="kopf"><h1>Tomflix</h1>
<studio-part ref="anmelden" class="kopf__knopf">Anmelden</studio-part></header>
<section data-section="reihe" class="reihe">
<studio-part ref="reihe-karussell"><article class="karte">Eins</article><article class="karte">Zwei</article></studio-part>
<studio-part ref="reihe-headless"><div studio-role="track" class="spur"><article class="karte">Drei</article><article class="karte">Vier</article></div><button studio-role="previous" class="zurueck">Zurück</button></studio-part>
</section>
<script>document.body.dataset.ran = 'yes';</script>`;

const PAGE_CSS = `body { background: #10131a; color: #eef2f8; }
.kopf { display: flex; justify-content: space-between; padding: 24px; }
.karte { height: 120px; background: #2a3242; border-radius: 8px; }
@media (max-width: 600px) { .kopf { padding: 8px; } }`;

const freePageOf = async (product) => {
  const start = join(product, 'pages/start');
  await writeFile(join(start, 'page.html'), PAGE_HTML);
  await writeFile(join(start, 'page.css'), PAGE_CSS);
  await writeFile(join(start, 'page.json'), `${JSON.stringify({ free: true }, null, 2)}\n`);
  await writeFile(
    join(product, 'parts.json'),
    JSON.stringify({
      parts: {
        anmelden: { name: 'Anmelden', kind: 'button', appearance: { variant: 'filled', size: 'md' } },
        'reihe-karussell': { name: 'Reihe', kind: 'carousel', appearance: { itemSize: 'full' } },
        'reihe-headless': { name: 'Reihe offen', kind: 'carousel', tier: 'headless', appearance: { itemSize: 'full' } },
      },
    }),
  );
  const adopted = join(product, 'start/adopted.json');
  await writeFile(adopted, JSON.stringify({ ...JSON.parse(await readFile(adopted, 'utf8')), startseite: 2 }));
};

test(
  'a free page renders in the canvas document: its studio-parts as SDK hosts, its own elements as written, no script runs',
  { timeout: 240_000 },
  async (t) => {
    const project = await mkdtemp(join(tmpdir(), 'studio-v3-free-live-'));
    await cp(fixture, project, { recursive: true });
    const product = join(project, '.ethlete/design/tomflix');
    await freePageOf(product);
    const port = await appPort('STUDIO_V3_PORT');
    const cdpPort = await freePort();
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        XDG_CONFIG_HOME: join(project, '.config'),
        STUDIO_V3_PROJECT: project,
        STUDIO_V3_PORT: String(port),
        STUDIO_V3_RECORD: '',
      },
      stdio: 'ignore',
      detached: true,
    });
    t.after(async () => {
      await stopApp(app);
      await rm(project, { recursive: true, force: true });
    });
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
    t.after(() => browser.close().catch(() => undefined));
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
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const canvas = () => page.frames().find((candidate) => candidate.url().includes('canvas.html'));
    const site = () => canvas().locator('et-free-page-site[data-frame-id="page:desktop"][data-ready]');
    await waitFor(async () => (await site().count()) === 1, 'the free page on the canvas');

    const found = await site().evaluate((host) => ({
      iframes: host.querySelectorAll('iframe').length,
      button: host.querySelector('[data-free-body] button[et-button][data-part-id="anmelden"]')?.textContent.trim(),
      carousel: host.querySelector('[data-free-body] et-carousel[data-part-id="reihe-karussell"]')?.tagName,
      headless: {
        host: !!host.querySelector('[data-part-id="reihe-headless"][data-part-tier="headless"]'),
        track: host.querySelectorAll('[data-part-id="reihe-headless"] et-scrollable [etcarouselitem]').length,
        previous: !!host.querySelector('[data-part-id="reihe-headless"] button[etcarouselprevious].zurueck'),
      },
      heading: host.querySelector('[data-section="kopf"] > h1')?.textContent,
      ran: host.querySelector('[data-free-body]')?.dataset.ran ?? null,
      scripts: host.querySelectorAll('script').length,
      padding: getComputedStyle(host.querySelector('.kopf')).paddingTop,
      background: getComputedStyle(host.querySelector('[data-free-body]')).backgroundColor,
    }));
    assert.deepEqual(found, {
      iframes: 0,
      button: 'Anmelden',
      carousel: 'ET-CAROUSEL',
      headless: { host: true, track: 2, previous: true },
      heading: 'Tomflix',
      ran: null,
      scripts: 0,
      padding: '24px',
      background: 'rgb(16, 19, 26)',
    });
    const phonePadding = await canvas()
      .locator('et-free-page-site[data-frame-id="page:phone"] .kopf')
      .evaluate((element) => getComputedStyle(element).paddingTop);
    assert.equal(phonePadding, '8px', 'a width media query of the page answers to the phone frame');
    if (shot) await canvas().locator('[data-frame-box="page:desktop"]').screenshot({ path: shot });
  },
);
