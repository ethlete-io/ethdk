import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { canvasProductOf, launchCanvasApp, openCanvas, waitFor } from './fixtures/canvas-app.mjs';
import { THEMES_FILE, themesTextOf, withThemeColors } from './product-themes.mjs';

const HOST = '[data-design-host="r1:variante-a:desktop"]';
const shotDir = process.env['STUDIO_SHOT_DIR'];

const PARTS = '<et-divider /><et-empty-state heading="Noch nichts"></et-empty-state>';
const GROUND = 'bg-(--et-surface-background) text-(--et-surface-text) p-6';
const PROBE = `<div class="seite ${GROUND}">${PARTS}</div>
<div class="flaeche ${GROUND}" etProvideSurface="raised">${PARTS}</div>`;

const LEVELS = {
  page: { background: '250 247 242', color: '34 38 31', border: '214 205 189' },
  raised: { background: '20 40 60', color: '240 230 220', border: '90 120 150' },
};

const rgbOf = (triplet) => `rgb(${triplet.replaceAll(' ', ', ')})`;
const wantedOf = ({ background, color, border }) => [background, border, color].map(rgbOf);

test('an area on a level of the themes file gives its ground, and the SDK parts on it, the colours of that level', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-surface-levels-e2e-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { project, roundDir } = await canvasProductOf(dir);
  const folder = join(project, '.ethlete/design/produkt-a');
  const [picked, text] = await Promise.all(
    ['foundations/colors/colors.json', THEMES_FILE].map((file) => readFile(join(folder, file), 'utf8')),
  );
  const { themes } = withThemeColors(JSON.parse(picked), text);
  const surfaceThemes = themes.surfaceThemes.map((theme) => ({ ...theme, ...LEVELS[theme.name] }));
  await writeFile(join(folder, THEMES_FILE), themesTextOf({ ...themes, surfaceThemes }));
  const html = join(roundDir, 'variante-a.html');
  await writeFile(html, `${await readFile(html, 'utf8')}\n${PROBE}`);

  const { page } = await launchCanvasApp(t, { dir, project });
  const root = await openCanvas(page);
  const drawnOf = (area) =>
    root.locator(`${HOST} .${area}`).evaluate((element) => {
      const styleOf = (selector) => getComputedStyle(element.querySelector(selector));

      return [
        getComputedStyle(element).backgroundColor,
        styleOf('et-divider').borderTopColor,
        styleOf('.et-empty-state-title').color,
      ];
    });
  await root.locator(`${HOST} .flaeche .et-empty-state-title`).waitFor({ timeout: 60_000 });
  const seen = {};
  for (const [area, level] of [
    ['seite', LEVELS.page],
    ['flaeche', LEVELS.raised],
  ])
    await waitFor(
      async () => isDeepStrictEqual((seen[area] = await drawnOf(area)), wantedOf(level)),
      area,
      20_000,
    ).catch(() => assert.deepEqual(seen[area], wantedOf(level)));
  if (shotDir)
    await root
      .locator(`${HOST} .flaeche`)
      .screenshot({ path: join(shotDir, 'surface-levels.png'), animations: 'disabled' });
});
