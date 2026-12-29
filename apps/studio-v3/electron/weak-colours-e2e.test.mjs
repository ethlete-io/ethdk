import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { readFirstInFrame } from './fixtures/read-in-frame.mjs';

const SETUP = join(checkedInCase, '.ethlete/design/tomflix');
const FAKE_AGENT = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const COLORS = 'foundations/colors';
const shotDir = process.env['STUDIO_SHOT_DIR'];

const PROBE = `<section class="probe" data-section="proben" data-name="Proben" style="display: flex; gap: 24px; padding: 32px">
  <button et-button class="haupt" type="button">Anfragen</button>
</section>`;

/** Muted text and the accent text are weak on every level, the text itself is readable. */
const WEAK = { primary: '#8fa9c2', textMuted: '#b4b4b4' };

const rgbOf = (hex) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;

const asRgb = (color) => {
  const parts = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)\)$/u.exec(color)?.slice(1);

  return parts ? `rgb(${parts.map((part) => Math.round(part * 255)).join(', ')})` : color;
};

/** A `claude` that answers every turn with one sentence and logs what it was sent. */
const agentOf = async (t, dir) => {
  const [bin, script, turns] = ['bin', 'script.json', 'turns.jsonl'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGENT}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify([{ when: 'bernommen', say: 'Gut.', files: {} }]));
  await writeFile(turns, '');
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: script,
    FAKE_AGENT_TURN_LOG: turns,
    STUDIO_V3_RECORD: '',
  });
  t.after(() => (process.env = previous));

  return async () => (await readFile(turns, 'utf8')).split('\n').filter(Boolean);
};

const studioOf = async (t, id) => {
  const source = fileURLToPath(new URL(`./fixtures/split-pages/${id}`, import.meta.url));
  const dir = await mkdtemp(join(tmpdir(), 'studio-weak-colours-e2e-'));
  const turnsOf = await agentOf(t, dir);
  const project = join(dir, 'project');
  const design = join(project, '.ethlete/design');
  const product = join(design, id);
  await cp(source, product, { recursive: true });
  for (const shared of ['start', 'assets/fonts'])
    await cp(join(SETUP, shared), join(product, shared), { recursive: true });
  const start = join(product, 'pages/start');
  for (const ending of ['html', 'css', 'component.ts'])
    await rename(join(start, `layouts-round-1/seite.${ending}`), join(start, `page.${ending}`));
  await rm(join(start, 'layouts-round-1'), { recursive: true });
  await writeFile(join(start, 'page.json'), '{ "free": true }');
  const html = await readFile(join(start, 'page.html'), 'utf8');
  await writeFile(join(start, 'page.html'), html.replace('</header>', `</header>\n${PROBE}`));

  const colorsFile = join(product, COLORS, 'colors.json');
  const { round, ...palette } = JSON.parse(await readFile(colorsFile, 'utf8'));
  await writeFile(
    join(product, 'start/colors-round-1.json'),
    JSON.stringify({ note: '', replies: ['Wärmer'], palettes: [palette] }),
  );
  const weak = { ...palette, id: 'b', name: 'Nebelgrau und Himmelblau', colors: { ...palette.colors, ...WEAK } };
  await writeFile(
    join(product, 'start/colors-round-2.json'),
    JSON.stringify({ note: '', replies: ['Wärmer'], palettes: [{ ...palette, recommended: false }, weak] }),
  );
  await writeFile(colorsFile, JSON.stringify({ round, ...palette, colors: { material: palette.colors.material } }));
  await rm(join(product, COLORS, 'colors.css'));
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { [id]: { base: '@ethlete/components' } } }));
  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));

  return { page, turnsOf, colors: weak.colors };
};

/** The mark, the frame it belongs to and everything else Studio draws around the frames, as the window shows them. */
const markOf = (page) =>
  page.locator('[data-weak]').evaluate((badge) => {
    const boxOf = (element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();

      return { left, right, top, bottom };
    };
    const element = document.querySelector('et-canvas');
    const canvas = element.getBoundingClientRect();
    const view = window.ng.getComponent(element);
    const { frame } = view.chipsOnScreen().find((chip) => chip.frame.id === badge.dataset.weak);
    const left = canvas.left + view.tx() + frame.x * view.scale();
    const top = canvas.top + view.ty() + frame.y * view.scale();

    return {
      id: badge.dataset.weak,
      text: badge.textContent.trim(),
      title: badge.title,
      badge: boxOf(badge),
      frame: {
        left,
        top,
        right: left + frame.w * view.scale(),
        bottom: top + frame.h * view.scale(),
      },
      labels: [...document.querySelectorAll('[data-chip] > *')].map(boxOf),
      isCut: [badge, ...badge.querySelectorAll('*')].some((part) => part.scrollWidth > part.clientWidth + 1),
    };
  });

const areOver = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom - 1 && b.top < a.bottom - 1;

const assertWhole = ({ badge, frame, labels, isCut }, zoom) => {
  const boxes = JSON.stringify({ badge, frame });
  assert.equal(isCut, false, `${zoom}: the text is whole`);
  assert.ok(badge.left >= frame.left - 1 && badge.right <= frame.right + 1, `${zoom}: at its frame ${boxes}`);
  assert.ok(!areOver(badge, frame), `${zoom}: the mark does not cover the frame ${boxes}`);
  assert.ok(!labels.some((label) => areOver(badge, label)), `${zoom}: the mark covers no label`);
};

for (const id of ['tischlerei', 'lagerleitstand']) {
  test(
    `a palette with weak contrast is shown with a mark and can be picked (${id})`,
    { timeout: 240_000 },
    async (t) => {
      const { page, turnsOf, colors } = await studioOf(t, id);
      const shoot = (name) => shotDir && page.screenshot({ path: join(shotDir, `weak-contrast3-${id}-${name}.png`) });
      const row = (name) =>
        page
          .locator('nav[aria-label="Explorer"] .et-tree-node-label')
          .filter({ has: page.locator(`[title="${name}"]`) })
          .first();
      await row('Farben').click({ timeout: 90_000 });
      await page.locator('[data-chip^="r2:a"]').first().waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1_500);
      await shoot('fit');

      assert.equal(await page.locator('[data-chip^="r2:b"]').count(), 1, 'the weak palette is shown');
      assert.equal(await page.locator('[data-weak]').count(), 1, 'one option carries the mark');
      const fit = await markOf(page);
      assert.match(fit.id, /^r2:b/u);
      assert.equal(fit.text, 'Schwer lesbar');
      assert.match(fit.title, /^Gedämpfter Text auf Grund/mu);
      assert.match(fit.title, /^Primär auf /mu);
      assertWhole(fit, 'fit');

      // The frames lie further apart at another zoom: the place is read once the zoom is drawn.
      for (const zoom of [1, null]) {
        await page.evaluate((scale) => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          if (scale) view.scale.set(scale);
          const { frame } = view.chipsOnScreen().find((chip) => chip.frame.weak);
          view.tx.set(60 - frame.x);
          view.ty.set(140 - frame.y);
        }, zoom);
        await page.waitForTimeout(500);
      }
      await page.waitForTimeout(1_000);
      assertWhole(await markOf(page), '100 %');
      await shoot('100');

      const sentBefore = (await turnsOf()).length;
      await page.locator('[data-chip^="r2:b"] [role="button"]').first().click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      const sent = async () => (await turnsOf()).slice(sentBefore);
      await waitFor(async () => (await sent()).some((turn) => turn.includes('bernommen')), 'the pick is told', 60_000);

      await row('Startseite').click();
      const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
      await canvas().locator('[data-frame-id="page:desktop"][data-ready] .probe .haupt').first().waitFor();
      const colorOf = async (selector, name) =>
        asRgb(
          await readFirstInFrame(
            canvas(),
            `[data-frame-box="page:desktop"] ${selector}`,
            (element, wanted) => getComputedStyle(element).getPropertyValue(wanted),
            name,
          ),
        );
      const wanted = [colors.background, colors.primary].map(rgbOf);
      const drawn = async () => [
        await colorOf('[data-free-body]', 'background-color'),
        await colorOf('.probe .haupt', 'background-color'),
      ];
      await waitFor(async () => isDeepStrictEqual(await drawn(), wanted), 'page and button in the colours', 30_000);
      await page.waitForTimeout(5_000);
      await shoot('picked');
      const told = await sent();
      assert.equal(told.length, 1, `the pick is the only turn: ${told.join('\n')}`);
    },
  );
}
