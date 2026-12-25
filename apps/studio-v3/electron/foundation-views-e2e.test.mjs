import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { directionRoundOf } from './directions.mjs';
import { ICON_NAMES } from './icons.mjs';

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

const openStudio = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-foundation-views-'));
  const project = join(dir, 'project');
  const start = join(project, '.ethlete', 'design', 'product-a', 'start');
  await mkdir(start, { recursive: true });
  await writeFile(
    join(project, '.ethlete', 'design', 'product-a', 'product.json'),
    JSON.stringify({ name: 'Product A' }),
  );
  await cp(new URL('./fixtures/icons-round-1.json', import.meta.url), join(start, 'icons-round-1.json'));
  const adopt = async (fixture, key, folder, file, more = {}) => {
    const data = JSON.parse(await readFile(new URL(`./fixtures/${fixture}.json`, import.meta.url), 'utf8'));
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, file), JSON.stringify({ round: 1, ...data[key][0], ...more }));
  };
  const foundations = join(project, '.ethlete', 'design', 'product-a', 'foundations');
  const round = await readFile(new URL('./fixtures/round-1.json', import.meta.url), 'utf8');
  const direction = { ...directionRoundOf(round, 1).directions[0] };
  delete direction.foundations;
  await writeFile(join(start, 'direction.json'), JSON.stringify({ round: 1, ...direction }));
  await adopt('colors-round-1', 'palettes', join(foundations, 'colors'), 'colors.json');
  await adopt('typography-round-1', 'pairings', join(foundations, 'typography'), 'typography.json');
  await adopt('spacing-round-1', 'scales', join(foundations, 'spacing'), 'spacing.json');
  await adopt('icons-round-1', 'sets', join(foundations, 'icons'), 'icons.json');
  await adopt('logo-round-1', 'logos', join(foundations, 'logo'), 'logo.json', { file: 'logo.svg' });
  await cp(new URL('./fixtures/logo-round-1-a.svg', import.meta.url), join(foundations, 'logo', 'logo.svg'));
  await writeFile(join(start, 'questions.json'), JSON.stringify({ step: 'icons', questions: [] }));
  await writeSplitPage(join(start, '..'));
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
  await page.setViewportSize({ width: 1400, height: 900 });

  return { page, comments: join(start, '..', 'comments') };
};

test(
  'the Icons view shows each set with every icon by name, the Farben view takes a comment on a place',
  { timeout: 240_000 },
  async (t) => {
    const { page, comments } = await openStudio(t);

    const canvas = page.frameLocator('iframe').first();
    await page.getByText('Icons', { exact: true }).first().click({ timeout: 60_000 });
    const sheet = canvas.locator('et-icons-view').first();
    await sheet.waitFor({ state: 'attached', timeout: 60_000 });
    for (const name of ICON_NAMES) assert.ok((await sheet.getByText(name, { exact: true }).count()) === 1, name);
    if (process.env['SHOT']) await page.screenshot({ path: process.env['SHOT'] });

    await page.getByText('Farben', { exact: true }).first().click();
    const place = canvas.locator('et-farben-view [etSiteSection="Rahmen"]').first();
    await place.waitFor({ state: 'attached', timeout: 60_000 });
    const button = page.getByRole('button', { name: 'Kommentar (C)' });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1_000);

    await button.click();
    const box = await place.boundingBox();
    await page.mouse.click(box.x + box.width / 4, box.y + box.height / 2);
    await page.getByRole('textbox', { name: 'Kommentar', exact: true }).fill('Kräftiger');
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    const comment = await waitFor(async () => {
      const [file] = await readdir(comments);

      return JSON.parse(await readFile(join(comments, file), 'utf8'));
    }, 'the comment file');
    assert.equal(comment.section, 'Rahmen');
    assert.equal(comment.text, 'Kräftiger');
  },
);
