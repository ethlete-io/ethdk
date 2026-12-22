import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const shotDir = process.env['STUDIO_V3_PLACEHOLDER_SHOTS'];

const shot = async (page, name) => {
  if (!shotDir) return;
  await mkdir(shotDir, { recursive: true });
  await page.screenshot({ path: join(shotDir, `${name}.png`) });
};

const viewOf = (page) =>
  page.evaluate(() => {
    const view = window.ng.getComponent(document.querySelector('et-canvas'));
    const frames = view.layout().frames.map(({ id, x, y, w, h, inWork }) => ({ id, x, y, w, h, inWork }));

    return { scale: view.scale(), tx: view.tx(), ty: view.ty(), frames };
  });

const cameraOf = ({ scale, tx, ty }) => ({ scale, tx, ty });
const boxesOf = ({ frames }) => frames.map(({ x, y, w, h }) => ({ x, y, w, h }));
const drawnIn = (page, count) =>
  waitFor(
    async () => {
      const view = await viewOf(page);

      return view.frames.filter(({ inWork }) => inWork).length === count && view;
    },
    `${count} placeholders`,
    30_000,
  );
const settled = async (page) => {
  await page.waitForTimeout(1_500);

  return viewOf(page);
};

const logoSvg = (name, color) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 60"><circle cx="30" cy="30" r="20" fill="${color}"/><text x="62" y="40" font-family="Inter" font-size="28" fill="${color}">${name}</text></svg>`;

const PRODUCTS = [
  { id: 'zahnpasta-shop', brand: 'Frischling', color: '#4f7a5c', logos: ['a', 'b', 'c'] },
  { id: 'lagerleitstand', brand: 'Halle 9', color: '#1d4ed8', logos: ['a', 'b', 'c', 'd'] },
];

const foundationStudioOf = async (t, { brand }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-placeholders-'));
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete/design/produkt-a');
  await rm(product, { recursive: true });
  await mkdir(join(product, 'start'), { recursive: true });
  await writeFile(join(product, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  await writeFile(join(product, 'start/brief.json'), JSON.stringify({ idea: brand, pages: ['Kontakt'] }));
  const questions = { step: 'richtung', questions: [] };
  await writeFile(join(product, 'start/questions.json'), JSON.stringify(questions));
  await writeFile(join(product, 'start/answers.json'), '{}');
  const round = await readFile(fixture('round-1.json'), 'utf8');
  await writeFile(join(product, 'start/round-1.json'), round.replaceAll('Frischling', brand));
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  const script = join(dir, 'script.json');
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: project,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
  t.after(() => (process.env = previous));
  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  const take = async () => {
    const chip = page.locator('[data-chip^="r1:"] [role="button"]').first();
    await chip.waitFor({ timeout: 60_000 });
    await settled(page);
    await chip.click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  };

  return {
    page,
    take,
    script: (entries) => writeFile(script, JSON.stringify(entries)),
    gate: (name) => join(dir, name),
    open: (name) => writeFile(join(dir, name), ''),
  };
};

for (const one of PRODUCTS) {
  test(
    `${one.id}: a logo round and a colour round stand as placeholders, and the view stays when results land`,
    { timeout: 300_000 },
    async (t) => {
      const { page, take, script, gate, open } = await foundationStudioOf(t, one);
      const svgPathOf = (id) => `start/logo-round-1-${id}.svg`;
      const { logos } = JSON.parse(await readFile(fixture('logo-round-1.json'), 'utf8'));
      const round = one.logos.map((id, at) => ({
        ...logos[at % logos.length],
        id,
        name: `Zeichen ${at + 1}`,
        recommended: !at,
      }));
      const [first, ...others] = one.logos;
      const svgOf = (id) => [svgPathOf(id), logoSvg(one.brand, one.color)];
      await script([
        {
          when: 'Logo „Zeichen 1“ übernommen',
          gate: gate('colours'),
          files: { 'start/colors-round-1.json': await readFile(fixture('colors-round-glass.json'), 'utf8') },
          say: 'Drei Paletten gezeichnet.',
        },
        {
          when: 'Richtung „Ruhiger Salbei“ übernommen',
          steps: [
            { gate: gate('named'), starts: one.logos.map(svgPathOf) },
            {
              gate: gate('first'),
              files: {
                'start/logo-round-1.json': JSON.stringify({
                  note: 'Erste Zeichen',
                  replies: ['Ruhiger'],
                  logos: round,
                }),
                ...Object.fromEntries([svgOf(first)]),
              },
            },
          ],
          gate: gate('rest'),
          files: Object.fromEntries(others.map(svgOf)),
          say: 'Die Logos stehen.',
        },
      ]);
      await take();
      await drawnIn(page, 3);
      await open('named');
      await drawnIn(page, one.logos.length);
      const drawing = await settled(page);
      await shot(page, `${one.id}-logo-1-drawing`);
      await open('first');
      await drawnIn(page, one.logos.length - 1);
      const partly = await settled(page);
      await shot(page, `${one.id}-logo-2-first-landed`);
      await open('rest');
      await drawnIn(page, 0);
      const after = await settled(page);
      await shot(page, `${one.id}-logo-3-after`);
      t.diagnostic(JSON.stringify({ drawing, partly, after }));
      for (const [step, view] of Object.entries({ partly, after })) {
        assert.deepEqual(cameraOf(view), cameraOf(drawing), `${step}: zoom and position`);
        assert.equal(view.frames.length, drawing.frames.length, `${step}: one frame per placeholder`);
        assert.deepEqual(boxesOf(view), boxesOf(drawing), `${step}: every logo stands at its placeholder`);
      }

      await take();
      await drawnIn(page, 3);
      const colours = await settled(page);
      const canvas = page.frames().find((frame) => frame.url().includes('canvas.html'));
      await waitFor(
        async () => (await canvas.locator('[data-drawing]').count()) === 3,
        'three drawn placeholders',
        10_000,
      );
      await shot(page, `${one.id}-colour-1-drawing`);
      await open('colours');
      await drawnIn(page, 0);
      const coloursAfter = await settled(page);
      await shot(page, `${one.id}-colour-2-after`);
      t.diagnostic(JSON.stringify({ colours, coloursAfter }));
      assert.ok(coloursAfter.frames.length > 1, 'the palettes landed');
      assert.deepEqual(cameraOf(coloursAfter), cameraOf(colours), 'colours: zoom and position');
    },
  );
}

for (const one of CASES) {
  test(
    `${one.id}: a new page stands in the tree and on the canvas at its start, and the view stays when it lands`,
    { timeout: 300_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, row, shows, product } = studio;
      const [first, second] = one.pages;
      const gate = join(product, '..', 'page-gate');
      const turn = pageTurnOf(first);
      await studio.script([
        { ...turn, steps: [{ gate, files: {} }] },
        { when: second.name, say: 'Doch nicht.', files: {} },
      ]);
      await shows('r1:seite:desktop', '');
      await studio.take('r1:seite');
      const asked = Date.now();
      await studio.build(first.name);
      await row(first.name).first().waitFor({ timeout: 10_000 });
      await drawnIn(page, 6);
      t.diagnostic(`the page stands after ${Date.now() - asked} ms`);
      const drawing = await settled(page);
      assert.deepEqual(await studio.chosen(), [first.name]);
      await shot(page, `${one.id}-page-1-start`);
      const room = await page.locator('et-canvas').boundingBox();
      for (const { id, x, w } of drawing.frames) {
        const left = drawing.tx + x * drawing.scale;
        assert.ok(left >= 0 && left + w * drawing.scale <= room.width, `${id} stands whole in the width of the view`);
      }
      for (const { id, w } of drawing.frames) assert.equal(w, id.endsWith(':phone') ? 390 : 1280, id);

      await writeFile(gate, '');
      for (const device of ['desktop', 'phone']) await shows(`r1:a:${device}`, first.text);
      await drawnIn(page, 0);
      const after = await settled(page);
      await shot(page, `${one.id}-page-2-after`);
      if (shotDir) {
        await page.setViewportSize({ width: 1920, height: 1080 });
        await settled(page);
        await shot(page, `${one.id}-page-3-after-1920`);
        await page.setViewportSize({ width: 1280, height: 900 });
        await settled(page);
      }
      t.diagnostic(JSON.stringify({ drawing, after }));
      assert.deepEqual(cameraOf(after), cameraOf(drawing), 'zoom and position');
      assert.deepEqual(boxesOf(after)[0], boxesOf(drawing)[0], 'the first frame keeps its place');
    },
  );
}
