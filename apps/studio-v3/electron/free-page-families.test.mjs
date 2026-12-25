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
const shot = process.env['STUDIO_V3_FAMILIES_SHOT'];

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const PAGE_HTML = `<section data-section="familien" class="familien">
<et-tab-group class="reiter" size="md" variant="primary"><et-tab label="Spiele">Alle Spiele</et-tab><et-tab label="Tabelle">Die Tabelle</et-tab><et-tab label="Kader">Der Kader</et-tab></et-tab-group>
<et-accordion-group class="faq"><et-accordion label="Wann geht es los?"><p>Um acht.</p></et-accordion><et-accordion label="Was kostet es?"><p>Nichts.</p></et-accordion></et-accordion-group>
<div class="reihe"><et-badge class="marke" variant="filled">Neu</et-badge><et-chip class="chip">Heimspiel</et-chip><et-avatar class="avatar" size="lg">TB</et-avatar></div>
<et-divider class="trenner" />
<et-breadcrumb class="pfad"><ng-template etBreadcrumbItemTemplate><span etBreadcrumbItem>Start</span></ng-template><ng-template etBreadcrumbItemTemplate><span etBreadcrumbItem>Liga</span></ng-template><ng-template etBreadcrumbItemTemplate><span etBreadcrumbItem>Spieltag 14</span></ng-template></et-breadcrumb>
<et-pagination class="seiten" totalPages="12" size="md" />
</section>`;

const PAGE_CSS = `body { background: #10131a; color: #eef2f8; padding: 24px; }
.familien { display: flex; flex-direction: column; gap: 20px; max-width: 640px; }
.reihe { display: flex; align-items: center; gap: 12px; }`;

const freePageOf = async (product) => {
  const start = join(product, 'pages/start');
  await writeFile(join(start, 'page.html'), PAGE_HTML);
  await writeFile(join(start, 'page.css'), PAGE_CSS);
  await writeFile(join(start, 'page.json'), `${JSON.stringify({ free: true }, null, 2)}\n`);
  const adopted = join(product, 'start/adopted.json');
  await writeFile(adopted, JSON.stringify({ ...JSON.parse(await readFile(adopted, 'utf8')), startseite: 2 }));
};

test(
  'a free page with tabs, accordion, chip, badge, avatar, divider, breadcrumb and pagination renders the live SDK component of each',
  { timeout: 240_000 },
  async (t) => {
    const project = await mkdtemp(join(tmpdir(), 'studio-v3-families-'));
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

    const found = await site().evaluate((host) => {
      const part = (name) => host.querySelector(`[data-free-body] .${name}`);

      return {
        tabs: [part('reiter')?.tagName, host.querySelectorAll('.reiter .et-tab-group__trigger').length],
        accordion: [part('faq')?.tagName, host.querySelectorAll('.faq et-accordion').length],
        badge: part('marke')?.tagName,
        chip: part('chip')?.tagName,
        avatar: part('avatar')?.tagName,
        divider: part('trenner')?.tagName,
        breadcrumb: [part('pfad')?.tagName, host.querySelectorAll('.pfad .et-breadcrumb-slot').length],
        pagination: part('seiten')?.tagName,
        paginationPages: host.querySelectorAll('.seiten li').length > 3,
        panel: host.querySelector('.reiter .et-tab-group__panel')?.textContent.trim(),
        answer: host.querySelector('.faq')?.textContent.includes('Um acht.'),
        tabLabels: [...host.querySelectorAll('.reiter .et-tab-group__trigger')].map((one) => one.textContent.trim()),
      };
    });
    assert.deepEqual(found, {
      tabs: ['ET-TAB-GROUP', 3],
      accordion: ['ET-ACCORDION-GROUP', 2],
      badge: 'ET-BADGE',
      chip: 'ET-CHIP',
      avatar: 'ET-AVATAR',
      divider: 'ET-DIVIDER',
      breadcrumb: ['ET-BREADCRUMB', 3],
      pagination: 'ET-PAGINATION',
      paginationPages: true,
      panel: 'Alle Spiele',
      answer: true,
      tabLabels: ['Spiele', 'Tabelle', 'Kader'],
    });
    if (shot) await canvas().locator('[data-frame-box="page:desktop"]').screenshot({ path: shot });
  },
);
