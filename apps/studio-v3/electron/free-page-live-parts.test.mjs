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
import { readInFrame } from './fixtures/read-in-frame.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8', import.meta.url));
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const shot = process.env['STUDIO_V3_FREE_PAGE_LIVE_SHOT'];

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const PAGE_HTML = `<header data-section="kopf" class="kopf"><h1>Tomflix</h1>
<button et-button type="button" variant="outline" class="kopf__knopf">Anmelden</button></header>
<section data-section="reihe" class="reihe">
<et-carousel itemSize="full"><ng-template [etCarouselSlide]="['Eins', 'Zwei']" let-one><article class="karte">{{ one }}</article></ng-template></et-carousel>
<div etCarousel class="offen"><et-scrollable class="spur" itemSize="full" renderMasks="false" scrollMode="element"><div etCarouselItem><article class="karte">Drei</article></div><div etCarouselItem><article class="karte">Vier</article></div></et-scrollable><button etCarouselPrevious type="button" class="zurueck">Zurück</button></div>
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
  const adopted = join(product, 'start/adopted.json');
  await writeFile(adopted, JSON.stringify({ ...JSON.parse(await readFile(adopted, 'utf8')), startseite: 2 }));
};

test(
  'a free page mounts as a design component: its SDK tags and its own elements as written, no script runs',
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
    const site = () => canvas().locator('et-design-component-site[data-frame-id="page:desktop"][data-ready]');
    await waitFor(async () => (await site().count()) === 1, 'the free page on the canvas');

    const found = await site().evaluate((host) => ({
      iframes: host.querySelectorAll('iframe').length,
      button: host.querySelector('[data-free-body] button[et-button].kopf__knopf')?.textContent.trim(),
      variant: host.querySelector('button.kopf__knopf')?.getAttribute('data-variant'),
      slides: host.querySelectorAll('et-carousel [etcarouselitem]:not([data-clone]) .karte').length,
      headless: {
        track: host.querySelectorAll('.offen et-scrollable.spur [etcarouselitem] .karte').length,
        previous: !!host.querySelector('.offen button[etcarouselprevious].zurueck'),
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
      variant: 'outline',
      slides: 2,
      headless: { track: 2, previous: true },
      heading: 'Tomflix',
      ran: null,
      scripts: 0,
      padding: '24px',
      background: 'rgb(16, 19, 26)',
    });
    const phonePadding = await readInFrame(
      canvas(),
      'et-design-component-site[data-frame-id="page:phone"] .kopf',
      (element) => getComputedStyle(element).paddingTop,
    );
    assert.equal(phonePadding, '8px', 'a width media query of the page answers to the phone frame');
    if (shot) await canvas().locator('[data-frame-box="page:desktop"]').screenshot({ path: shot });
  },
);

const RUNTIME_HTML = `<header data-section="kopf" class="kopf"><h1>Tomflix</h1></header>
@for (id of ids; track id) {
<section [attr.data-section]="id" [attr.data-name]="'Band ' + id" class="band"><p>{{ id }}</p></section>
}`;

test(
  'a section a free page template adds at runtime shows in Explorer and can be selected',
  { timeout: 240_000 },
  async (t) => {
    const project = await mkdtemp(join(tmpdir(), 'studio-v3-free-runtime-'));
    await cp(fixture, project, { recursive: true });
    const product = join(project, '.ethlete/design/tomflix');
    const start = join(product, 'pages/start');
    await writeFile(join(start, 'page.html'), RUNTIME_HTML);
    await writeFile(join(start, 'page.css'), PAGE_CSS);
    await writeFile(join(start, 'page.json'), `${JSON.stringify({ free: true }, null, 2)}\n`);
    const adopted = join(product, 'start/adopted.json');
    await writeFile(adopted, JSON.stringify({ ...JSON.parse(await readFile(adopted, 'utf8')), startseite: 2 }));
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
    const source = join(start, 'page.component.ts');
    const scaffolded = await waitFor(() => readFile(source, 'utf8'), 'the scaffolded page source');
    await writeFile(
      source,
      scaffolded.replace(/\{\s*\}\s*$/u, "{\n  protected readonly ids = ['band-a', 'band-b'];\n}\n"),
    );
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
    const site = () => canvas().locator('et-design-component-site[data-frame-id="page:desktop"][data-ready]');
    await waitFor(
      async () => (await site().locator('[data-free-body] [data-section="band-b"]').count()) === 1,
      'the runtime sections on the canvas',
    );
    const row = page.locator('[role="treeitem"]').filter({ hasText: 'Band band-b' });
    await waitFor(async () => (await row.count()) === 1, 'the runtime section in Explorer');
    await row.first().click();
    await waitFor(
      async () => (await site().locator('.outline-4').count()) === 1,
      'the runtime section marked on the canvas',
    );
    if (shot) await page.screenshot({ path: shot.replace(/\.png$/u, '-runtime.png') });
  },
);
