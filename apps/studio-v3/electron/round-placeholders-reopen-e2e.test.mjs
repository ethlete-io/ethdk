import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf } from './fixtures/further-studio.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import {
  shot,
  viewOf,
  cameraOf,
  settled,
  drawingOf,
  taken,
  wholeInWidth,
  fakeAgentOf,
  SPLIT_ONCE,
} from './fixtures/placeholder-rounds.mjs';

/** Opens the component again after the page: its first view fits the page's width, only the next one its own. */
const reopen = async ({ page, pick }, { component, title }) => {
  const stands = () => taken(page, drawingOf(component));
  await pick(title);
  await stands();
  await settled(page);
  await pick('Startseite');
  await settled(page);
  await pick(title);
  await stands();

  return settled(page);
};

/** A width that reaches beyond the page from where the page places the component. */
const WIDER = {
  kaffeeladen: ':host { min-width: 1240px; }',
  sportverein: ':host { min-width: 1600px; }',
};

/** What the frame `id` shows of the component alone: its edges on the screen, and the share of its middle row in the colour of the empty frame. */
const drawnIn = async ({ page, canvas }, { id, component }) => {
  const frame = canvas().locator(`[data-frame-box="${id}"]`);
  const box = await frame.boundingBox();
  const drawing = await frame.locator(`[studio-component-${component}][data-studio-alone]`).boundingBox();
  const last = await frame.locator(`[studio-component-${component}][data-studio-alone] > :last-child`).boundingBox();
  const empty = await frame.evaluate((element) => getComputedStyle(element).backgroundColor.match(/\d+/gu).map(Number));
  const { width, height, data } = PNG.sync.read(await page.screenshot({ clip: box }));
  const row = Array.from({ length: width - 4 }, (_, x) => [
    ...data.subarray((Math.floor(height / 2) * width + x + 2) * 4).subarray(0, 3),
  ]);

  return {
    box,
    drawing,
    last,
    emptyShare: row.filter((rgb) => rgb.every((value, at) => value === empty[at])).length / row.length,
  };
};

for (const { id, files, component } of SPLIT_ONCE) {
  for (const isWider of [false, true]) {
    test(
      `${id}: a component round ${isWider ? 'with a variant wider than the view' : 'as wide as its component'} keeps the zoom when it lands`,
      { timeout: 300_000 },
      async (t) => {
        const dir = await mkdtemp(join(tmpdir(), 'studio-v3-component-zoom-'));
        t.after(() => rm(dir, { recursive: true, force: true }));
        const script = join(dir, 'script.json');
        await fakeAgentOf(t, { dir, project: dir, script });
        const { page, pick, canvas } = await openProduct(t, files);
        const [html, css, source] = ['html', 'css', 'component.ts'].map(
          (type) => files[`components/${component}/${component}.${type}`],
        );
        const round = Object.assign(
          {},
          ...['a', 'b', 'c'].map((key) =>
            alternativeOf(`components/${component}/${component}-round-1`, key, {
              html,
              css: isWider && key === 'b' ? `${css}\n${WIDER[id]}` : css,
              source,
            }),
          ),
        );
        await writeFile(script, JSON.stringify([{ when: 'Mehr Abstand hier.', files: round, say: 'Gezeichnet.' }]));
        await waitFor(
          async () => (await canvas().locator('[data-frame-box="page:desktop"] [data-ready]').count()) > 0,
          'the page paints',
        );
        const title = component[0].toUpperCase() + component.slice(1);
        const before = await reopen({ page, pick }, { component, title });
        const name = `${id}-${isWider ? 'wider' : 'same'}`;
        await shot(page, `${name}-1-before`);
        const input = page.getByLabel('Nachricht an den Agent');
        await input.fill('Mehr Abstand hier.');
        await input.press('Enter');
        const ofRound = ({ frames }) => frames.filter((frame) => frame.id.startsWith('component:'));
        await waitFor(async () => ofRound(await viewOf(page)).length === 6, 'the whole round stands', 60_000);
        const after = await settled(page);
        await shot(page, `${name}-2-after`);
        const widths = ofRound(after).map(({ w }) => w);
        const { x: left, y: upper, width, height } = await page.locator('et-canvas').boundingBox();
        t.diagnostic(JSON.stringify({ before, after: cameraOf(after), widths, width }));
        const reach = Math.max(...ofRound(after).map(({ x, w }) => x + w));
        assert.ok(reach * before.scale > width, 'the round is wider than the view');
        assert.equal(
          ofRound(after).some(({ w }) => w * before.scale > width),
          isWider,
          'only the wider round has a variant wider than the view',
        );
        assert.equal(after.scale, before.scale, 'the zoom stays');
        await wholeInWidth(page, after, ofRound(after).slice(0, 1));
        const top = after.ty + ofRound(after)[0].y * after.scale;
        assert.ok(top >= 0 && top < height / 2, `the round starts in the upper half of the view, at ${top}`);

        await page.mouse.move(left + width / 2, upper + height / 2);
        await page.mouse.wheel(Math.ceil(after.tx + reach * after.scale - width + 20), 0);
        const moved = await settled(page);
        await shot(page, `${name}-3-moved`);
        assert.equal(moved.scale, before.scale, 'the zoom stays while the canvas is moved');
        const end = moved.tx + reach * moved.scale;
        assert.ok(end > 0 && end <= width, `the right end of the round is reached by moving the canvas, at ${end}`);

        await page.getByRole('button', { name: 'Einpassen' }).click();
        const fitted = await settled(page);
        await shot(page, `${name}-4-fitted`);
        assert.ok(fitted.scale < before.scale, 'the fit a person asks for shows the whole round');
        await wholeInWidth(page, fitted, ofRound(fitted));
        for (const { id: frameId } of ofRound(after)) {
          const { box, drawing, last, emptyShare } = await drawnIn({ page, canvas }, { id: frameId, component });
          t.diagnostic(JSON.stringify({ frameId, box, drawing, last, emptyShare }));
          assert.equal(emptyShare, 0, `${frameId}: the drawing fills its frame`);
          assert.ok(drawing.x + drawing.width <= box.x + box.width + 1, `${frameId}: its right end is in the frame`);
          assert.ok(last.x + last.width <= box.x + box.width + 1, `${frameId}: its last element is in the frame`);
        }
      },
    );
  }
}
