import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { STUDIO_CHROME_OFF } from './fixtures/split-canvas.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';

const SETUP = join(checkedInCase, '.ethlete/design/tomflix');
const SCALE = 0.5;
const STATES = ['Standard', 'Darüber', 'Fokus', 'Gedrückt', 'Deaktiviert'];
const shotDir = process.env['STUDIO_SHOT_DIR'];

const OWN_NAMES = {
  "name: 'page'": "name: 'werkbank'",
  "name: 'card'": "name: 'zwischenlage-hell'",
  "name: 'raised'": "name: 'obere-ablage'",
  "name: 'primary'": "name: 'waldgruen-dunkel'",
  "name: 'accent'": "name: 'geoelte-eiche'",
};
const NIGHT = ['34 38 31', '58 64 53'].map(
  (background, elevation) =>
    `  { name: 'nacht-${elevation}', type: 'dark', elevation: ${elevation}, background: '${background}', color: '250 247 242', colorMuted: '200 196 188', colorSubtle: '170 166 158', border: '104 112 97', tint: '214 205 189', controlText: { default: '200 196 188', hover: '250 247 242', focus: '250 247 242', active: '250 247 242', disabled: '140 138 130' } },\n`,
);

const CASES = [
  { name: 'three', id: 'lagerleitstand', levels: ['Grund', 'Stufe 1', 'Stufe 2'], colors: ['Primär', 'Akzent'] },
  {
    name: 'five',
    id: 'tischlerei',
    edit: (text) =>
      Object.entries(OWN_NAMES)
        .reduce((next, [from, to]) => next.replace(from, to), text)
        .replace('SURFACE_THEMES: SurfaceTheme[] = [\n', (start) => start + NIGHT.join('')),
    levels: ['Grund, hell', 'Stufe 1, hell', 'Stufe 2, hell', 'Grund, dunkel', 'Stufe 1, dunkel'],
    colors: ['waldgruen-dunkel', 'geoelte-eiche'],
  },
  { name: 'flat', id: 'tischlerei', hasBase: false, levels: [], colors: [] },
];

const studioOf = async (t, { id, edit = (text) => text, hasBase = true }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-farben-levels-e2e-'));
  const project = join(dir, 'project');
  const design = join(project, '.ethlete/design');
  const product = join(design, id);
  await cp(fileURLToPath(new URL(`./fixtures/split-pages/${id}`, import.meta.url)), product, { recursive: true });
  for (const shared of ['start', 'assets/fonts'])
    await cp(join(SETUP, shared), join(product, shared), { recursive: true });
  await writeSplitPage(product);
  const file = (name) => join(product, 'foundations/colors', name);
  const { round, ...palette } = JSON.parse(await readFile(file('colors.json'), 'utf8'));
  if (hasBase) {
    const { material } = palette.colors;
    await writeFile(file('colors.json'), JSON.stringify({ round, ...palette, colors: { material } }));
    await writeFile(file('themes.ts'), edit(await readFile(file('themes.ts'), 'utf8')));
    await rm(file('colors.css'));
  } else await rm(file('themes.ts'), { force: true });
  const later = await readFile(new URL('./fixtures/colors-round-glass.json', import.meta.url), 'utf8');
  await writeFile(join(product, 'start/colors-round-2.json'), later);
  const entry = hasBase ? { base: '@ethlete/components' } : {};
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { [id]: entry } }));

  const app = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));

  return app;
};

const clickFarbenAtOnce = () => {
  const observer = new MutationObserver(() => {
    window.pickedRow = document.querySelector('nav[aria-label="Explorer"] [title="Farben"]');
    if (!window.pickedRow) return;
    observer.disconnect();
    window.pickedRow.click();
  });
  observer.observe(document, { subtree: true, childList: true });
};

for (const example of CASES) {
  test(
    `the colour step of a product with ${example.name} levels shows the picked colours and the proposals`,
    { timeout: 240_000 },
    async (t) => {
      const { page } = await studioOf(t, example);
      const row = page
        .locator('nav[aria-label="Explorer"] .et-tree-node-label')
        .filter({ has: page.locator('[title="Farben"]') });
      const selected = page
        .locator('[role="treeitem"][aria-selected="true"]')
        .filter({ has: page.locator('[title="Farben"]') });
      await row.first().waitFor({ timeout: 90_000 });
      await page.addInitScript(clickFarbenAtOnce);
      await page.reload({ waitUntil: 'commit' });
      await selected.waitFor({ timeout: 60_000 });
      assert.ok(await page.evaluate(() => window.pickedRow.isConnected), 'a pick leaves the rows in place');
      const canvas = await waitFor(
        async () => page.frames().find((frame) => frame.url().includes('canvas.html')),
        'the canvas',
      );
      const views = canvas.locator('et-farben-view');
      await waitFor(async () => (await views.count()) >= 3, 'the picked colours and two proposals');
      await page.waitForTimeout(1_500);
      if (shotDir) await page.screenshot({ path: join(shotDir, `farben-${example.name}-window.png`) });
      await canvas.addStyleTag({ content: STUDIO_CHROME_OFF });

      const seen = [];
      for (const [index, view] of (await views.all()).entries()) {
        const at = await page.locator('et-canvas').boundingBox();
        const box = await view.boundingBox();
        await page.evaluate(
          ({ dx, dy, x, y, scale }) => {
            const canvasView = window.ng.getComponent(document.querySelector('et-canvas'));
            const ratio = scale / canvasView.scale();
            canvasView.tx.update((tx) => (tx - dx) * ratio + x);
            canvasView.ty.update((ty) => (ty - dy) * ratio + y);
            canvasView.scale.set(scale);
          },
          { dx: box.x - at.x, dy: box.y - at.y, x: 20, y: 60, scale: SCALE },
        );
        await page.waitForTimeout(800);
        if (shotDir) await view.screenshot({ path: join(shotDir, `farben-${example.name}-${index}.png`) });
        seen.push(
          await view.evaluate((element) => ({
            headings: [...element.querySelectorAll('h3')].map((heading) => heading.textContent.trim()),
            words: element.innerText.split('\n').map((word) => word.trim()),
            cut: [...element.querySelectorAll('*')].filter((part) => part.scrollWidth > part.clientWidth + 1).length,
          })),
        );
      }

      const picked = seen.find(({ headings }) => example.levels.every((level, at) => headings[at] === level));
      assert.ok(picked, `the levels stand in the order of the file: ${JSON.stringify(seen)}`);
      for (const color of example.colors) assert.ok(picked.headings.includes(color), color);
      for (const { words, headings } of seen)
        assert.deepEqual(
          STATES.map((state) => words.filter((word) => word === state).length),
          STATES.map(() => (headings.length ? 1 : 0)),
        );
      if (example.levels.length) assert.deepEqual([...new Set(seen.map(({ cut }) => cut))], [0], 'no text is cut');
    },
  );
}
