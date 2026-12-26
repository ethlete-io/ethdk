import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { PNG } from 'pngjs';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { STUDIO_CHROME_OFF } from './fixtures/split-canvas.mjs';
import { frameDiffOf } from './frame-diff.mjs';
import { readFirstInFrame } from './fixtures/read-in-frame.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const ID = 'tischlerei';
const SOURCE = fileURLToPath(new URL(`./fixtures/split-pages/${ID}`, import.meta.url));
const SETUP = join(checkedInCase, '.ethlete/design/tomflix');
const FAKE_AGENT = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const COLORS = 'foundations/colors';
const SCALE = 0.25;
const shotDir = process.env['STUDIO_SHOT_DIR'];

const flat = JSON.parse(await readFile(join(SOURCE, COLORS, 'colors.json'), 'utf8'));
const later = JSON.parse(await readFile(new URL('./fixtures/colors-round-glass.json', import.meta.url), 'utf8'));

const PROBE = `<section class="probe" data-section="proben" data-name="Proben" style="display: flex; gap: 24px; padding: 32px">
  <button et-button class="haupt" type="button">Anfragen</button>
  <button et-button class="akzent" type="button" color="accent">Ansehen</button>
</section>`;

const rgbOf = (hex) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;

const asRgb = (color) => {
  const parts = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)\)$/u.exec(color)?.slice(1);

  return parts ? `rgb(${parts.map((part) => Math.round(part * 255)).join(', ')})` : color;
};

/** A `claude` that answers every turn with one sentence. */
const agentOf = async (t, dir) => {
  const [bin, script] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGENT}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify([{ when: 'bernommen', say: 'Gut.', files: {} }]));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
  t.after(() => (process.env = previous));
};

const studioOf = async (t, hasBase) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-product-themes-e2e-'));
  await agentOf(t, dir);
  const project = join(dir, 'project');
  const design = join(project, '.ethlete/design');
  const product = join(design, ID);
  await cp(SOURCE, product, { recursive: true });
  for (const shared of ['start', 'assets/fonts'])
    await cp(join(SETUP, shared), join(product, shared), { recursive: true });
  const start = join(product, 'pages/start');
  for (const ending of ['html', 'css', 'component.ts'])
    await rename(join(start, `layouts-round-1/seite.${ending}`), join(start, `page.${ending}`));
  await rm(join(start, 'layouts-round-1'), { recursive: true });
  await writeFile(join(start, 'page.json'), '{ "free": true }');
  const html = await readFile(join(start, 'page.html'), 'utf8');
  await writeFile(join(start, 'page.html'), html.replace('</header>', `</header>\n${PROBE}`));
  const { round, ...palette } = flat;
  await writeFile(
    join(product, 'start/colors-round-1.json'),
    JSON.stringify({
      note: '',
      replies: ['Wärmer'],
      palettes: [palette, { ...palette, id: 'zweite', name: 'Zweite', recommended: false }],
    }),
  );
  const file = (name) => join(product, COLORS, name);
  if (hasBase) {
    const { material } = palette.colors;
    await writeFile(file('colors.json'), JSON.stringify({ round, ...palette, colors: { material } }));
    await rm(file('colors.css'));
  } else await rm(file('themes.ts'));
  const entry = hasBase ? { base: '@ethlete/components' } : {};
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { [ID]: entry } }));
  const { page } = await launchCanvasApp(t, { dir, project, exactPixels: true });
  t.after(() => rm(dir, { recursive: true, force: true }));
  const row = (name) =>
    page
      .locator('nav[aria-label="Explorer"] .et-tree-node-label')
      .filter({ has: page.locator(`[title="${name}"]`) })
      .first();
  const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
  const frame = () => canvas().locator('[data-frame-box="page:desktop"]').first();
  const styleOf = (selector, names) =>
    readFirstInFrame(
      canvas(),
      `[data-frame-box="page:desktop"] ${selector}`,
      (element, wanted) => wanted.map((name) => getComputedStyle(element).getPropertyValue(name)),
      names,
    );

  return {
    page,
    product,
    row,
    frame,
    textOf: (name) => readFile(file(name), 'utf8'),
    write: (name, text) => writeFile(file(name), text),
    /** The page as its frame paints it: page ground and text, the fill of the first and of the accent button. */
    drawn: async () =>
      [
        ...(await styleOf('[data-free-body]', ['background-color', 'color'])),
        ...(await styleOf('.probe .haupt', ['background-color'])),
        ...(await styleOf('.probe .akzent', ['background-color'])),
      ].map(asRgb),
    openPage: async () => {
      await row('Startseite').click({ timeout: 90_000 });
      await canvas().locator('[data-frame-id="page:desktop"][data-ready] .probe .akzent').first().waitFor();
    },
    looks: async (name) => {
      await page.mouse.move(700, 80);
      const at = await page.locator('et-canvas').boundingBox();
      await waitFor(async () => {
        const box = await frame().boundingBox();
        await page.evaluate(
          ({ x, y, scale }) => {
            const view = window.ng.getComponent(document.querySelector('et-canvas'));
            view.scale.set(scale);
            view.tx.update((tx) => tx + x);
            view.ty.update((ty) => ty + y);
          },
          { x: at.x + 40 - box.x, y: at.y + 80 - box.y, scale: SCALE },
        );
        await page.waitForTimeout(300);
        const moved = await frame().boundingBox();

        return moved.x === at.x + 40 && moved.y === at.y + 80;
      }, 'the frame stands on a whole pixel');
      await canvas().addStyleTag({ content: STUDIO_CHROME_OFF });
      let last = '';
      const png = await waitFor(
        async () => {
          await page.waitForTimeout(500);
          const next = (await frame().screenshot({ animations: 'disabled' })).toString('base64');
          const isStill = next === last;
          last = next;

          return isStill && Buffer.from(next, 'base64');
        },
        'the page stands still',
        30_000,
      );
      if (shotDir) await writeFile(join(shotDir, `product-themes-${name}.png`), png);

      return PNG.sync.read(png);
    },
  };
};

test(
  'a product with the SDK base draws the colours of its themes file, and an edit of the file reaches the frame',
  { timeout: 240_000 },
  async (t) => {
    const { openPage, drawn, looks, textOf, write } = await studioOf(t, true);
    await openPage();
    const { background, text, primary, accent } = flat.colors;
    await waitFor(async () => (await drawn())[0] === rgbOf(background), 'the page ground of the file', 30_000).catch(
      async (error) => {
        throw new Error(`${error.message}: ${await drawn().catch(String)}`);
      },
    );
    assert.deepEqual(await drawn(), [background, text, primary, accent].map(rgbOf));
    await looks('page');

    const themes = await textOf('themes.ts');
    const tripleOf = (hex) => rgbOf(hex).slice(4, -1).replaceAll(',', '');
    await write(
      'themes.ts',
      themes
        .replace(`background: '${tripleOf(background)}'`, "background: '12 34 56'")
        .replace(`default: '${tripleOf(accent)}'`, "default: '200 10 90'"),
    );
    const edited = ['rgb(12, 34, 56)', rgbOf(text), rgbOf(primary), 'rgb(200, 10, 90)'];
    await waitFor(async () => isDeepStrictEqual(await drawn(), edited), 'the edit on the page', 30_000);
    await looks('page-edited');
  },
);

for (const hasBase of [true, false]) {
  const name = hasBase ? 'with' : 'without';
  test(
    `undo of a second colour pick brings the old file and the old picture back, ${name} the SDK base`,
    { timeout: 240_000 },
    async (t) => {
      const { page, product, row, openPage, looks, textOf } = await studioOf(t, hasBase);
      const files = ['colors.json', hasBase ? 'themes.ts' : 'colors.css'];
      const read = () => Promise.all(files.map(textOf));
      await openPage();
      const seen = await looks(`${name}-1-before`);
      const before = await read();

      await writeFile(join(product, 'start/colors-round-2.json'), JSON.stringify(later));
      await row('Farben').click();
      const chip = page.locator('[data-chip^="r2:b"] [role="button"]').first();
      await chip.waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1_500);
      await chip.click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      const { undo, undoOnce } = stepButtonsOf(page);
      await waitFor(async () => (await read()).every((text, at) => text !== before[at]), 'the pick is written');
      await waitFor(() => undo.isEnabled(), 'the pick can be undone');
      if (shotDir) await page.screenshot({ path: join(shotDir, `product-themes-${name}-chat.png`) });
      for (const [at, text] of (await read()).entries()) assert.notEqual(text, before[at], files[at]);
      await openPage();
      assert.notEqual(frameDiffOf(seen, await looks(`${name}-2-picked`)), null, 'the second pick is on the page');

      await waitFor(() => undo.isEnabled(), 'the button is ready');
      await undoOnce();
      assert.deepEqual(await read(), before);
      await openPage();
      assert.equal(frameDiffOf(seen, await looks(`${name}-3-undone`)), null, 'no pixel differs by more than 1 of 255');
      // The round the test wrote is a step of its own when Studio read it before the pick.
      if (await undo.isEnabled()) await undoOnce();
      assert.deepEqual(await read(), before);
      assert.equal(await undo.isEnabled(), false, 'nothing is left to undo');
    },
  );
}
