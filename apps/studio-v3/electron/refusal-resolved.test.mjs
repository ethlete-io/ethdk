import './fixtures/agent-free-path.mjs';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';

const source = fileURLToPath(new URL('./fixtures/video-logo-project', import.meta.url));
const shot = process.env['STUDIO_V3_REFUSAL_SHOT'];
const port = Number(process.env['STUDIO_V3_PORT'] ?? 4646);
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

const pageFixture = JSON.parse(readFileSync(new URL('./fixtures/video-logo-page.json', import.meta.url), 'utf8'));
const tickerSection = {
  id: 'ticker',
  name: 'Ticker',
  purpose: 'Eine Zeile mit Kurzmeldungen.',
  why: 'Kurzmeldungen ohne Platz am Rand.',
  html: '<section class="ticker"><div class="strip"><p class="lead">Heute im Ticker</p><p class="gone">Weit draußen</p></div></section>',
  css: '.ticker{padding:var(--space-4) var(--space-7) 0}.strip{display:flex;overflow:hidden;max-width:20rem}.lead{flex:none;width:20rem;margin:0}.gone{flex:none;margin:0}',
};
const page = {
  ...pageFixture,
  sections: [...pageFixture.sections.slice(0, -1), tickerSection, ...pageFixture.sections.slice(-1)],
};
const dataFixtures = fileURLToPath(new URL('./fixtures/cut-text-data', import.meta.url));
const PRODUCT = 'product-a';
const MISSING = 'es fehlt data/news.json';

test('a refusal leaves the chat once its data file joins an existing data folder', { timeout: 240_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-cut-text-'));
  const project = join(dir, 'project');
  await cp(source, project, { recursive: true });
  const productDir = join(project, '.ethlete/design', PRODUCT);
  await mkdir(join(productDir, 'pages/start'), { recursive: true });
  await writeFile(join(productDir, 'pages/start/page.json'), JSON.stringify(page));
  await mkdir(join(productDir, 'data'), { recursive: true });
  for (const file of await readdir(dataFixtures)) {
    if (file !== 'news.json') await cp(join(dataFixtures, file), join(productDir, 'data', file));
  }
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
  const studio = await waitFor(
    async () =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((candidate) => candidate.url().startsWith('http')),
    'Studio window',
  );
  await studio.setViewportSize({ width: 1440, height: 900 });
  const missing = () => studio.getByText(MISSING).count();

  await studio.locator('et-select').first().click({ timeout: 90_000 });
  await studio
    .locator('et-select-option')
    .filter({ hasText: new RegExp(PRODUCT.replace('-', '.?'), 'i') })
    .first()
    .click();
  await studio.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  await waitFor(async () => (await missing()) > 0, 'the refusal for the missing data file');
  if (shot) await studio.screenshot({ path: shot.replace('.png', '-before.png') });

  await cp(join(dataFixtures, 'news.json'), join(productDir, 'data/news.json'));
  await waitFor(async () => (await missing()) === 0, 'the refusal gone after the data file exists', 30_000);
  if (shot) await studio.screenshot({ path: shot });
});
