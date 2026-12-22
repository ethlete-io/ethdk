import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { caseDir } from './fixtures/case-dir.mjs';

const source = caseDir('STUDIO_V3_LAYOUTS_CASE');
const shots = process.env['STUDIO_V3_LAYOUTS_SHOTS'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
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

const wholeMarkupOf = async (product, html) => {
  let whole = html;
  for (const [host, tag, name, attributes] of html.matchAll(/<([a-z]+) studio-element-([\w-]+)([^>]*)><\/\1>/g)) {
    const inner = await readFile(join(product, 'elements', name, `${name}.html`), 'utf8');
    whole = whole.replace(host, `<${tag}${attributes}>${await wholeMarkupOf(product, inner)}</${tag}>`);
  }
  return whole;
};

const unindented = (markup) => markup.replace(/>\s+</g, '><').trim();

const declarationsOf = (css) => [...css.matchAll(/[\w-]+:\s[^;{}]+(?=;)/g)].map(([declaration]) => declaration).sort();

const elementCssOf = async (product) => {
  const names = await readdir(join(product, 'elements'));
  return Promise.all(
    names.map((name) => readFile(join(product, 'elements', name, `${name}.css`), 'utf8').catch(() => '')),
  );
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
      cpSync(fixture('tomflix-free-round'), target, { recursive: true });
      writeFileSync(join(target, 'kopfleiste.json'), '{ "name": "Kopfleiste", "why": {');
    }
    process.stdout.write(readFileSync(fixture('agent-reply.jsonl'), 'utf8'));
  }
});
setInterval(() => undefined, 1000);
`;

test(
  'a broken variant file of a free-page round costs only itself: the other two frames show and one can be picked',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-broken-variant-'));
    const project = join(dir, 'project');
    const bin = join(dir, 'bin');
    await cp(source, project, { recursive: true });
    const start = join(project, '.ethlete', 'design', 'tomflix', 'pages', 'start');
    await rm(start, { recursive: true, force: true });
    await rm(join(project, '.ethlete', 'design', 'tomflix', 'elements'), { recursive: true, force: true });
    await mkdir(start, { recursive: true });
    await mkdir(bin);
    await writeFile(join(bin, 'claude'), fakeAgentOf({ start }));
    await chmod(join(bin, 'claude'), 0o755);
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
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
    const product = join(start, '..', '..');
    await waitFor(
      async () => JSON.parse(await readFile(join(product, 'start', 'adopted.json'), 'utf8')).startseite === 1,
      'the picked variant becomes the start page',
    );
    const picked = (file) => readFile(join(fixtures, 'tomflix-free-round', file), 'utf8');
    const drawn = (await picked('pille.html'))
      .replace('class="pille"', 'class="fixed top-[16px] left-[50%] flex [translate:-50%] gap-[16px] rounded-[999px]"')
      .replace('class="regale"', 'class="grid gap-[32px] pt-[96px]"')
      .replaceAll(/ class="(?:regal|fuss)"/gu, '');
    assert.equal(
      unindented(await wholeMarkupOf(product, await readFile(join(start, 'page.html'), 'utf8'))),
      unindented(drawn),
      'the start page and its elements together are the markup of the picked variant',
    );
    const css = [await readFile(join(start, 'page.css'), 'utf8'), ...(await elementCssOf(product))].join('\n');
    assert.deepEqual(
      declarationsOf(css),
      [],
      'the start page and its elements carry no css next to the utilities of the picked variant',
    );
  },
);
