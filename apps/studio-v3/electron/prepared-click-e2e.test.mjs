import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { drawingFrameOf, waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn } from './fixtures/explorer-rows.mjs';
import { holdCanvas } from './fixtures/hold-canvas.mjs';
import { PICKS, writeComponentPick } from './fixtures/section-pick.mjs';
import { chipSettled, openProduct } from './fixtures/split-canvas.mjs';

const filesIn = async (dir) => {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .filter((path) => /^(?:elements|components|data|pages)\/(?!.*layouts-round)|^parts\.json$/u.test(path));

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(dir, path), 'utf8')])),
  );
};

for (const one of PICKS)
  test(
    `${one.name}: a click made while the canvas prepares the view anew is answered once it stands`,
    { timeout: 280_000 },
    async (t) => {
      const source = await mkdtemp(join(tmpdir(), 'studio-prepared-click-'));
      t.after(() => rm(source, { recursive: true, force: true }));
      const { dir } = await writeComponentPick(source, one);
      const files = await filesIn(source);
      const app = await openProduct(t, files);
      const { page, product, canvas, errors, shot } = app;
      const own = `components/${one.piece}/${one.piece}`;
      const chipOf = (id) => `component:${one.piece}:r1:${id}:desktop`;
      const label = (id) => page.locator(`[data-chip="${chipOf(id)}"] [role="button"]`);
      const box = (id) => canvas().locator(`[data-frame-box="${id}"]`);
      const read = (what) =>
        page.evaluate((name) => window.ng.getComponent(document.querySelector('et-canvas'))[name](), what);
      const chosen = async () => (await read('selection'))?.id ?? null;
      const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
      const adopt = page.getByRole('button', { name: 'Übernehmen', exact: true });
      const middleOf = async (locator) => {
        const { x, y, width, height } = await locator.boundingBox();

        return [x + width / 2, y + height / 2];
      };
      const rest = async () => {
        await waitFor(async () => !(await read('isPreparing')), 'the view stands', 60_000);
        if (await chosen()) await page.keyboard.press('Escape');
        await waitFor(async () => (await chosen()) === null, 'nothing is chosen');
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await chipSettled(app, chipOf('nested'));
      };
      let edits = 0;
      const change = async () => {
        await writeFile(join(product, `${own}.html`), `${files[`${own}.html`]}<i>${++edits}</i>`);
        await waitFor(() => read('isPreparing'), 'the view is prepared anew', 30_000);
      };
      const whilePreparing = async (act) => {
        const release = await holdCanvas(canvas(), ['measure']);
        await change().catch(async (error) => {
          await release();
          throw error;
        });
        try {
          await act();
          await page.waitForTimeout(400);
          assert.equal(await read('isPreparing'), true, 'the view is still prepared after the click');
        } finally {
          await release();
        }
        await waitFor(async () => !(await read('isPreparing')), 'the view stands', 60_000);
      };
      const isChosen = (id, what) => waitFor(async () => (await chosen()) === id, what, 10_000);
      const steps = [];
      const step = async (name, run) => {
        await rest();
        await run().then(
          () => steps.push(`${name}: ok`),
          (error) => steps.push(`${name}: ${error.message.split('\n')[0]}`),
        );
        await shot(`prepared-${one.name}-${name.replaceAll(' ', '-')}`);
      };

      const [row] = [componentRowsIn(page, JSON.parse(files[`${own}.json`]).name).first()];
      await row.click({ timeout: 90_000 });
      await waitFor(
        async () => (await box(chipOf('nested')).locator('[data-ready]').count()) > 0,
        'the variants',
        60_000,
      );
      await page.getByRole('button', { name: 'Einpassen' }).click();
      const nestedId = await (async () => {
        await chipSettled(app, chipOf('nested'));
        await label('nested').click();
        await adopt.waitFor();

        return chosen();
      })();

      await step('chip', async () => {
        await whilePreparing(async () => {
          await label('silent').click();
          await label('nested').click();
        });
        await isChosen(nestedId, 'the last chip clicked is chosen');
        await adopt.waitFor({ timeout: 5_000 });
      });
      await step('enter', async () => {
        await whilePreparing(async () => {
          await label('silent').click();
          await label('nested').press('Enter');
        });
        await isChosen(nestedId, 'the chip entered last is chosen');
      });
      await step('canvas', async () => {
        await whilePreparing(async () => page.mouse.click(...(await middleOf(box(chipOf('nested'))))));
        await isChosen(nestedId, 'the frame clicked is chosen');
      });
      await step('answer under way', async () => {
        const at = await middleOf(box(drawingFrameOf(one.piece)));
        const release = await holdCanvas(canvas(), ['measure', 'answer']);
        await page.evaluate(() => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          window.picks = 0;
          view.pickElement.subscribe(() => window.picks++);
        });
        await page.mouse.click(...at);
        await page.waitForTimeout(400);
        await change();
        await page.waitForTimeout(400);
        await release();
        await waitFor(() => page.evaluate(() => window.picks > 0), 'the click is answered', 10_000);
      });
      const menuAsked = async (ask) => {
        await page.evaluate(() => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          window.menus = 0;
          view.menuAsk.subscribe((asked) => (window.menus += asked ? 1 : 0));
        });
        await ask();
        await waitFor(() => page.evaluate(() => window.menus > 0), 'the right click is answered', 10_000);
      };
      await step('menu', () =>
        menuAsked(async () => {
          const at = await middleOf(box(drawingFrameOf(one.piece)));
          await whilePreparing(() => page.mouse.click(...at, { button: 'right' }));
        }),
      );
      await step('menu under way', () =>
        menuAsked(async () => {
          const at = await middleOf(box(drawingFrameOf(one.piece)));
          const release = await holdCanvas(canvas(), ['measure', 'answer']);
          await page.mouse.click(...at, { button: 'right' });
          await page.waitForTimeout(400);
          await change();
          await page.waitForTimeout(400);
          await release();
        }),
      );
      await step('note', async () => {
        await page.getByRole('button', { name: 'Kommentar (C)' }).click();
        await whilePreparing(async () => page.mouse.click(...(await middleOf(box(chipOf('nested'))))));
        await field.waitFor({ timeout: 10_000 });
      });
      await page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        view.cancelComment();
        view.tool.set('move');
      });
      await step('zoom', async () => {
        await whilePreparing(async () => {
          await label('nested').click();
          await page.keyboard.press('+');
        });
        await page.waitForTimeout(800);
        assert.equal(await chosen(), null, 'a zoom after the click drops it');
      });
      await step('gone', async () => {
        await whilePreparing(async () => {
          await label('nested').click();
          await rm(join(product, dir), { recursive: true });
          await page.waitForTimeout(1_500);
        });
        await waitFor(async () => (await label('nested').count()) === 0, 'the variants are gone');
        await page.waitForTimeout(800);
        assert.equal(await chosen(), null, 'a click on a frame that is gone chooses nothing');
      });
      assert.deepEqual(errors, []);
      assert.deepEqual(
        steps.filter((line) => !line.endsWith(': ok')),
        [],
      );
    },
  );
