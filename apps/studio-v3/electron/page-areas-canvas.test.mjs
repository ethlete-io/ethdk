import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFile, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const source = process.env['STUDIO_V3_AREAS_CASE'];
const shots = process.env['STUDIO_V3_AREAS_SHOTS'];
const port = Number(process.env['STUDIO_V3_PORT'] ?? 4633);
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const areasPage = fileURLToPath(new URL('./fixtures/tomflix-areas-page.json', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const centerOf = async (locator) => {
  const box = await locator.boundingBox();

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const openStartPage = async (t, { appPort, prepare }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-areas-'));
  const project = join(dir, 'project');
  await cp(source, project, { recursive: true });
  await prepare?.(join(project, '.ethlete', 'design', 'tomflix', 'pages', 'start'));
  const app = spawn('node', [headless, `--remote-debugging-port=${appPort + 1000}`], {
    env: {
      ...process.env,
      XDG_CONFIG_HOME: join(dir, 'config'),
      CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
      CODEX_HOME: join(dir, 'codex-config'),
      STUDIO_V3_PROJECT: project,
      STUDIO_V3_PORT: String(appPort),
    },
    stdio: 'ignore',
    detached: true,
  });
  t.after(async () => {
    try {
      process.kill(-app.pid, 'SIGTERM');
    } catch {
      // already gone
    }
    await rm(dir, { recursive: true, force: true });
  });
  const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${appPort + 1000}`), 'CDP');
  t.after(() => browser.close().catch(() => undefined));
  const page = await waitFor(
    async () =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((candidate) => candidate.url().startsWith('http')),
    'Studio window',
  );
  await page.setViewportSize({ width: 1440, height: 1800 });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /tomflix/i })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const root = await waitFor(async () => {
    const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

    return frame && (await frame.locator('[data-frame-id="page:desktop"] [data-section-id]').count()) > 3
      ? frame
      : null;
  }, 'page frames');
  await page.waitForTimeout(1500);

  return { page, root };
};

const rectsOf = (frame) =>
  frame.evaluate((site) => {
    const origin = site.getBoundingClientRect();
    const rects = [...site.querySelectorAll('[data-section-id]')].map((box) => {
      const { x, y, width, height } = box.getBoundingClientRect();

      return [box.dataset.sectionId, x - origin.x, y - origin.y, width, height];
    });

    return { width: origin.width, rects };
  });

test(
  'the layout CSS puts the side area next to main, pins a floating pill in the frame, both can be selected',
  { skip: !source, timeout: 240_000 },
  async (t) => {
    const { page, root } = await openStartPage(t, {
      appPort: port,
      prepare: async (dir) => {
        await copyFile(areasPage, join(dir, 'page.json'));
      },
    });
    const desktop = root.locator('[data-frame-box="page:desktop"]');
    const phone = root.locator('[data-frame-box="page:phone"]');
    const section = (frame, id) => frame.locator(`[data-section-id="${id}"]`);
    const picked = (id) =>
      waitFor(
        async () => /outline-4/.test((await section(desktop, id).getAttribute('class')) ?? ''),
        `${id} picked`,
        10_000,
      );

    const side = await section(desktop, 'kopf').boundingBox();
    const main = await section(desktop, 'hero').boundingBox();
    console.log(JSON.stringify({ side, main }));
    assert.equal(
      await section(desktop, 'kopf').evaluate((box) => box.parentElement.dataset.pageArea),
      'side',
      'the Kopfzeile renders in the side area',
    );
    assert.ok(side.x + side.width <= main.x + 1, 'the side area sits left of main');
    assert.ok(side.y <= main.y + 1 && side.y + side.height > main.y, 'side and main share a row');

    const phoneSide = await section(phone, 'kopf').boundingBox();
    const phoneMain = await section(phone, 'hero').boundingBox();
    assert.ok(phoneSide.y + phoneSide.height <= phoneMain.y + 1, 'on the phone the side area is a bar above main');
    assert.ok(Math.abs(phoneSide.width - phoneMain.width) <= 1, 'the phone side bar is as wide as main');

    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-1-side.png') });

    await page.mouse.click(...Object.values(await centerOf(section(desktop, 'kopf'))));
    await picked('kopf');
    await page.mouse.click(...Object.values(await centerOf(section(desktop, 'schnellwahl'))));
    await picked('schnellwahl');
    assert.doesNotMatch((await section(desktop, 'fuss').getAttribute('class')) ?? '', /outline-4/);

    const scrolled = await root.evaluate(() => {
      const box = document.querySelector('[data-frame-box="page:phone"]');
      const scroll = box.querySelector('[data-frame-scroll]');
      const at = (id) => {
        const frame = box.getBoundingClientRect();
        const rect = box.querySelector(`[data-section-id="${id}"]`).getBoundingClientRect();

        return { x: rect.x - frame.x, y: rect.y - frame.y, bottom: frame.bottom - rect.bottom };
      };
      box.style.height = '640px';
      scroll.scrollTop = 0;
      const before = { pill: at('schnellwahl'), hero: at('hero') };
      scroll.scrollTop = 500;
      const after = { pill: at('schnellwahl'), hero: at('hero'), scrollTop: scroll.scrollTop };

      return { before, after };
    });
    console.log(JSON.stringify(scrolled));
    assert.ok(scrolled.after.scrollTop > 100, 'the shortened phone frame scrolls');
    assert.ok(scrolled.after.hero.y < scrolled.before.hero.y - 100, 'main content moves with the scroll');
    assert.deepEqual(scrolled.after.pill, scrolled.before.pill, 'the pill keeps its place in the frame viewport');
    assert.ok(scrolled.after.pill.bottom > 0, 'the pill sits inside the frame, above its bottom edge');
    if (shots) {
      const frameBox = await phone.boundingBox();
      await page.mouse.dblclick(frameBox.x + frameBox.width / 2, frameBox.y + 60);
      await waitFor(async () => (await phone.getAttribute('data-operating')) !== null, 'mode on the phone frame');
      await page.mouse.wheel(0, 500);
      await waitFor(
        () => root.evaluate(() => document.querySelector('[data-frame-scroll="page:phone"]').scrollTop > 100),
        'the phone frame scrolls',
        10_000,
      );
      await page.screenshot({ path: join(shots, 'v3-b1879-1-pill.png') });
    }
  },
);

test(
  'a page without areas renders every section in main, full width, top to bottom',
  { skip: !source, timeout: 240_000 },
  async (t) => {
    const { page, root } = await openStartPage(t, { appPort: port + 2 });
    for (const id of ['page:desktop', 'page:phone']) {
      const frame = root.locator(`[data-frame-id="${id}"]`);
      const { width, rects } = await rectsOf(frame);
      console.log(JSON.stringify({ id, width, rects }));
      assert.equal(await frame.locator('[data-page-area]').count(), 1, `${id} has one area`);
      assert.equal(await frame.locator('[data-page-area="main"]').count(), 1, `${id} renders main only`);
      for (const [sectionId, x, , sectionWidth] of rects) {
        assert.ok(Math.abs(x) <= 0.5 && Math.abs(sectionWidth - width) <= 0.5, `${sectionId} spans the frame`);
      }
      for (let index = 1; index < rects.length; index++) {
        assert.ok(Math.abs(rects[index][2] - (rects[index - 1][2] + rects[index - 1][4])) <= 0.5, 'sections stack');
      }
    }
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-1-plain.png') });
  },
);

test(
  'a page with areas but no layout CSS stacks the areas in source order, each full width',
  { skip: !source, timeout: 240_000 },
  async (t) => {
    const { root } = await openStartPage(t, {
      appPort: port + 4,
      prepare: async (dir) => {
        const { layoutCss, ...page } = JSON.parse(await readFile(areasPage, 'utf8'));
        assert.ok(layoutCss, 'the fixture has layout CSS to drop');
        await writeFile(join(dir, 'page.json'), JSON.stringify(page, null, 2));
      },
    });
    for (const id of ['page:desktop', 'page:phone']) {
      const frame = root.locator(`[data-frame-id="${id}"]`);
      const areas = await frame.locator('[data-page-area]').evaluateAll((elements) =>
        elements.map((element) => {
          const { x, y, width, height } = element.getBoundingClientRect();

          return { area: element.dataset.pageArea, className: element.className, x, y, width, height };
        }),
      );
      console.log(JSON.stringify({ id, areas }));
      assert.deepEqual(
        areas.map((area) => [area.area, area.className]),
        [
          ['side', 'area-side'],
          ['main', 'area-main'],
          ['floating', 'area-floating'],
        ],
      );
      for (let index = 1; index < areas.length; index++) {
        const [above, below] = [areas[index - 1], areas[index]];
        assert.ok(Math.abs(below.y - (above.y + above.height)) <= 0.5, `${below.area} sits right below ${above.area}`);
        assert.ok(Math.abs(below.x - above.x) <= 0.5 && Math.abs(below.width - above.width) <= 0.5, 'same width');
      }
    }
  },
);
