import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { canvasProductOf, launchCanvasApp, openCanvas, waitFor } from './fixtures/canvas-app.mjs';

const HOST = '[data-design-host="r1:variante-a:desktop"]';

const PROBE = `<div class="probe" style="color: var(--et-tone-fill); background: var(--et-tone-fill-rest)">
  <i class="akzent et-color--accent" style="color: var(--et-tone-fill)">x</i>
</div>`;

const styleOf = (locator, names) =>
  locator.evaluate((element, wanted) => {
    const style = getComputedStyle(element);

    return Object.fromEntries(wanted.map((name) => [name, style.getPropertyValue(name).trim()]));
  }, names);

test(
  "a product on the SDK draws with its own themes: tone, accent, colour scheme, none of Studio's",
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-frame-themes-'));
    const { project, roundDir } = await canvasProductOf(dir);
    const html = join(roundDir, 'variante-a.html');
    await writeFile(html, `${await readFile(html, 'utf8')}\n${PROBE}`);
    const { page } = await launchCanvasApp(t, { dir, project });
    t.after(() => rm(dir, { recursive: true, force: true }));
    const root = await openCanvas(page);
    const probe = await styleOf(root.locator(`${HOST} .probe`), ['color', 'background-color', 'color-scheme']);
    const pageText = await styleOf(root.locator(HOST), ['--et-surface-type', '--accent']);
    const accent = await styleOf(root.locator(`${HOST} .akzent`), ['color']);
    assert.equal(probe.color, probe['background-color'], 'the live tone is the product primary');
    assert.notEqual(probe.color, 'rgb(37, 174, 167)');
    assert.equal(probe['color-scheme'], pageText['--et-surface-type']);
    assert.match(pageText['--accent'], /^#[\da-f]{6}$/iu);
    const rgb = [1, 3, 5].map((at) => parseInt(pageText['--accent'].slice(at, at + 2), 16));
    assert.equal(accent.color, `rgb(${rgb.join(', ')})`);
  },
);

const LIGHT = { background: '#f7f1e8', surface: '#efe6da', text: '#2a1d16', primary: '#8a3b1e' };
const DARK = { background: '#12161d', surface: '#1c222c', text: '#eef1f6', primary: '#5b9be6' };

const rgbOf = (hex) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;

const writePalette = async (project, palette) => {
  const file = join(project, '.ethlete/design/produkt-a/foundations/colors/colors');
  const meta = JSON.parse(await readFile(`${file}.json`, 'utf8'));
  let css = await readFile(`${file}.css`, 'utf8');
  for (const [name, value] of Object.entries(palette)) css = css.replaceAll(meta.colors[name], value);
  await writeFile(`${file}.css`, css);
  await writeFile(`${file}.json`, JSON.stringify({ ...meta, colors: { ...meta.colors, ...palette } }, null, 2));
};

const IN_USE = `<div class="in-use" style="position: relative; z-index: 99; padding: 24px; display: flex; gap: 24px">
  <h2>Kurse</h2>
  <div etMenu><button et-button etMenuTrigger type="button">Aktionen</button><ng-template etMenuSurface><et-menu><button et-menu-item type="button">Teilen</button></et-menu></ng-template></div>
  <div class="list" style="height: 60px; width: 200px; overflow-y: auto"><div style="height: 600px">Liste</div></div>
</div>`;

test(
  'an SDK menu opens in the product palette, and a new palette reaches the page in use without a new mount',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-frame-overlay-themes-'));
    const { project, roundDir } = await canvasProductOf(dir);
    const html = join(roundDir, 'variante-a.html');
    await writeFile(html, `${IN_USE}\n${await readFile(html, 'utf8')}`);
    await writePalette(project, LIGHT);
    const { page } = await launchCanvasApp(t, { dir, project });
    t.after(() => rm(dir, { recursive: true, force: true }));
    const root = await openCanvas(page);
    const box = root.locator('[data-frame-box="r1:variante-a:desktop"]');
    const clickOn = async (locator, clickCount = 1) => {
      const { x, y, width, height } = await locator.boundingBox();
      await page.mouse.click(x + width / 2, y + height / 2, { clickCount });
    };
    const menuTheme = async () => {
      await clickOn(box.locator('[etMenuTrigger]'));
      await waitFor(async () => (await box.locator('et-menu').count()) === 1, 'the menu opens in its frame', 10_000);
      await page.waitForTimeout(500);
      const menu = await styleOf(box.locator('et-menu'), ['background-color', 'color', 'color-scheme']);
      const pane = await styleOf(box.locator('.et-menu-overlay-pane'), ['--et-surface-type', '--et-tone-fill']);
      await page.keyboard.press('Escape');
      await waitFor(async () => (await box.locator('et-menu').count()) === 0, 'the menu closes', 10_000);

      return { ...menu, ...pane };
    };
    const themeOf = ({ surface, text, primary }, type) => ({
      'background-color': rgbOf(surface),
      color: rgbOf(text),
      'color-scheme': type,
      '--et-surface-type': type,
      '--et-tone-fill': rgbOf(primary).replaceAll(',', ''),
    });
    await page.waitForTimeout(1500);
    await clickOn(box.locator('.in-use h2'), 2);
    await waitFor(async () => (await box.getAttribute('data-operating')) !== null, 'the frame in use', 10_000);
    assert.deepEqual(await menuTheme(), themeOf(LIGHT, 'light'));

    const list = await box.locator('.in-use .list').elementHandle();
    await list.evaluate((element) => (element.scrollTop = 120));
    await writePalette(project, DARK);
    await waitFor(
      async () => (await styleOf(box.locator('.in-use'), ['color-scheme']))['color-scheme'] === 'dark',
      'the new palette on the page',
      20_000,
    );
    await page.waitForTimeout(1500);
    const kept = await list.evaluate((element) => ({ isLive: element.isConnected, top: element.scrollTop }));
    assert.deepEqual(kept, { isLive: true, top: 120 });
    assert.deepEqual(await menuTheme(), themeOf(DARK, 'dark'));
  },
);
