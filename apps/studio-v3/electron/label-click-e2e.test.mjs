import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { chipSettled, copyOf, openProduct, SHOP } from './fixtures/split-canvas.mjs';
import { toldAgent } from './fixtures/told-agent.mjs';

const WISH = 'Das ist mir zu eng, zeig mir den Abschnitt anders.';

const roundOf = (files, id) =>
  Object.fromEntries(
    ['a', 'b'].flatMap((way) => {
      const path = `pages/start/${id}-round-1/${way}`;
      const sources = Object.entries(copyOf(files, id).files).map(([ending, text]) => [`${path}.${ending}`, text]);

      return [...sources, [`${path}.json`, JSON.stringify({ name: `Weg ${way.toUpperCase()}`, why: 'Weil.' })]];
    }),
  );

const files = SHOP;

test(
  'a click on the label of an alternative selects it although the comment tool is on',
  { timeout: 300_000 },
  async (t) => {
    const agent = await toldAgent([
      { when: WISH, say: 'Zwei Entwürfe sind da.', files: roundOf(files, 'regal') },
      { files: {}, say: 'Gut.' },
    ]);
    const app = await openProduct(t, files).finally(() => t.after(agent.clear));
    const { page, canvas, shot, errors } = app;
    const chipOf = (way) => `section:regal:r1:${way}:desktop`;
    const label = (way) => page.locator(`[data-chip="${chipOf(way)}"] [role="button"]`);
    const tool = page.getByRole('button', { name: 'Kommentar (C)' });
    const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
    const adopt = page.getByRole('button', { name: 'Übernehmen', exact: true });
    const chosen = () =>
      page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).selection()?.variant?.id);
    const isChosen = (way, what) => waitFor(async () => (await chosen()) === way, what, 10_000);
    const clickIn = async (locator) => {
      const box = await locator.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };

    await canvas().locator('[data-frame-box="page:desktop"] [data-ready]').waitFor({ timeout: 90_000 });
    await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
    await chipSettled(app, 'page:desktop');
    await tool.click();
    await clickIn(canvas().locator('[data-frame-box="page:desktop"] [studio-component-sorte]').first());
    await field.fill(WISH);
    await field.press('Enter');
    await page.getByRole('button', { name: '1 Kommentar senden' }).click();
    await label('b').waitFor({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
    await chipSettled(app, chipOf('b'));
    assert.equal(await tool.getAttribute('aria-pressed'), 'true', 'the comment tool stays on after sending');

    await label('b').click();
    await isChosen('b', 'the alternative of the clicked label is chosen');
    await adopt.waitFor({ timeout: 5_000 });
    assert.equal(await field.count(), 0, 'a label takes no comment');
    assert.equal(await tool.getAttribute('aria-pressed'), 'true', 'the comment tool stays on after the click');
    await shot('label-click-shop');

    await label('a').press('Enter');
    await isChosen('a', 'the alternative of the entered label is chosen');

    await chipSettled(app, chipOf('b'));
    await clickIn(
      canvas()
        .locator(`[data-frame-box="${chipOf('b')}"] [studio-component-sorte]`)
        .first(),
    );
    await field.waitFor({ timeout: 10_000 });
    assert.equal(await chosen(), 'a', 'a comment in a frame leaves the chosen alternative');
    assert.deepEqual(errors, []);
  },
);
