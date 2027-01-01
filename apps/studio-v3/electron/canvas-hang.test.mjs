import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';

const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const round = fileURLToPath(new URL('./fixtures/design-component-round/layouts-round-1', import.meta.url));
const shot = process.env['STUDIO_V3_CANVAS_HANG_SHOT'];

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

/** How far the last edit of `source` came: each copy of it under `dir`, what the builder serves of it, and what `canvas` last imported and shows. */
const editFactsOf = async ({ dir, source, page, canvas, label }) => {
  const name = basename(source);
  const edit = (text) =>
    `${/Etikett \d+/u.exec(text)?.[0] ?? 'no label'}, ${/for \(;;\)/u.test(text) ? 'endless' : 'no'} loop`;
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name === name)
    .map((entry) => join(entry.parentPath, name));
  const facts = await Promise.all(
    files.map(async (file) => {
      const served = await page
        .evaluate(async (url) => {
          const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });

          return { status: response.status, text: await response.text() };
        }, `/@fs${file}`)
        .catch((error) => ({ status: error.message, text: '' }));

      return `${relative(dir, file)}: file ${edit(await readFile(file, 'utf8'))}; builder ${served.status} ${edit(served.text)}`;
    }),
  );
  const shown = await canvas
    .evaluate(
      ({ name, label }) => ({
        label: document.querySelector(label)?.textContent?.trim(),
        now: Math.round(performance.now()),
        imports: performance
          .getEntriesByType('resource')
          .filter((entry) => entry.name.includes(name))
          .map((entry) => `${entry.name.split('/').at(-1)} at ${Math.round(entry.startTime)}`),
      }),
      { name, label },
    )
    .catch((error) => error.message);

  return [...facts, `canvas ${JSON.stringify(shown)}`].join('\n');
};

const productOf = async (dir) => {
  const project = join(dir, 'project');
  await cp(checkedInCase, project, { recursive: true });
  const design = join(project, '.ethlete', 'design');
  const [[name, entry]] = Object.entries(JSON.parse(await readFile(join(design, 'config.json'), 'utf8')).products);
  await rename(join(design, name), join(design, 'produkt-a'));
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { 'produkt-a': entry } }, null, 2));
  await writeFile(join(design, 'produkt-a', 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  const start = join(design, 'produkt-a', 'pages', 'start');
  await rm(start, { recursive: true, force: true });
  await cp(round, join(start, 'layouts-round-1'), { recursive: true });
  for (const ext of ['json', 'html', 'css', 'component.ts'])
    await rm(join(start, 'layouts-round-1', `variante-fehler.${ext}`));

  return { project, roundDir: join(start, 'layouts-round-1') };
};

test(
  'a design variant that hangs the canvas leaves the shell usable: the canvas is re-added without it, its frame says it loads without end, and an edit that fixes it loads it once more',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-canvas-hang-'));
    const { project, roundDir } = await productOf(dir);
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
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /Produkt A/u })
      .first()
      .click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });

    const painted = (frameId) => `[data-frame-id="${frameId}"][data-ready] [data-design-host="${frameId}"] .marke`;
    const canvasWith = (selectors, except) =>
      waitFor(
        async () => {
          const frame = page
            .frames()
            .find((candidate) => candidate.url().startsWith('studio-canvas://canvas/') && candidate !== except);
          if (!frame || frame.isDetached()) return null;
          const counts = await Promise.all(selectors.map((selector) => frame.locator(selector).count()));

          return counts.every((count) => count > 0) ? frame : null;
        },
        `a canvas with ${selectors.join(', ')}`,
      );
    const first = await canvasWith([painted('r1:variante-a:desktop'), painted('r1:variante-b:desktop')]);

    const ts = join(roundDir, 'variante-b.component.ts');
    await writeFile(ts, (await readFile(ts, 'utf8')).replace("'Etikett 0'", "'Etikett 1'"));
    await waitFor(
      async () =>
        (await first.locator('[data-design-host="r1:variante-b:desktop"] .etikett').textContent()).trim() ===
        'Etikett 1',
      'a ts edit lands by HMR',
      60_000,
    );
    await writeFile(
      ts,
      (await readFile(ts, 'utf8')).replace(
        /export class (\w+) \{/u,
        'export class $1 {\n  constructor() {\n    for (;;) {\n      Math.random();\n    }\n  }\n',
      ),
    );
    const hungAt = Date.now();
    await waitFor(
      async () =>
        !(await Promise.race([
          first.evaluate(() => true).catch(() => false),
          new Promise((r) => setTimeout(() => r(false), 300)),
        ])),
      'the edited variant hangs the canvas',
      30_000,
    ).catch(async (error) => {
      const label = '[data-design-host="r1:variante-b:desktop"] .etikett';
      throw new Error(`${error.message}\n${await editFactsOf({ dir, source: ts, page, canvas: first, label })}`);
    });
    const shellAnswer = await Promise.race([
      page.evaluate(() => document.querySelectorAll('iframe[title="Canvas"]').length),
      new Promise((resolve) => setTimeout(() => resolve('no answer'), 1_000)),
    ]);
    assert.equal(shellAnswer, 1, 'the shell answers while the canvas hangs');

    const blocked = '[data-drawing="r1:variante-b:desktop"]';
    const fresh = await canvasWith([painted('r1:variante-a:desktop'), painted('r1:variante-a:phone'), blocked], first);
    const recoveredMs = Date.now() - hungAt;
    assert.match(
      await fresh.locator(blocked).textContent(),
      /lädt endlos/u,
      'the hung variant says that it loads without end',
    );
    assert.equal(await fresh.locator('[data-design-host="r1:variante-b:desktop"]').count(), 0);

    await new Promise((resolve) => setTimeout(resolve, 8_000));
    assert.equal(fresh.isDetached(), false, 'the re-added canvas is not re-added again');
    assert.equal(await fresh.evaluate(() => 2 + 2), 4, 'the re-added canvas answers');
    console.log(`recovered in ${recoveredMs} ms`);
    const frameShot = async (frameId, path) => {
      if (!path) return;
      await page.setViewportSize({ width: 2400, height: 1800 });
      const frame = fresh.locator(`[data-drawing="${frameId}"], [data-frame-id="${frameId}"]`).first();
      const percent = page.locator('et-canvas span').filter({ hasText: /^\d+%$/u });
      await page.keyboard.down('Control');
      for (let step = 0; step < 40 && Number.parseInt(await percent.textContent(), 10) < 100; step++) {
        const box = await frame.boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, Number.parseInt(await percent.textContent(), 10) > 85 ? -20 : -100);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await page.keyboard.up('Control');
      await new Promise((resolve) => setTimeout(resolve, 500));
      await frame.screenshot({ path });
      console.log(`${frameId} shot at ${await percent.textContent()}`);
    };
    await frameShot('r1:variante-b:desktop', shot);

    await writeFile(
      ts,
      (await readFile(ts, 'utf8'))
        .replace(/\n {2}constructor\(\) \{\n {4}for \(;;\) \{\n {6}Math\.random\(\);\n {4}\}\n {2}\}\n/u, '\n')
        .replace("'Etikett 1'", "'Etikett 2'"),
    );
    await waitFor(
      async () =>
        (await fresh.locator(blocked).count()) === 0 &&
        (await fresh.locator(painted('r1:variante-b:desktop')).count()) > 0 &&
        (await fresh.locator('[data-design-host="r1:variante-b:desktop"] .etikett').textContent()).trim() ===
          'Etikett 2',
      'an edit that fixes the blocked variant loads it once more, in the same canvas',
      60_000,
    );
    assert.equal(fresh.isDetached(), false, 'the re-admit keeps the canvas');
    assert.ok((await fresh.locator(painted('r1:variante-b:phone')).count()) > 0, 'the phone frame paints again too');
    await frameShot('r1:variante-b:desktop', shot?.replace(/\.png$/u, '-readmitted.png'));
  },
);
