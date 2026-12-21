import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { appendFile, copyFile, readdir, readFile, writeFile } from 'node:fs/promises';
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

const perDevice = fileURLToPath(new URL('./fixtures/b1989-per-breakpoint', import.meta.url));
const bodyOverflow = fileURLToPath(new URL('./fixtures/b1999-body-overflow', import.meta.url));

// A stray end tag does not parse as an Angular template, so the page gets no component and Studio still splits it.
const STRAY_TAG = '</b>';

const adoptedByHand = async (product, pageFiles) => {
  const start = join(product, 'pages/start');
  await copyFile(pageFiles?.html ?? join(start, 'layouts-round-2/stoebern.html'), join(start, 'page.html'));
  if (pageFiles) await appendFile(join(start, 'page.html'), STRAY_TAG);
  await copyFile(pageFiles?.css ?? join(start, 'layouts-round-2/stoebern.css'), join(start, 'page.css'));
  await writeFile(join(start, 'page.json'), `${JSON.stringify({ free: true }, null, 2)}\n`);
  const adopted = join(product, 'start/adopted.json');
  await writeFile(adopted, JSON.stringify({ ...JSON.parse(await readFile(adopted, 'utf8')), startseite: 2 }));
};

const withPickedPage = async ({ extract = '', picked = true, pageFiles = null, lifted = '' }, check) => {
  const project = copyOfCase('STUDIO_V3_EXTRACT_CASE', 'studio-v3-extract-', fixture);
  const product = join(project, '.ethlete/design/tomflix');
  await appendFile(join(product, 'pages/start/layouts-round-2/stoebern.html'), STRAY_TAG);
  if (!picked) await adoptedByHand(product, pageFiles);
  const port = await appPort('STUDIO_V3_PORT');
  const cdpPort = await freePort();
  const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
    env: {
      ...process.env,
      PATH: `${bin}${delimiter}${process.env.PATH}`,
      XDG_CONFIG_HOME: join(work, `config-${cdpPort}`),
      CLAUDE_CONFIG_DIR: join(work, 'claude-config'),
      FAKE_AGENT_PROJECT: project,
      FAKE_AGENT_TURN_LOG: join(work, `turns-${cdpPort}.log`),
      FAKE_AGENT_EXTRACT: extract,
      FAKE_AGENT_EXTRACT_FIXTURE: lifted,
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
    await check({ page, explorer, product, project, turns: join(work, `turns-${cdpPort}.log`) });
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
      assert.equal(
        await readFile(join(product, 'pages/start/free.css'), 'utf8'),
        await readFile(join(product, 'pages/start/layouts-round-2/stoebern.css'), 'utf8'),
      );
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
          .locator('[data-free-page] [data-free-body]')
          .evaluateAll((bodies) =>
            bodies.map((body) => ({
              cards: body.querySelectorAll('.tf-weiter__karte').length,
              sections: body.querySelectorAll('[data-section]').length,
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

test('every element and component opened alone fits its frame without a scrollbar', { timeout: 240_000 }, async () => {
  await withPickedPage({}, async ({ page, explorer, product }) => {
    await waitFor(() => composedOf(product), 'composed page.json');
    const listed = await waitFor(async () => {
      const all = await rowsOf(explorer);
      const at = all.findIndex(({ name }) => name === 'Bausteine');

      return at >= 0 && all.length >= at + 19 ? all.slice(at + 1, at + 19) : null;
    }, 'Bausteine rows');
    const canvas = () => page.frames().find((candidate) => candidate.url().includes('canvas.html'));
    const overflowOf = () =>
      canvas()
        .locator('[data-frame-scroll]')
        .evaluateAll((scrollers) =>
          scrollers.map((scroller) => ({
            id: scroller.dataset.frameScroll,
            scrollWidth: scroller.scrollWidth,
            clientWidth: scroller.clientWidth,
            scrollHeight: scroller.scrollHeight,
            clientHeight: scroller.clientHeight,
            bar: scroller.offsetWidth - scroller.clientWidth,
            ready: !!scroller.querySelector('et-free-page-site[data-ready]'),
          })),
        );
    for (const { name } of listed) {
      await explorer
        .locator('.et-tree-node-label')
        .filter({ has: page.locator(`[title="${name}"]`) })
        .first()
        .click();
      const frames = await waitFor(async () => {
        const found = await overflowOf();

        return found.length && found.every(({ ready }) => ready) ? found : null;
      }, `${name} alone on the canvas`);
      await new Promise((resolve) => setTimeout(resolve, 500));
      const settled = await overflowOf();
      if (shotDir) await page.screenshot({ path: join(shotDir, `alone-${name}.png`) });
      assert.ok(frames.length > 0);
      for (const frame of settled) {
        assert.equal(frame.bar, 0, `${name}: ${frame.id} shows a scrollbar ${JSON.stringify(frame)}`);
        assert.ok(frame.scrollHeight <= frame.clientHeight, `${name}: ${frame.id} overflows ${JSON.stringify(frame)}`);
      }
    }
  });
});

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

test(
  'a component used on one device only shows alone in that device frame, one used on both in each frame with its own use',
  { timeout: 240_000 },
  async () => {
    await withPickedPage(
      {
        picked: false,
        pageFiles: { html: join(perDevice, 'bar-wrapped/page.html'), css: join(perDevice, 'page.css') },
        lifted: join(perDevice, 'lift'),
      },
      async ({ page, explorer, product, turns }) => {
        await waitFor(() => composedOf(product), 'composed page.json');
        assert.match(await readFile(join(product, 'elements/finden/finden.html'), 'utf8'), /<studio-use part="suche"/u);
        const labelOf = (name) =>
          explorer.locator('.et-tree-node-label').filter({ has: page.locator(`[title="${name}"]`) });
        await labelOf('Navigationsleiste').waitFor({ timeout: 60_000 });
        for (const name of ['Navigationsleiste', 'Leiste']) {
          assert.equal(await labelOf(name).locator('[data-only="phone"]').count(), 1, `${name} carries the phone mark`);
        }
        assert.equal(await labelOf('Suche').locator('[data-only]').count(), 0, 'Suche exists on both devices');
        if (shotDir) await explorer.screenshot({ path: join(shotDir, 'per-device-tree.png') });

        const canvas = () => page.frames().find((candidate) => candidate.url().includes('canvas.html'));
        const framesOf = (id) =>
          waitFor(async () => {
            const frames = await canvas()
              .locator('[data-frame-box]')
              .evaluateAll((boxes) =>
                boxes.map((box) => ({
                  id: box.dataset.frameBox,
                  height: Number.parseFloat(box.style.height),
                  forms: box.querySelectorAll('[data-free-body] form').length,
                  bars: box.querySelectorAll('[data-free-body] nav.leiste').length,
                  ready: !!box.querySelector('et-free-page-site[data-ready]'),
                })),
              );

            return frames.length && frames.every((frame) => frame.id.startsWith(`component-${id}:`) && frame.ready)
              ? frames
              : null;
          }, `${id} alone on the canvas`);

        await labelOf('Suche').click();
        const search = await framesOf('suche');
        assert.deepEqual(
          search.map(({ id, forms }) => [id, forms]),
          [
            ['component-suche:desktop', 1],
            ['component-suche:phone', 1],
          ],
        );
        assert.ok(
          search.every(({ height }) => height > 0),
          JSON.stringify(search),
        );
        if (shotDir) await page.screenshot({ path: join(shotDir, 'per-device-suche.png') });

        await labelOf('Navigationsleiste').click();
        const bar = await framesOf('leiste-bar');
        assert.deepEqual(
          bar.map(({ id, bars }) => [id, bars]),
          [['component-leiste-bar:phone', 1]],
        );
        await waitFor(async () => {
          const [{ height }] = await framesOf('leiste-bar');

          return height === 64;
        }, 'the bar frame 64 tall');
        if (shotDir) await page.screenshot({ path: join(shotDir, 'per-device-leiste.png') });

        await labelOf('Leiste').click();
        const element = await framesOf('leiste');
        assert.deepEqual(
          element.map(({ id, bars }) => [id, bars]),
          [['component-leiste:phone', 1]],
        );
        const context = page.getByText(/^Im Kontext:/u);
        await context.filter({ hasText: 'Startseite › Leiste' }).waitFor();
        if (shotDir) await page.screenshot({ path: join(shotDir, 'element-leiste-phone-only.png') });
        await page.getByLabel('Nachricht an den Agent').fill('Mach die Leiste höher');
        await page.keyboard.press('Enter');
        const sent = await waitFor(async () => {
          const log = await readFile(turns, 'utf8');

          return log.includes('Mach die Leiste höher') ? log : null;
        }, 'the turn reached the agent');
        assert.match(sent, /Gezeigt in Studio: Startseite › Leiste \(Abschnitt leiste\)/u);

        await labelOf('Neu').click();
        const both = await framesOf('neu');
        assert.deepEqual(
          both.map(({ id }) => id),
          ['component-neu:desktop', 'component-neu:phone'],
        );
        if (shotDir) await page.screenshot({ path: join(shotDir, 'element-neu-both.png') });

        await labelOf('Suche').click();
        await framesOf('suche');
        await page
          .getByText(/^Im Kontext:/u)
          .filter({ hasText: 'Startseite › Suche' })
          .waitFor();
        await explorer.locator('.et-tree-node-label').filter({ hasText: 'Startseite' }).first().click();
        await page
          .getByText(/^Im Kontext:/u)
          .filter({ hasText: /Startseite ›/u })
          .waitFor({ state: 'detached' });
      },
    );
  },
);

test(
  'an element opened alone whose page clips body overflow-x and holds a child below its section shows all of it without a scrollbar',
  { timeout: 240_000 },
  async () => {
    await withPickedPage(
      {
        picked: false,
        pageFiles: { html: join(bodyOverflow, 'page.html'), css: join(bodyOverflow, 'page.css') },
        lifted: join(perDevice, 'lift'),
      },
      async ({ page, explorer, product }) => {
        await waitFor(() => composedOf(product), 'composed page.json');
        await waitFor(async () => (await rowsOf(explorer)).some(({ name }) => name === 'Bausteine'), 'Bausteine rows');
        const label = explorer.locator('.et-tree-node-label').filter({ has: page.locator('[title="Bühne"]') });
        await label.first().click({ timeout: 60_000 });
        const canvas = () => page.frames().find((candidate) => candidate.url().includes('canvas.html'));
        const measure = () =>
          canvas()
            .locator('[data-frame-box]')
            .evaluateAll((boxes) =>
              boxes.map((box) => {
                const scroller = box.querySelector('[data-frame-scroll]');
                const body = box.querySelector('[data-free-body]');
                const glow = box.querySelector('.buehne-licht')?.getBoundingClientRect();
                const frame = box.getBoundingClientRect();
                const scale = frame.width / box.offsetWidth;

                return {
                  id: box.dataset.frameBox,
                  ready: !!box.querySelector('et-free-page-site[data-ready]'),
                  bodyScrolls: body ? ['auto', 'scroll', 'hidden'].includes(getComputedStyle(body).overflowY) : null,
                  bodyBar: body ? body.offsetWidth - body.clientWidth : null,
                  bodyHidden: body ? body.scrollHeight - body.clientHeight : null,
                  scrollerHidden: scroller.scrollHeight - scroller.clientHeight,
                  glowCut: glow ? Math.round((glow.bottom - (frame.bottom - box.clientTop * scale)) / scale) : null,
                };
              }),
            );
        const frames = await waitFor(async () => {
          const found = await measure();

          return found.length && found.every(({ id, ready }) => id.startsWith('component-buehne:') && ready)
            ? found
            : null;
        }, 'Bühne alone on the canvas');
        await new Promise((resolve) => setTimeout(resolve, 800));
        const settled = await measure();
        if (shotDir) await page.screenshot({ path: join(shotDir, 'alone-body-overflow.png') });
        assert.equal(frames.length, 2, JSON.stringify(frames));
        for (const frame of settled) {
          assert.equal(frame.bodyScrolls, false, `${frame.id}: the page body is a scroller ${JSON.stringify(frame)}`);
          assert.equal(frame.bodyBar, 0, `${frame.id}: the page body shows a scrollbar ${JSON.stringify(frame)}`);
          assert.ok(frame.scrollerHidden <= 0, `${frame.id}: the frame hides content ${JSON.stringify(frame)}`);
          assert.ok(
            frame.glowCut <= 0,
            `${frame.id}: the frame cuts the child below the section ${JSON.stringify(frame)}`,
          );
        }
      },
    );
  },
);
