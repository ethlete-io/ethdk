import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { bitmapDiffOf } from './fixtures/bitmap-diff.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { stopApp } from './fixtures/stop-app.mjs';
import { chromium } from 'playwright';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8', import.meta.url));
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const shotDir = process.env['STUDIO_V3_PICK_SHOTS'];
const givenCase = process.env['STUDIO_V3_PICK_CASE'];
const [givenRound, givenVariant] = (process.env['STUDIO_V3_PICK'] ?? '3/liste').split('/');
const SPLIT_PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const DEVICES = ['desktop', 'phone'];

const LIST_HTML = `<header data-section="kopf" class="kopf"><h1>Start</h1></header>
<section data-section="reihe" class="reihe"><div class="chips">@for (one of genres(); track one.genre) {<p class="chip px-4" [attr.data-row]="one.genre">{{ one.genre }}</p>}</div></section>
`;
const LIST_CSS = `.kopf { padding: 24px; } .chips { display: flex; flex-wrap: wrap; gap: 12px; padding: 24px; } .chip { border: 1px solid currentColor; }
@media (max-width: 600px) { .kopf { padding: 8px; } }`;

const NEXT_HTML = `<main data-section="neu" data-name="Neu" class="neu"><h1 class="text-4xl">Zweite Runde</h1><p>Die Seite nach dem zweiten Übernehmen.</p></main>
`;

const bitmapOf = async (png) => {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

  return { width: info.width, height: info.height, bitmap: data };
};

const writeList = async (product) => {
  const round = join(product, 'pages/start/layouts-round-3');
  await mkdir(round);
  await writeFile(join(round, 'liste.html'), LIST_HTML);
  await writeFile(join(round, 'liste.css'), LIST_CSS);
  await writeFile(join(round, 'liste.json'), JSON.stringify({ name: 'Liste', why: 'Eine Reihe.', recommended: true }));
};

const writeSplitPage = (id) => async (product) => {
  for (const part of ['pages', 'assets', 'foundations']) {
    await rm(join(product, part), { recursive: true, force: true });
    await cp(join(SPLIT_PAGES, id, part), join(product, part), { recursive: true }).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
};

const CASES = givenCase
  ? [{ title: givenVariant, roundNumber: givenRound, variant: givenVariant, write: () => undefined }]
  : [
      { title: 'liste', roundNumber: '3', variant: 'liste', write: writeList },
      { title: 'tischlerei', roundNumber: '1', variant: 'seite', write: writeSplitPage('tischlerei') },
      { title: 'lagerleitstand', roundNumber: '1', variant: 'seite', write: writeSplitPage('lagerleitstand') },
    ];

for (const { title, roundNumber, variant, write } of CASES) {
  test(
    `${title}: a picked Angular variant looks the same as the page after the pick, split into its Bausteine; a newer round replaces it`,
    { timeout: 300_000 },
    async (t) => {
      const work = await mkdtemp(join(tmpdir(), 'studio-v3-pick-work-'));
      const project = copyOfCase('STUDIO_V3_PICK_CASE', 'studio-v3-pick-', fixture);
      const product = join(project, '.ethlete/design/tomflix');
      const start = join(product, 'pages/start');
      await write(product);
      const bin = join(work, 'bin');
      await mkdir(bin);
      await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
      await chmod(join(bin, 'claude'), 0o755);
      const port = await appPort('STUDIO_V3_PORT');
      const cdpPort = await freePort();
      const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
        env: {
          ...process.env,
          PATH: `${bin}${delimiter}${process.env.PATH}`,
          XDG_CONFIG_HOME: join(work, 'config'),
          CLAUDE_CONFIG_DIR: join(work, 'claude-config'),
          FAKE_AGENT_PROJECT: project,
          STUDIO_V3_PROJECT: project,
          STUDIO_V3_PORT: String(port),
          STUDIO_V3_RECORD: '',
        },
        stdio: 'ignore',
        detached: true,
      });
      t.after(async () => {
        await stopApp(app);
        await rm(work, { recursive: true, force: true });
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
      await waitFor(() => canvas()?.locator('[data-frame-box]').count(), 'the canvas frames');
      await page.setViewportSize({ width: 1400, height: 6500 });
      await page.locator('iframe[src*="canvas.html"]').evaluate((iframe) => {
        iframe.popover = 'manual';
        iframe.showPopover();
        iframe.style.cssText =
          'position:fixed;inset:0;width:100vw;height:100vh;max-width:none;border:0;margin:0;padding:0';
      });

      await canvas().addStyleTag({
        content: `:has(> [data-frame-box]) { transform: none !important; }
[data-frame-scroll] { clip-path: none !important; }`,
      });

      // Both frames are drawn at scale 1 in the same place: a different canvas zoom or offset would change the
      // anti-aliasing, and Studio cuts the lower edge of a frame by up to one screen pixel of the real zoom.
      const shotOf = async (frameId, name) => {
        const site = canvas().locator(`[data-frame-id="${frameId}"][data-ready]`);
        await waitFor(() => site.count(), `${frameId} on the canvas`);
        const box = canvas().locator(`[data-frame-box="${frameId}"]`);
        await box.evaluate(async (element) => {
          await document.fonts.ready;
          await Promise.all([...element.querySelectorAll('img')].map((image) => image.decode().catch(() => undefined)));
          for (const other of element.parentElement.querySelectorAll('[data-frame-box]'))
            other.style.visibility = other === element ? 'visible' : 'hidden';
          element.style.setProperty('left', '0px', 'important');
          element.style.setProperty('top', '0px', 'important');
          element.style.setProperty('transform', 'none', 'important');
        });
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const png = await box.screenshot({ animations: 'disabled' });
        if (shotDir) await writeFile(join(shotDir, `${name}.png`), png);
        await box.evaluate((element) => {
          for (const name of ['left', 'top', 'transform']) element.style.removeProperty(name);
        });

        return bitmapOf(png);
      };

      const before = {};
      for (const device of DEVICES)
        before[device] = await shotOf(`r${roundNumber}:${variant}:${device}`, `before-${title}-${device}`);

      const request = { key: 'tomflix', productId: 'tomflix' };
      await page.evaluate(
        async ({ request, round, id }) => {
          window.pickEvents = [];
          window.studioV3.onEvent((event) => window.pickEvents.push(event));
          window.studioV3.watchProduct(request);
          await window.studioV3.adopt({ ...request, step: 'startseite', round, id, text: 'Startseite übernommen.' });
        },
        { request, round: Number(roundNumber), id: variant },
      );
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await waitFor(async () => {
        const events = await page.evaluate(() => window.pickEvents.filter(({ type }) => type === 'busy'));

        return events.length && !events.at(-1).busy;
      }, 'the turns after the pick to end');

      if (title !== 'liste')
        for (const device of DEVICES)
          await waitFor(
            () =>
              canvas()
                .locator(`html:not([data-frames-loading]) [data-frame-id="page:${device}"] [studio-component-baustein]`)
                .count(),
            `the named Bausteine on the page (${device})`,
          );

      const after = {};
      for (const device of DEVICES) after[device] = await shotOf(`page:${device}`, `after-${title}-${device}`);
      const diffs = Object.fromEntries(
        DEVICES.map((device) => [device, { ...bitmapDiffOf(before[device], after[device]) }]),
      );
      t.diagnostic(JSON.stringify(diffs));
      const hosts = await canvas().locator('[data-design-host^="page:"]').count();
      const chat = await page.evaluate(() =>
        window.pickEvents.filter(({ type }) => type === 'text' || type === 'status').map(({ text }) => text),
      );
      t.diagnostic(JSON.stringify({ hosts, chat: [...new Set(chat)] }));

      assert.deepEqual(JSON.parse(await readFile(join(start, 'page.json'), 'utf8')), { free: true, split: true });
      assert.equal(hosts, 2, 'both page frames draw as Angular components');
      assert.deepEqual(
        chat.filter((text) => /Bausteine|freie Seite/u.test(text)),
        [],
      );
      const idsIn = async (dir) => (await readdir(join(product, dir)).catch(() => [])).sort();
      const drawn = await readFile(join(start, `layouts-round-${roundNumber}`, `${variant}.html`), 'utf8');
      const sections = [...drawn.matchAll(/\sdata-section="([^"]+)"/gu)].map(([, id]) => id);
      assert.deepEqual(await idsIn('elements'), [...sections].sort());
      const tree = await page.locator('[role="treeitem"]').allInnerTexts();
      t.diagnostic(
        JSON.stringify({ components: await idsIn('components'), tree: tree.map((line) => line.split('\n')[0]) }),
      );
      for (const device of DEVICES) assert.ok(diffs[device].same, `${device}: ${JSON.stringify(diffs[device])}`);

      const picked = await readFile(join(start, 'page.html'), 'utf8');
      const next = Number(roundNumber) + 1;
      const nextRound = join(start, `layouts-round-${next}`);
      await mkdir(nextRound);
      await writeFile(join(nextRound, 'neu.html'), NEXT_HTML);
      await writeFile(join(nextRound, 'neu.css'), '.neu { padding: 48px; }');
      await writeFile(
        join(nextRound, 'neu.json'),
        JSON.stringify({ name: 'Neu', why: 'Eine neue Seite.', recommended: true }),
      );
      for (const device of DEVICES)
        await waitFor(
          () => canvas().locator(`[data-frame-id="r${next}:neu:${device}"][data-ready]`).count(),
          `the second round beside the page (${device})`,
        );
      await page.evaluate(
        ({ request, round }) =>
          window.studioV3.adopt({ ...request, step: 'startseite', round, id: 'neu', text: 'Startseite übernommen.' }),
        { request, round: next },
      );
      for (const device of DEVICES) {
        await waitFor(
          () => canvas().locator(`[data-frame-id="page:${device}"][data-ready]`, { hasText: 'Zweite Runde' }).count(),
          `the replaced page (${device})`,
        );
        await shotOf(`page:${device}`, `second-pick-${title}-${device}`);
      }
      assert.equal(await canvas().locator('[data-design-host^="page:"]').count(), 2);
      assert.deepEqual(await idsIn('elements'), ['neu']);
      assert.match(await readFile(join(product, 'elements/neu/neu.html'), 'utf8'), /Zweite Runde/u);
      assert.equal(await readFile(join(start, 'previous/page.html'), 'utf8'), picked);
    },
  );
}
