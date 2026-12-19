import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { copyFile, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';

const project = process.env['STUDIO_V3_CANVAS_CASE'];
const port = Number(process.env['STUDIO_V3_PORT'] ?? 4597);
const cdpPort = port + 1000;
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const canvasCss = readFileSync(new URL('../src/canvas/canvas.css', import.meta.url), 'utf8');

test('the canvas document takes no Studio body text style', () => {
  assert.doesNotMatch(canvasCss, /line-height/);
  assert.match(canvasCss, /html \{\s*font-size: 62\.5%/);
});

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const sectionTexts = (root, section) =>
  root.evaluate((sectionId) => {
    const box = document.querySelector(`[data-frame-id="page:desktop"] [data-section-id="${sectionId}"]`);
    const leaves = [...box.querySelectorAll('*')].filter(
      (element) =>
        [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim()) &&
        element.getBoundingClientRect().height > 2,
    );
    const read = () => leaves.map((element) => getComputedStyle(element).lineHeight);
    const before = read();
    document.body.style.lineHeight = '7';
    const probe = read();
    document.body.style.lineHeight = '';

    return leaves.map((element, index) => ({
      text: element.textContent.trim().slice(0, 24),
      className: String(element.className),
      fontSize: parseFloat(getComputedStyle(element).fontSize),
      lineHeight: before[index],
      inherited: probe[index] !== before[index],
    }));
  }, section);

test(
  'the finished Tomflix page reports covered ranks and ignores placeholder lettering',
  { skip: !process.env.STUDIO_V3_COVERED_TEXT_CASE, timeout: 120_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-covered-text-'));
    const agentLog = join(dir, 'agent.log');
    await writeFile(
      join(dir, 'claude'),
      `#!${process.execPath}
const { appendFileSync } = require('node:fs');
const { createInterface } = require('node:readline');
createInterface({ input: process.stdin }).on('line', (line) => {
  const text = JSON.parse(line).message.content;
  const start = text.indexOf('Verdeckter Text auf ');
  if (start >= 0) appendFileSync(${JSON.stringify(agentLog)}, text.slice(start));
  console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: '' }));
});`,
      { mode: 0o755 },
    );
    const app = spawn(process.execPath, [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        PATH: [dir, process.env.PATH].join(delimiter),
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: process.env.STUDIO_V3_COVERED_TEXT_CASE,
        STUDIO_V3_PORT: String(port),
      },
      stdio: 'inherit',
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
          .contexts()[0]
          ?.pages()
          .find((candidate) => candidate.url().startsWith('http')),
      'Studio window',
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      window.coveredTextNotices = [];
      window.studioV3.onEvent((event) => {
        if (event.type === 'notice' && event.text.includes(' verdeckt ')) window.coveredTextNotices.push(event.text);
        if (event.type === 'start') window.coveredTextStart = event;
      });
    });
    await page.locator('et-select').first().click();
    await page
      .locator('et-select-option')
      .filter({ hasText: /tomflix/i })
      .first()
      .click();
    const canvas = page.frameLocator('iframe[src="canvas.html"]');
    const desktop = canvas.locator('[data-frame-id="page:desktop"]');
    await desktop.locator('[data-section-id="lieblingsfilme"] .platz').first().waitFor({ state: 'attached' });
    await desktop.locator('[data-section-id="serien"] [data-image-state="placeholder"]').first().waitFor({
      state: 'attached',
    });
    await page.waitForFunction(() => window.coveredTextNotices.length > 0, null, { timeout: 5000 }).catch(() => null);
    const notices = await page.evaluate(() => window.coveredTextNotices);
    console.log(JSON.stringify(notices));
    assert.ok(
      notices.some((text) => /Lieblingsfilme \(Desktop und Mobil\).*\.karte.*„1“/.test(text)),
      'the first rank is covered by its card on both frames',
    );
    assert.ok(
      notices.every((text) => text.includes('Lieblingsfilme')),
      'clean sections and placeholder labels are silent',
    );
    if (process.env.STUDIO_V3_COVERED_TEXT_SHOT) {
      await page.screenshot({ path: process.env.STUDIO_V3_COVERED_TEXT_SHOT });
    }

    const measured = await page.evaluate(() => {
      const { page: state } = window.coveredTextStart;
      const canvas = document.querySelector('et-canvas iframe').contentWindow;
      const title = canvas.document.querySelector('[data-frame-id="page:desktop"] [data-section-id="serien"] h2');
      const row = title.parentElement;
      const blocker = canvas.document.createElement('span');
      blocker.className = 'abdeckung';
      blocker.style.cssText = 'position: absolute; inset: 0; background-color: black';
      row.style.position = 'relative';
      row.append(blocker);
      const before = performance.now();
      const hits = canvas.studioCanvas.coveredTextOf(state.sections);
      blocker.remove();
      row.style.removeProperty('position');

      return { elapsed: performance.now() - before, hits };
    });
    console.log(`Rendered check: ${Math.round(measured.elapsed)} ms`);
    assert.deepEqual(
      measured.hits.filter(({ text }) => text === 'Serien'),
      [{ sectionId: 'serien', device: 'desktop', cover: '.abdeckung', text: 'Serien' }],
    );

    await page.evaluate(() =>
      window.studioV3.send({ key: window.coveredTextStart.key, productId: 'tomflix', text: 'Prüfe die Seite.' }),
    );
    const agentText = await waitFor(() => readFile(agentLog, 'utf8'), 'covered text sent to the agent', 15_000);
    assert.match(agentText, /Lieblingsfilme \(Desktop und Mobil\).*\.karte.*„1“.*Stapelreihenfolge/u);
    assert.doesNotMatch(agentText, /Szenenbild einer Serie|Titel-Art einer Serie/u);
    if (process.env.STUDIO_V3_COVERED_TEXT_AGENT_LOG) {
      await copyFile(agentLog, process.env.STUDIO_V3_COVERED_TEXT_AGENT_LOG);
    }
  },
);

test(
  'the real page: section text keeps its own line-height, a frame is the viewport, zoom, section pick and pin hit the section',
  { skip: !project, timeout: 240_000 },
  async () => {
    const copy = await mkdtemp(join(tmpdir(), 'studio-v3-canvas-frame-'));
    await cp(project, copy, { recursive: true });
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: { ...process.env, STUDIO_V3_PROJECT: copy, STUDIO_V3_PORT: String(port) },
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
            .find((candidate) => candidate.url().startsWith('http')),
        'Studio window',
      );
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.locator('et-select').first().click({ timeout: 90_000 });
      await page
        .locator('et-select-option')
        .filter({ hasText: /tomflix/i })
        .first()
        .click();
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      const root = await waitFor(async () => {
        const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html')) ?? page.mainFrame();

        return (await frame.locator('[data-frame-id="page:desktop"] [data-section-id]').count()) > 3 ? frame : null;
      }, 'page frames');
      await page.waitForTimeout(1500);
      const pageJson = JSON.parse(readFileSync(`${project}/.ethlete/design/tomflix/pages/start/page.json`, 'utf8'));
      const sections = Object.fromEntries(pageJson.sections.map((section) => [section.name, section.id]));
      const filmabend = Object.entries(sections).find(([name]) => /Filmabend/.test(name))?.[1];
      assert.ok(filmabend, `section Für den Filmabend in ${JSON.stringify(sections)}`);

      const viewport = await root.evaluate(async () => {
        const box = document.querySelector('[data-frame-box="page:phone"]');
        const site = box.querySelector('[data-frame-id="page:phone"]');
        const fixed = document.createElement('div');
        fixed.style.cssText = 'position: fixed; right: 0; bottom: 0; width: 20px; height: 20px';
        site.querySelector('[data-section-id]').append(fixed);
        const frame = box.getBoundingClientRect();
        const pinned = fixed.getBoundingClientRect();
        fixed.remove();
        const urls = performance.getEntriesByType('resource').map((entry) => entry.name);
        const coreUrl = urls.find((url) => /libs\/core\/src\/index\.ts/u.test(url));
        const angularUrl = urls.find((url) => /deps\/@angular_core\.js/u.test(url));
        const [sdk, angular] = await Promise.all([import(coreUrl), import(angularUrl)]);
        const observer = angular.runInInjectionContext(window.ng.getInjector(site), () =>
          sdk.injectBreakpointObserver(),
        );

        return {
          inside:
            pinned.right <= frame.right + 0.5 &&
            pinned.bottom <= frame.bottom + 0.5 &&
            pinned.right >= frame.right - 2 &&
            pinned.bottom >= frame.bottom - 2,
          frame: { right: frame.right, bottom: frame.bottom, width: box.clientWidth },
          pinned: { right: pinned.right, bottom: pinned.bottom },
          windowWidth: window.innerWidth,
          xs: observer.isBreakpointMatched({ max: 'xs' }),
          lg: observer.observeBreakpoint({ min: 'lg' })(),
        };
      });
      console.log(JSON.stringify(viewport));
      assert.ok(viewport.inside, 'a position: fixed element pins to the phone frame corner');
      assert.ok(viewport.windowWidth >= 768, `the canvas window is wider than a phone: ${viewport.windowWidth}`);
      assert.deepEqual([viewport.xs, viewport.lg], [true, false], 'the phone frame answers xs from its width');

      const texts = (await Promise.all(Object.values(sections).map((id) => sectionTexts(root, id)))).flat();
      const measured = texts.filter((text) => /\b(kurz|meta|link|satz)\b/.test(text.className));
      console.log(JSON.stringify(measured.slice(0, 12)));
      assert.ok(measured.length >= 4, 'measured .kurz .meta .link .satz');
      const wrong = texts.filter(
        (text) => text.inherited && Math.abs(parseFloat(text.lineHeight) - 1.5 * text.fontSize) > 0.5,
      );
      assert.deepEqual(wrong, [], 'inherited line-height is 1.5 x the font size');

      const frameBox = () => root.locator('[data-frame-id="page:desktop"]').boundingBox();
      const before = await frameBox();
      await page.getByRole('button', { name: 'Vergrößern' }).click();
      await page.waitForTimeout(600);
      const after = await frameBox();
      assert.ok(Math.abs(after.width / before.width - 1.25) < 0.02, `zoom 1.25: ${before.width} -> ${after.width}`);
      const chip = await page.locator('[data-chip="page:desktop"]').boundingBox();
      assert.ok(Math.abs(chip.x - after.x) < 3, `chip ${chip.x} sits on the frame ${after.x}`);

      await page.keyboard.press('Shift+Digit1');
      await page.waitForTimeout(800);
      const target = root.locator(`[data-frame-id="page:desktop"] [data-section-id="${filmabend}"] .meta`).first();
      const spot = await target.boundingBox();
      const sectionBox = root.locator(`[data-frame-id="page:desktop"] [data-section-id="${filmabend}"]`);
      await page.mouse.click(spot.x + 4, spot.y + spot.height / 2);
      await waitFor(
        async () => /outline-4/.test((await sectionBox.getAttribute('class')) ?? ''),
        'section picked',
        10_000,
      );

      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      const at = { x: spot.x + 6, y: spot.y + spot.height / 2 };
      await page.mouse.click(at.x, at.y);
      const label = await page.locator('et-canvas .w-80 .truncate').first().textContent();
      assert.match(label, /Filmabend/, 'the draft names the section under the click');
      const comment = 'Pin-Test';
      const commentField = page.getByRole('textbox', { name: 'Kommentar', exact: true });
      await commentField.fill(comment);
      await page
        .getByRole('textbox', { name: 'Warum weicht dieses Bauteil vom SDK ab?', exact: true })
        .fill('Die Metadaten stehen kompakt unter dem Filmtitel.');
      const addComment = page.getByRole('button', { name: 'Hinzufügen', exact: true });
      await waitFor(() => addComment.isEnabled(), 'comment is ready to add', 5_000);
      await commentField.press('Enter');
      const pin = await page.locator(`[data-pin][title="${comment}"]`).boundingBox({ timeout: 15_000 });
      assert.ok(pin, 'the saved comment has a visible pin');
      const section = await sectionBox.boundingBox();
      assert.ok(
        Math.abs(pin.x - at.x) < 3 && Math.abs(pin.y + pin.height - at.y) < 3,
        `pin ${JSON.stringify(pin)} at ${JSON.stringify(at)}`,
      );
      assert.ok(at.y > section.y && at.y < section.y + section.height, 'the pin sits in its section');
      if (process.env['STUDIO_V3_CANVAS_SHOT']) {
        await page.keyboard.press('v');
        await page.keyboard.press('Shift+Digit1');
        await page.waitForTimeout(800);
        await page.screenshot({ path: process.env['STUDIO_V3_CANVAS_SHOT'] });
      }
    } finally {
      await browser.close().catch(() => undefined);
      await stopApp(app);
      await rm(copy, { recursive: true, force: true });
    }
  },
);
