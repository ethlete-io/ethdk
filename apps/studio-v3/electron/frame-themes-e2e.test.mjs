import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { productThemesOf } from '../src/app/direction-theme.ts';
import { adoptOption } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';
import { THEMES_FILE, themesTextOf } from './product-themes.mjs';
import { canvasProductOf, launchCanvasApp, openCanvas, waitFor } from './fixtures/canvas-app.mjs';

const HOST = '[data-design-host="r1:variante-a:desktop"]';

const PROBE = `<div class="probe" style="color: var(--et-tone-fill); background: var(--et-tone-fill-rest)">
  <i class="akzent et-color--accent" style="color: var(--et-tone-fill)">x</i>
</div>
<div class="stufe" etProvideSurface="dark-elevated" style="padding: 24px; background: var(--et-surface-background); color: var(--et-surface-text)">Stufe <studio-logo></studio-logo></div>
<div class="dunkel" style="padding: 24px; background: #101010"><studio-logo></studio-logo></div>
<div class="hell" style="padding: 24px; background: #fafafa"><studio-logo></studio-logo></div>
<div class="bild" style="padding: 24px; background: #101010 url(data:image/gif;base64,R0lGODlhAQABAAAAACw=)"><studio-logo></studio-logo></div>
<div style="position: relative; height: 90px; background: #fafafa"><div style="position: absolute; inset: 0; background: linear-gradient(#101010, #202020)"></div><div class="darauf" style="position: relative; padding: 24px"><studio-logo></studio-logo></div></div>`;
const LOGO_INKS = { main: '#1a1a1a', inverse: '#f5f5f5' };
const shotDir = process.env['STUDIO_SHOT_DIR'];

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
    await writePalette(project, DARK);
    await writeLogo(project);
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

    const box = root.locator('[data-frame-box="r1:variante-a:desktop"]');
    const levelOf = () => styleOf(root.locator(`${HOST} .stufe`), ['background-color', 'color']);
    const shoot = async (name) => shotDir && (await box.screenshot({ path: join(shotDir, `level-${name}.png`) }));
    assert.deepEqual(await levelOf(), { 'background-color': rgbOf(DARK.surface), color: rgbOf(DARK.text) });
    const onAnyPalette = { dunkel: 'inverse', hell: 'main', bild: 'main', darauf: 'inverse' };
    assert.deepEqual(await logosOf(root), { stufe: 'inverse', ...onAnyPalette });
    await shoot('before');
    const folder = join(project, '.ethlete/design/produkt-a');
    const round = JSON.parse(await readFile(new URL('./fixtures/colors-round-glass.json', import.meta.url), 'utf8'));
    const palettes = round.palettes.map((palette) => ({ ...palette, colors: { ...palette.colors, ...LIGHT } }));
    await writeFile(join(folder, 'start/colors-round-7.json'), JSON.stringify({ ...round, palettes }));
    await adoptOption(folder, { step: 'farben', round: 7, id: palettes[0].id });
    await waitFor(
      async () => (await levelOf())['background-color'] === rgbOf(LIGHT.surface),
      'the raised level in the light palette',
      20_000,
    );
    assert.equal((await levelOf()).color, rgbOf(LIGHT.text));
    await page.waitForTimeout(1000);
    assert.deepEqual(await logosOf(root), { stufe: 'main', ...onAnyPalette });
    await shoot('after');
  },
);

const LIGHT = { background: '#f7f1e8', surface: '#efe6da', text: '#2a1d16', primary: '#8a3b1e' };
const DARK = { background: '#12161d', surface: '#1c222c', text: '#eef1f6', primary: '#5b9be6' };

const rgbOf = (hex) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;

const writePalette = async (project, palette) => {
  const folder = join(project, '.ethlete/design/produkt-a');
  const { colors } = (await startStateOf(folder)).colors;
  const themes = productThemesOf(null, { ...colors, themes: undefined, ...palette });
  await writeFile(join(folder, THEMES_FILE), themesTextOf(themes));
};

const writeLogo = async (project) => {
  const folder = join(project, '.ethlete/design/produkt-a');
  const file = join(folder, 'foundations/logo/logo.json');
  const meta = JSON.parse(await readFile(file, 'utf8'));
  await writeFile(file, JSON.stringify({ ...meta, inverse: 'logo-inverse.svg' }));
  for (const [name, ink] of [
    [meta.file, LOGO_INKS.main],
    ['logo-inverse.svg', LOGO_INKS.inverse],
  ])
    await writeFile(
      join(folder, 'assets', name),
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 40"><path d="M0 0H100V40H0Z" fill="${ink}"/><circle cx="135" cy="20" r="20" fill="#5b8bd0"/></svg>`,
    );
};

const logosOf = (root) =>
  root.locator(HOST).evaluate(
    (host, inks) =>
      Object.fromEntries(
        ['stufe', 'dunkel', 'hell', 'bild', 'darauf'].map((place) => {
          const source = decodeURIComponent(host.querySelector(`.${place} studio-logo img`)?.src ?? '');

          return [place, Object.keys(inks).find((name) => source.includes(inks[name])) ?? null];
        }),
      ),
    LOGO_INKS,
  );

const writeShape = async (project, { font, radius }) => {
  const foundations = join(project, '.ethlete/design/produkt-a/foundations');
  for (const [file, change] of [
    ['typography/typography.json', (meta) => ({ ...meta, body: { ...meta.body, font } })],
    ['spacing/spacing.json', (meta) => ({ ...meta, radius: { ...meta.radius, lg: radius } })],
  ]) {
    const path = join(foundations, file);
    await writeFile(path, JSON.stringify(change(JSON.parse(await readFile(path, 'utf8'))), null, 2));
  }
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

const OVERLAYS = `<div class="in-use" style="position: relative; z-index: 99; padding: 24px; display: flex; gap: 24px">
  <h2>Kurse</h2>
  <div etMenu><button et-button etMenuTrigger class="menu" type="button">Aktionen</button><ng-template etMenuSurface><et-menu><button et-menu-item type="button">Teilen</button></et-menu></ng-template></div>
  <et-form-field><et-label>Status</et-label><et-select class="select" placeholder="Alle"><et-select-option value="neu">Neu</et-select-option></et-select></et-form-field>
  <button et-button class="tooltip" type="button" etTooltip="Nur für dich sichtbar">Hilfe</button>
  <div etOverlay mode="modal" role="dialog"><button et-button etOverlayTrigger class="dialog" type="button">Absagen</button><ng-template etOverlaySurface><p class="frage" style="padding: 24px">Wirklich absagen?</p></ng-template></div>
</div>`;
const OPENED = {
  menu: 'et-menu',
  select: '[role=listbox]',
  tooltip: '.et-tooltip__surface',
  dialog: '.frage',
};
const SHAPE = { font: 'DM Sans', radius: 22 };

for (const [name, palette] of Object.entries({ light: LIGHT, dark: DARK })) {
  test(
    `every SDK overlay takes the font, radius, surface and tone of its ${name} page`,
    { timeout: 300_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-frame-overlay-shape-'));
      const { project, roundDir } = await canvasProductOf(dir);
      const html = join(roundDir, 'variante-a.html');
      await writeFile(html, `${OVERLAYS}\n${await readFile(html, 'utf8')}`);
      await writePalette(project, palette);
      await writeShape(project, SHAPE);
      const { page } = await launchCanvasApp(t, { dir, project });
      t.after(() => rm(dir, { recursive: true, force: true }));
      if (shotDir) await page.setViewportSize({ width: 3800, height: 2400 });
      const root = await openCanvas(page);
      const box = root.locator('[data-frame-box="r1:variante-a:desktop"]');
      const centerOf = async (locator) => {
        const { x, y, width, height } = await locator.boundingBox();

        return [x + width / 2, y + height / 2];
      };
      await page.waitForTimeout(1500);
      if (shotDir) {
        await page.mouse.move(...(await centerOf(box.locator('.in-use h2'))));
        await page.keyboard.down('Control');
        for (let step = 0; step < 40 && (await box.boundingBox()).width < 1440; step++) {
          await page.mouse.wheel(0, -40);
          await page.waitForTimeout(100);
        }
        await page.keyboard.up('Control');
        await page.waitForTimeout(500);
      }
      await page.mouse.dblclick(...(await centerOf(box.locator('.in-use h2'))));
      await waitFor(async () => (await box.getAttribute('data-operating')) !== null, 'the frame in use', 10_000);

      const seen = {};
      for (const [kind, selector] of Object.entries(OPENED)) {
        const at = await centerOf(box.locator(`.in-use .${kind}`));
        await (kind === 'tooltip' ? page.mouse.move(...at) : page.mouse.click(...at));
        const content = box.locator(`.et-overlay-runtime-root ${selector}`).first();
        await waitFor(async () => (await content.count()) === 1, `${kind} opens in its frame`, 10_000);
        await page.waitForTimeout(600);
        seen[kind] = await styleOf(content, [
          'font-family',
          'color',
          '--et-radius-xl',
          '--et-tone-fill',
          'color-scheme',
        ]);
        if (kind !== 'dialog') {
          seen[kind].surface = await content.evaluate((element) => {
            for (let at = element; !at.matches('.et-overlay-runtime-root'); at = at.parentElement) {
              const { backgroundColor } = getComputedStyle(at);
              if (backgroundColor !== 'rgba(0, 0, 0, 0)') return backgroundColor;
            }

            return 'none';
          });
        }
        if (shotDir) {
          const { width } = await box.boundingBox();
          console.log(`${name} ${kind} frame ${width}px`, JSON.stringify(seen[kind]));
          const { x, y } = await box.boundingBox();
          const clip = kind === 'dialog' ? await content.boundingBox() : null;
          await page.screenshot({
            path: join(shotDir, `${name}-${kind}.png`),
            clip: clip
              ? { x: clip.x - 250, y: clip.y - 150, width: clip.width + 500, height: clip.height + 300 }
              : { x, y, width: 900, height: 420 },
          });
        }
        await page.mouse.move(...(await centerOf(box.locator('.in-use h2'))));
        if (kind !== 'tooltip') await page.keyboard.press('Escape');
        await waitFor(async () => (await content.count()) === 0, `${kind} closes`, 10_000);
      }
      const overlay = {
        'font-family': '"DM Sans", sans-serif',
        color: rgbOf(palette.text),
        '--et-radius-xl': '22px',
        '--et-tone-fill': rgbOf(palette.primary).replaceAll(',', ''),
        'color-scheme': name,
      };
      const boxed = { ...overlay, surface: rgbOf(palette.surface) };
      const inherited = await styleOf(box.locator('[data-design-host] > *').first(), ['font-family', 'color']);
      assert.deepEqual(seen, {
        menu: boxed,
        select: { ...boxed, 'font-family': inherited['font-family'] },
        tooltip: boxed,
        dialog: { ...overlay, ...inherited },
      });
    },
  );
}
