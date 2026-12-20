import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { caseDir } from './fixtures/case-dir.mjs';

const source = caseDir('STUDIO_V3_LAYOUTS_CASE');
const shots = process.env['STUDIO_V3_LAYOUTS_SHOTS'];
const port = Number(process.env['STUDIO_V3_PORT'] ?? 4681);
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const fakeAgentOf = ({ start }) => `#!/usr/bin/env node
const { cpSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const fixture = (name) => join(${JSON.stringify(fixtures)}, name);
process.stdin.on('data', (chunk) => {
  for (const line of chunk.toString().split('\\n').filter(Boolean)) {
    const text = JSON.parse(line).message.content;
    if (text.includes('Zeichne die Startseite')) {
      const target = join(${JSON.stringify(start)}, 'layouts-round-1');
      cpSync(fixture('tomflix-layouts-round'), target, { recursive: true });
      writeFileSync(join(target, 'kopfleiste.json'), '{ "name": "Kopfleiste", "page": {');
    }
    if (text.includes('Ändere die Serien')) {
      const target = join(${JSON.stringify(start)}, 'serien-round-1');
      writeFileSync(join(${JSON.stringify(start)}, 'changes.json'), JSON.stringify({ asked: ['serien'] }));
      cpSync(fixture('tomflix-serien-round'), target, { recursive: true });
      writeFileSync(join(target, 'raster.json'), '{ "name": "Raster", "section": {');
    }
    process.stdout.write(readFileSync(fixture('agent-reply.jsonl'), 'utf8'));
  }
});
setInterval(() => undefined, 1000);
`;

test(
  'a broken variant file costs only itself: the other two frames show and one can be picked',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-broken-variant-'));
    const project = join(dir, 'project');
    const bin = join(dir, 'bin');
    await cp(source, project, { recursive: true });
    const start = join(project, '.ethlete', 'design', 'tomflix', 'pages', 'start');
    await rm(start, { recursive: true, force: true });
    await mkdir(start, { recursive: true });
    await mkdir(bin);
    await writeFile(join(bin, 'claude'), fakeAgentOf({ start }));
    await chmod(join(bin, 'claude'), 0o755);
    const app = spawn('node', [headless, `--remote-debugging-port=${port + 1000}`], {
      env: {
        ...process.env,
        PATH: `${bin}:${dirname(process.execPath)}:${process.env.PATH}`,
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
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${port + 1000}`), 'CDP');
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
      .filter({ hasText: /tomflix/i })
      .first()
      .click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const input = page.locator('et-chat-panel textarea').last();
    await input.fill('Zeichne die Startseite.');
    await input.press('Enter');

    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));
      return frame &&
        (await frame.locator('[data-frame-box="r1:pille:desktop"]').count()) === 1 &&
        (await frame.locator('[data-frame-box="r1:seitenleiste:desktop"]').count()) === 1
        ? frame
        : null;
    }, 'the two valid variants of the round');
    assert.equal(await root.locator('[data-frame-box^="r1:kopfleiste:"]').count(), 0, 'the broken variant is left out');
    await page.waitForTimeout(1000);
    const refusedLine = page.getByText(/nicht übernommen; es bleibt, wie es war/);
    await page.waitForTimeout(5000);
    assert.equal(await refusedLine.count(), 0, 'no red line while two variants stand');
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1932-1-broken-variant.png') });

    const pilleBox = await root.locator('[data-frame-box="r1:pille:desktop"]').boundingBox();
    await page.mouse.click(pilleBox.x + pilleBox.width / 2, pilleBox.y + Math.min(pilleBox.height / 2, 200));
    await page.getByRole('button', { name: 'Übernehmen' }).click({ timeout: 15_000 });
    const written = await waitFor(
      async () => JSON.parse(await readFile(join(start, 'page.json'), 'utf8')),
      'the picked variant becomes the start page',
    );
    const pille = JSON.parse(await readFile(join(fixtures, 'tomflix-layouts-round', 'pille.json'), 'utf8')).page;
    assert.deepEqual(
      written.sections.map((section) => section.id),
      pille.sections.map((section) => section.id),
      'the start page holds the sections of the picked variant',
    );

    await input.fill('Ändere die Serien.');
    await input.press('Enter');
    await waitFor(
      async () => (await root.locator('[data-frame-box="section:serien:r1:breit:desktop"]').count()) === 1,
      'the valid alternative of the Serien round',
    );
    assert.equal(
      await root.locator('[data-frame-box^="section:serien:r1:raster:"]').count(),
      0,
      'the broken alternative is left out',
    );
    await page.waitForTimeout(5000);
    assert.equal(await refusedLine.count(), 0, 'no red line while an alternative stands');
    await root.locator('[data-frame-box="section:serien:r1:breit:desktop"]').scrollIntoViewIfNeeded();
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1932-1c-broken-alternative.png') });
  },
);
