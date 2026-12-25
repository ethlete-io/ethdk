import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf, CASES, studioOf } from './fixtures/further-studio.mjs';

const WISH = 'Unten soll immer etwas zum Anrufen stehen.';
const BAR = '<div class="unten">Jetzt anrufen</div>';
const BAR_CSS = '\n.unten { position: fixed; inset: auto 0 0; padding: 20px 32px; background: rgb(200, 90, 40); }';
const LATE_PLACE = 20_000;

for (const one of CASES) {
  const { id, name } = one.header;
  const opened = async (t) => {
    const studio = await studioOf(t, one);
    const { page, product } = studio;
    await studio.take('r1:seite');
    const own = (ending) => readFile(join(product, 'elements', id, `${id}.${ending}`), 'utf8').catch(() => '');
    await waitFor(() => own('html'), `the files of ${id}`, 60_000);
    await appendFile(join(product, 'pages/start/page.css'), '\nbody { padding-bottom: 2600px; }');
    await studio.row(name).first().click();
    await page.waitForTimeout(3000);
    const [html, css, source] = await Promise.all([own('html'), own('css'), own('component.ts')]);
    const drawn = { html: `${html}${BAR}`, css: `${css}${BAR_CSS}`, ...(source ? { source } : {}) };
    const round = `pages/start/${id}-round-1`;
    await studio.script([
      {
        when: WISH,
        say: 'Zwei Wege gezeichnet.',
        files: { ...alternativeOf(round, 'a', drawn), ...alternativeOf(round, 'b', drawn) },
      },
    ]);
    const frame = (device) => studio.box(`section:${id}:r1:a:${device}`);
    const isShown = async (device) => {
      const bar = frame(device).locator('.unten').first();
      if (!(await bar.count())) return false;
      const [box, view] = await Promise.all([bar.boundingBox(), page.locator('et-canvas').boundingBox()]);

      return !!box && box.height > 0 && box.y >= view.y && box.y + box.height <= view.y + view.height;
    };

    return { ...studio, frame, isShown };
  };

  test(`${one.id}: a change outside its section comes into view on both devices`, { timeout: 400_000 }, async (t) => {
    const studio = await opened(t);
    await studio.say(WISH);
    try {
      for (const device of ['desktop', 'phone']) {
        await waitFor(() => studio.isShown(device), `the changed place is in view on ${device}`, 60_000);
      }
    } finally {
      await studio.file('round-place');
    }
  });

  test(`${one.id}: a place that arrives after the person moved the view leaves it`, { timeout: 400_000 }, async (t) => {
    const { page, frame, say, file } = await opened(t);
    await say(WISH);
    await waitFor(() => frame('desktop').count(), 'the round', 60_000);
    const view = await page.locator('et-canvas').boundingBox();
    await page.mouse.move(view.x + 12, view.y + 200);
    await page.mouse.down();
    await page.mouse.move(view.x + 12, view.y + 260, { steps: 5 });
    await page.mouse.up();
    const before = await frame('desktop').boundingBox();
    await page.waitForTimeout(LATE_PLACE);
    const after = await frame('desktop').boundingBox();
    await file('round-place-moved');
    assert.ok(Math.abs(after.y - before.y) <= 2, `the view stays (${before.y} to ${after.y})`);
  });
}
