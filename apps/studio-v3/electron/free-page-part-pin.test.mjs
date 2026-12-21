import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8', import.meta.url));
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const shot = process.env['STUDIO_V3_FREE_PART_PIN_SHOT'];

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const PAGE_HTML = `<header data-section="kopf" class="kopf"><h1>Kopfzeile</h1>
<studio-part ref="anmelden" class="kopf__knopf">Anmelden</studio-part></header>
<section data-section="inhalt" class="inhalt"><p>Inhalt</p></section>`;

const PAGE_CSS = `.kopf { display: flex; justify-content: space-between; align-items: center; padding: 24px; }
.inhalt { height: 300px; }`;

const commentsIn = async (product) => {
  const folder = join(product, 'comments');
  const files = (await readdir(folder).catch(() => [])).filter((file) => file.endsWith('.json'));

  return Promise.all(files.map(async (file) => JSON.parse(await readFile(join(folder, file), 'utf8'))));
};

test(
  'a comment on a studio-part of a free page names the part, beside the section it sits in',
  { timeout: 240_000 },
  async (t) => {
    const project = await mkdtemp(join(tmpdir(), 'studio-v3-free-part-pin-'));
    await cp(fixture, project, { recursive: true });
    const product = join(project, '.ethlete/design/tomflix');
    const start = join(product, 'pages/start');
    await writeFile(join(start, 'page.html'), PAGE_HTML);
    await writeFile(join(start, 'page.css'), PAGE_CSS);
    await writeFile(join(start, 'page.json'), `${JSON.stringify({ free: true }, null, 2)}\n`);
    await writeFile(
      join(product, 'parts.json'),
      JSON.stringify({
        parts: { anmelden: { name: 'Anmelden', kind: 'button', appearance: { variant: 'filled', size: 'md' } } },
      }),
    );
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
    const button = await waitFor(
      () => site().locator('[data-free-body] [data-part-id="anmelden"]').boundingBox(),
      'the expanded part on the design site',
    );

    await page.getByRole('button', { name: 'Kommentar (C)' }).click();
    await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2);
    const label = await page.locator('et-canvas .w-80 .truncate').first().textContent({ timeout: 15_000 });
    assert.match(label, /kopf/iu, 'the comment names the section under the click');
    assert.match(label, /Anmelden/u, 'the comment names the part under the click');
    const text = 'Pin am Knopf';
    const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
    await field.fill(text);
    await page.locator('et-canvas .w-80 et-input input').fill('Eigene Marke');
    await waitFor(
      () => page.getByRole('button', { name: 'Hinzufügen', exact: true }).isEnabled(),
      'comment is ready to add',
      5_000,
    );
    await field.press('Enter');
    const stored = await waitFor(
      async () => (await commentsIn(product)).find((comment) => comment.text === text),
      'the comment is stored',
      15_000,
    );
    assert.equal(stored.partId, 'anmelden');
    assert.equal(stored.sectionId, 'kopf');
    await page.locator(`[data-pin][title="${text}"]`).waitFor({ timeout: 15_000 });
    if (shot) {
      const frame = await canvas().locator('[data-frame-box="page:desktop"]').boundingBox();
      await page.screenshot({
        path: shot,
        clip: { x: frame.x - 40, y: frame.y - 40, width: Math.min(frame.width + 80, 1200), height: 500 },
      });
    }
  },
);
