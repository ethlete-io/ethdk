import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { freePageTreeOf } from './page.mjs';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8', import.meta.url));
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const shots = process.env['STUDIO_V3_NAV_SHOTS'];

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const PAGE_HTML = `<section data-section="kopf" class="kopf">
<strong class="marke">Liga</strong>
<studio-logo class="logo"></studio-logo>
<div etMenu class="mehr"><button et-button etMenuTrigger type="button">Mehr</button><ng-template etMenuSurface><et-menu><a et-menu-item href="/spiele">Spiele</a><a et-menu-item href="/tabelle">Tabelle</a></et-menu></ng-template></div>
<button et-button type="button" class="navi" (click)="navigation.open()"><studio-icon name="home"></studio-icon>Menü</button>
</section>
<section data-section="inhalt" class="inhalt"><h1>Spieltag 14</h1><p>Alle Spiele des Wochenendes.</p></section>`;

const PAGE_SOURCE = `import { Component } from '@angular/core';
import { BUTTON_IMPORTS, createOverlayOpener, defineOverlay, injectBottomSheetStrategy, injectRightSheetStrategy, OVERLAY_CONTENT_IMPORTS } from '@ethlete/components';

@Component({
  selector: 'app-navigation',
  template: '<et-overlay-main><et-overlay-body><nav><a et-button variant="transparent" href="/start">Start</a><a et-button variant="transparent" href="/kader">Kader</a><a et-button variant="transparent" href="/tickets">Tickets</a></nav></et-overlay-body></et-overlay-main>',
  imports: [BUTTON_IMPORTS, OVERLAY_CONTENT_IMPORTS],
})
class Navigation {}

export class Page {
  protected navigation = createOverlayOpener(defineOverlay({
    component: Navigation,
    strategies: () => [{ strategy: injectBottomSheetStrategy().build() }, { breakpoint: 'md', strategy: injectRightSheetStrategy().build() }],
  }));
}
`;

const PAGE_CSS = `body { margin: 0; background: #10131a; color: #eef2f8; font-family: sans-serif; }
.kopf { display: flex; align-items: center; gap: 12px; padding: 16px 24px; }
.marke { margin-right: auto; font-size: 20px; }
.inhalt { padding: 24px; min-height: 480px; }`;

const TWIN_HTML = `<header data-section="kopf" class="kopf">
<nav class="haupt" data-only="desktop"><a class="link" href="/start">Start</a><a class="link" href="/kader">Kader</a><a class="link" href="/tickets">Tickets</a></nav>
<div etMenu class="navi" data-only="phone"><button et-button etMenuTrigger type="button">Menü</button><ng-template etMenuSurface><et-menu><a et-menu-item href="/start">Start</a><a et-menu-item href="/kader">Kader</a><a et-menu-item href="/tickets">Tickets</a></et-menu></ng-template></div>
</header>`;

test('the render keeps a phone-only SDK menu as phone-only', () => {
  const errors = [];
  const [header] = freePageTreeOf(TWIN_HTML, errors);

  assert.deepEqual(errors, []);
  assert.deepEqual(
    header.children
      .filter((node) => node.kind === 'raw')
      .map(({ tag, attributes }) => [tag, Object.fromEntries(attributes)['data-only']]),
    [
      ['nav', 'desktop'],
      ['div', 'phone'],
    ],
  );
});

const freePageOf = async (product) => {
  const start = join(product, 'pages/start');
  await writeFile(join(start, 'page.html'), PAGE_HTML);
  await writeFile(join(start, 'page.css'), PAGE_CSS);
  await writeFile(join(start, 'page.component.ts'), PAGE_SOURCE);
  await writeFile(join(start, 'page.json'), `${JSON.stringify({ free: true }, null, 2)}\n`);
  const adopted = join(product, 'start/adopted.json');
  await writeFile(adopted, JSON.stringify({ ...JSON.parse(await readFile(adopted, 'utf8')), startseite: 2 }));
};

const insideOf = async (inner, outer) => {
  const [a, b] = [await inner.boundingBox(), await outer.boundingBox()];

  return a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.width <= b.x + b.width + 1 && a.y + a.height <= b.y + b.height + 1;
};

const centerOf = async (locator) => {
  const box = await locator.boundingBox();

  return [box.x + box.width / 2, box.y + box.height / 2];
};

test(
  'a menu and a navigation sheet open their links in the live free page: menu below the button, bottom sheet in the phone frame, side sheet on desktop',
  { timeout: 300_000 },
  async (t) => {
    const project = await mkdtemp(join(tmpdir(), 'studio-v3-nav-families-'));
    await cp(fixture, project, { recursive: true });
    const product = join(project, '.ethlete/design/tomflix');
    await freePageOf(product);
    if (shots) await mkdir(shots, { recursive: true });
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
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /tomflix/i })
      .first()
      .click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const canvas = () => page.frames().find((candidate) => candidate.url().includes('canvas.html'));
    const site = (device) => canvas().locator(`et-design-component-site[data-frame-id="page:${device}"][data-ready]`);
    await waitFor(
      async () => (await site('desktop').count()) === 1 && (await site('phone').count()) === 1,
      'both frames',
    );
    await page.waitForTimeout(1500);
    const urls = async () => [page.url(), (await waitFor(async () => canvas(), 'the canvas frame', 5000)).url()];
    const before = await urls();

    for (const device of ['desktop', 'phone']) {
      const box = canvas().locator(`[data-frame-box="page:${device}"]`);
      const menuButton = site(device).locator('.mehr button[et-button]');
      const sheetButton = site(device).locator('button.navi[et-button]');
      await waitFor(async () => (await menuButton.count()) === 1, `${device}: the menu trigger is an SDK button`);
      const icon = sheetButton.locator('studio-icon');
      assert.match(
        (await icon.getAttribute('style')) ?? '',
        /mask-image: url\("data:image\/svg\+xml/u,
        `${device}: the adopted icon`,
      );
      assert.ok((await icon.boundingBox())?.width > 0, `${device}: the icon has a size`);
      const logo = site(device).locator('studio-logo.logo img');
      assert.match((await logo.getAttribute('src')) ?? '', /^data:image\/svg\+xml/u, `${device}: the adopted logo`);
      if (shots) await box.screenshot({ path: join(shots, `${device}-closed.png`) });

      await page.mouse.dblclick(...(await centerOf(site(device).locator('.marke'))));
      await waitFor(async () => (await box.getAttribute('data-operating')) !== null, `${device}: operate mode`);

      await page.mouse.click(...(await centerOf(menuButton)));
      const items = canvas().locator('et-menu a[et-menu-item]');
      await waitFor(
        async () => (await items.count()) === 2 && (await items.first().isVisible()),
        `${device}: the open menu`,
      );
      assert.deepEqual(await items.allTextContents(), ['Spiele', 'Tabelle']);
      assert.ok(await insideOf(canvas().locator('et-menu'), box), `${device}: the menu opens inside its frame`);
      if (shots) await page.screenshot({ path: join(shots, `${device}-menu-open.png`) });
      await page.keyboard.press('Escape');
      await waitFor(async () => (await items.count()) === 0, `${device}: Escape closes the menu`);
      assert.notEqual(
        await box.getAttribute('data-operating'),
        null,
        `${device}: Escape on the menu keeps operate mode`,
      );

      await page.mouse.click(...(await centerOf(menuButton)));
      await waitFor(
        async () => (await items.count()) === 2 && (await items.first().isVisible()),
        `${device}: the menu again`,
      );
      await page.mouse.click(...(await centerOf(items.nth(1))));
      await page.waitForTimeout(500);
      assert.deepEqual(await urls(), before, `${device}: a menu link does not navigate`);
      await waitFor(async () => (await items.count()) === 0, `${device}: a click on a link closes its menu`, 10_000);

      await page.mouse.click(...(await centerOf(sheetButton)));
      const sheet = canvas().locator(`.et-overlay--${device === 'phone' ? 'bottom' : 'right'}-sheet`);
      const links = sheet.locator('et-overlay-body a');
      await waitFor(
        async () => (await links.count()) === 3 && (await links.first().isVisible()),
        `${device}: the open sheet`,
      );
      assert.deepEqual(await links.allTextContents(), ['Start', 'Kader', 'Tickets']);
      await page.waitForTimeout(600);
      assert.ok(await insideOf(sheet, box), `${device}: the sheet opens inside its frame`);
      if (shots) await page.screenshot({ path: join(shots, `${device}-sheet-open.png`) });
      await page.mouse.click(...(await centerOf(links.nth(1))));
      await page.waitForTimeout(500);
      assert.deepEqual(await urls(), before, `${device}: a sheet link does not navigate`);
      await page.keyboard.press('Escape');
      await waitFor(async () => (await sheet.count()) === 0, `${device}: Escape closes the sheet`);
      assert.notEqual(
        await box.getAttribute('data-operating'),
        null,
        `${device}: Escape on the sheet keeps operate mode`,
      );
      await page.keyboard.press('Escape');
      await waitFor(
        async () => (await box.getAttribute('data-operating')) === null,
        `${device}: the next Escape ends operate mode`,
      );
    }
  },
);
