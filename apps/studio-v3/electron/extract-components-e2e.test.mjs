import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { copyFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { EXTRACT_DONE_TEXT } from './extract.mjs';
import { FRAME_MIN_H } from '../src/app/canvas-layout.ts';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8', import.meta.url));
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const shotDir = process.env['STUDIO_V3_EXTRACT_SHOTS'];
const work = mkdtempSync(join(tmpdir(), 'studio-v3-extract-work-'));
after(() => rmSync(work, { recursive: true, force: true }));
const bin = join(work, 'bin');
mkdirSync(bin);
writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
chmodSync(join(bin, 'claude'), 0o755);

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const adoptedByHand = async (product) => {
  const start = join(product, 'pages/start');
  await copyFile(join(start, 'layouts-round-2/stoebern.html'), join(start, 'page.html'));
  await copyFile(join(start, 'layouts-round-2/stoebern.css'), join(start, 'page.css'));
  await writeFile(join(start, 'page.json'), `${JSON.stringify({ free: true }, null, 2)}\n`);
  const adopted = join(product, 'start/adopted.json');
  await writeFile(adopted, JSON.stringify({ ...JSON.parse(await readFile(adopted, 'utf8')), startseite: 2 }));
};

const withPickedPage = async ({ extract = '', picked = true }, check) => {
  const project = copyOfCase('STUDIO_V3_EXTRACT_CASE', 'studio-v3-extract-', fixture);
  const product = join(project, '.ethlete/design/tomflix');
  if (!picked) await adoptedByHand(product);
  const port = await appPort('STUDIO_V3_PORT');
  const cdpPort = await freePort();
  const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
    env: {
      ...process.env,
      PATH: `${bin}${delimiter}${process.env.PATH}`,
      XDG_CONFIG_HOME: join(work, `config-${cdpPort}`),
      CLAUDE_CONFIG_DIR: join(work, 'claude-config'),
      FAKE_AGENT_PROJECT: project,
      FAKE_AGENT_EXTRACT: extract,
      STUDIO_V3_PROJECT: project,
      STUDIO_V3_PORT: String(port),
      STUDIO_V3_RECORD: '',
    },
    stdio: 'ignore',
    detached: true,
  });
  const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
  try {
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
    const explorer = page.getByRole('navigation', { name: 'Explorer' });
    await explorer.locator('.et-tree-node-label').first().waitFor({ timeout: 60_000 });

    const request = { key: 'extract-e2e', productId: 'tomflix' };
    await page.evaluate((request) => {
      window.extractEvents = [];
      window.studioV3.onEvent((event) => window.extractEvents.push(event));
      window.studioV3.watchProduct(request);
    }, request);
    if (picked)
      await page.evaluate(
        (request) =>
          window.studioV3.adopt({
            ...request,
            step: 'startseite',
            round: 2,
            id: 'stoebern',
            text: 'Startseite „Stöbern“ übernommen.',
          }),
        request,
      );
    await check({ page, explorer, product, project });
  } finally {
    await browser.close().catch(() => undefined);
    await stopApp(app);
    rmSync(project, { recursive: true, force: true });
  }
};

const composedOf = async (product) => {
  const json = JSON.parse(await readFile(join(product, 'pages/start/page.json'), 'utf8'));

  return json.composed && !json.pending ? json : null;
};

const rowsOf = (explorer) =>
  explorer.locator('.et-tree-node-label').evaluateAll((labels) =>
    labels.map((label) => ({
      name: label.querySelector('[title]')?.textContent.trim(),
      note: label.querySelector('.text-xs')?.textContent.trim() ?? null,
      height: label.getBoundingClientRect().height,
    })),
  );

test(
  'picking a free start page lifts its repeated structures into components in one agent turn, listed with their use count',
  { timeout: 240_000 },
  async () => {
    await withPickedPage({}, async ({ page, explorer, product }) => {
      const roundHtml = await readFile(join(product, 'pages/start/layouts-round-2/stoebern.html'), 'utf8');
      const pageJson = await waitFor(async () => {
        const json = JSON.parse(await readFile(join(product, 'pages/start/page.json'), 'utf8'));

        return json.composed && !json.pending ? json : null;
      }, 'composed page.json');
      assert.equal(pageJson.free, undefined);
      const folders = async (dir) =>
        (await readdir(join(product, dir), { withFileTypes: true })).filter((entry) => entry.isDirectory()).length;
      assert.equal(await folders('elements'), 10);
      assert.equal(await folders('components'), 8);
      assert.equal(await readFile(join(product, 'pages/start/free.html'), 'utf8'), roundHtml);
      await assert.rejects(readdir(join(product, 'pages/start/extract')));
      assert.match(await readFile(join(product, 'elements/titelbild/titelbild.html'), 'utf8'), /<studio-use /u);

      const listed = await waitFor(async () => {
        const all = await rowsOf(explorer);
        const at = all.findIndex(({ name }) => name === 'Bausteine');

        return at >= 0 && all.length >= at + 19 ? all.slice(at, at + 19) : null;
      }, 'Bausteine rows');
      const components = listed.filter(({ note }) => note && /^\d+×$/u.test(note));
      assert.equal(components.length, 8, JSON.stringify(listed));
      assert.ok(
        components.some(({ name, note }) => name === 'Poster' && note === '15×'),
        JSON.stringify(components),
      );
      assert.equal(listed.slice(1).filter(({ note }) => note === null).length, 10, JSON.stringify(listed));
      assert.ok(
        listed.every(({ height }) => height <= listed[0].height + 1),
        JSON.stringify(listed.map(({ height }) => height)),
      );
      const cut = await explorer
        .locator('.et-tree-node-label span')
        .evaluateAll((spans) =>
          spans.filter((span) => span.scrollWidth > span.clientWidth).map((span) => span.textContent.trim()),
        );
      assert.deepEqual(cut, [], 'every explorer label fits the panel');

      await explorer.locator('.et-tree-node-label').filter({ hasText: 'Weiterschauen-Karte' }).click();
      const canvas = () => page.frames().find((candidate) => candidate.url().includes('canvas.html'));
      const alone = await waitFor(async () => {
        const boxes = await canvas()
          .locator('[data-frame-box]')
          .evaluateAll((frames) => frames.map((f) => f.dataset.frameBox));
        if (!boxes.every((id) => id.startsWith('component-weiterschauen-karte:'))) return null;
        const counts = await canvas()
          .locator('iframe[data-free-page]')
          .evaluateAll((frames) =>
            frames.map((frame) => ({
              cards: frame.contentDocument?.querySelectorAll('.tf-weiter__karte').length ?? 0,
              sections: frame.contentDocument?.querySelectorAll('[data-section]').length ?? 0,
            })),
          );

        return counts.length === 2 && counts.every(({ cards }) => cards === 1) ? { boxes, counts } : null;
      }, 'the Weiterschauen-Karte alone on the canvas');
      assert.deepEqual(alone.boxes, ['component-weiterschauen-karte:desktop', 'component-weiterschauen-karte:phone']);
      assert.ok(
        alone.counts.every(({ sections }) => sections === 1),
        JSON.stringify(alone.counts),
      );
      assert.match(
        await page.locator('[data-canvas-header]').innerText(),
        /^tomflix \/\s*Startseite\s*\/ Weiterschauen-Karte$/u,
      );
      assert.equal(await page.locator('aside span[title]').first().innerText(), 'Projekt');
      const heights = await canvas()
        .locator('[data-frame-box]')
        .evaluateAll((frames) => frames.map((f) => Number.parseFloat(f.style.height)));
      assert.ok(
        heights.every((height) => height < FRAME_MIN_H),
        JSON.stringify(heights),
      );
      const said = await page.evaluate(() =>
        window.extractEvents.filter((event) => event.type === 'text').map((event) => event.text),
      );
      assert.equal(said.at(-1), EXTRACT_DONE_TEXT, JSON.stringify(said));
      if (shotDir) {
        await page.setViewportSize({ width: 1440, height: 1300 });
        await page.screenshot({ path: join(shotDir, 'bausteine.png') });
      }
    });
  },
);

test(
  'a component turn that leaves one nav tile out is refused with one chat line and the page stays free',
  { timeout: 240_000 },
  async () => {
    await withPickedPage({ extract: 'drop' }, async ({ page, product }) => {
      const refusal = await waitFor(
        () =>
          page.evaluate(() =>
            window.extractEvents.find(
              (event) => event.type === 'text' && event.text.startsWith('Die Seite bleibt eine freie Seite'),
            ),
          ),
        'refusal line',
      );
      assert.match(refusal.text, /w1 fehlt in titelbild/u);
      assert.equal(
        await page.evaluate(() => window.extractEvents.filter((event) => event.type === 'text').at(-1).text),
        refusal.text,
      );
      const statuses = await page.evaluate(() =>
        window.extractEvents.filter((event) => event.type === 'status').map((event) => event.text),
      );
      assert.ok(
        statuses.some((text) => text.startsWith('Zerlegt die Seite in Bausteine')),
        JSON.stringify(statuses),
      );
      assert.deepEqual(JSON.parse(await readFile(join(product, 'pages/start/page.json'), 'utf8')), { free: true });
      await assert.rejects(readdir(join(product, 'components')));
      await assert.rejects(readdir(join(product, 'pages/start/extract')));
    });
  },
);

test(
  'opening a product whose start page is an adopted free page splits it into Bausteine without a pick',
  { timeout: 240_000 },
  async () => {
    await withPickedPage({ picked: false }, async ({ page, explorer, product }) => {
      await waitFor(() => composedOf(product), 'composed page.json');
      const folders = async (dir) =>
        (await readdir(join(product, dir), { withFileTypes: true })).filter((entry) => entry.isDirectory()).length;
      assert.equal(await folders('elements'), 10);
      assert.equal(await folders('components'), 8);
      const statuses = await page.evaluate(() =>
        window.extractEvents.filter((event) => event.type === 'status').map((event) => event.text),
      );
      assert.ok(
        statuses.some((text) => text.startsWith('Zerlegt die Seite in Bausteine')),
        JSON.stringify(statuses),
      );
      await waitFor(async () => (await rowsOf(explorer)).some(({ name }) => name === 'Bausteine'), 'Bausteine rows');
    });
  },
);
