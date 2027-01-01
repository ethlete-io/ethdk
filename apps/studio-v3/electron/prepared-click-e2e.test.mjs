import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn } from './fixtures/explorer-rows.mjs';
import { holdCanvas } from './fixtures/hold-canvas.mjs';
import { PICK, writeComponentPick } from './fixtures/section-pick.mjs';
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

const pathTo = async (product, id, file = 'pages/start/page.html') => {
  const html = await readFile(join(product, file), 'utf8');
  for (const [mark, kind, next] of html.matchAll(/\sstudio-(component|element)-([a-z0-9-]+)/gu)) {
    const offset = html.lastIndexOf('<', html.indexOf(mark));
    if (kind === 'component' && next === id) return [{ file, offset }];
    const inside = await pathTo(product, id, `${kind}s/${next}/${next}.html`);
    if (inside) return [{ file, offset }, ...inside];
  }

  return null;
};

const CASES = [PICK].flatMap((one) => [
  {
    one,
    isPlaceOld: false,
    title: 'a click made while an edit of the component is drawn is answered, the view never waits',
  },
  {
    one,
    isPlaceOld: true,
    title: 'a click made while the place of the drawing is measured anew is answered once the view stands',
  },
]);

for (const { one, isPlaceOld, title } of CASES)
  test(`${one.name}: ${title}`, { timeout: 280_000 }, async (t) => {
    const source = await mkdtemp(join(tmpdir(), 'studio-prepared-click-'));
    t.after(() => rm(source, { recursive: true, force: true }));
    const { dir } = await writeComponentPick(source, one, { named: true });
    const files = await filesIn(source);
    const variant = (id, ending) => `${dir}/${id}.${ending}`;
    for (const ending of ['css', 'component.ts']) files[variant('zweite', ending)] = files[variant('nested', ending)];
    files[variant('zweite', 'html')] = '<p class="neu">Zweite: {{ text() }}</p>';
    files[variant('zweite', 'json')] = JSON.stringify({ name: 'zweite', why: 'Weil.' });
    const app = await openProduct(t, files);
    const { page, product, canvas, errors, shot } = app;
    const own = `components/${one.piece}/${one.piece}`;
    const chipOf = (id) => `component:${one.piece}:r1:${id}:desktop`;
    const label = (id) => page.locator(`[data-chip="${chipOf(id)}"] [role="button"]`);
    const box = (id) => canvas().locator(`[data-frame-box="${id}"]`);
    const drawing = () => canvas().locator(`[data-frame-box^="drawing-${one.piece}-"]`).first();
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
    const editShown = (what = 'the edit is drawn') =>
      waitFor(
        () =>
          drawing()
            .locator('[data-design-host] i', { hasText: new RegExp(`^${edits}$`, 'u') })
            .first()
            .isVisible(),
        what,
        30_000,
      );
    const change = async () => {
      await writeFile(join(product, `${own}.html`), files[`${own}.html`].replace('</', `<i>${++edits}</i></`));
      if (isPlaceOld) await waitFor(() => read('isPreparing'), 'the view is prepared anew', 30_000);
      else await editShown();
    };
    const whileEdited = async (act) => {
      const release = await holdCanvas(canvas(), ['measure']);
      await change().catch(async (error) => {
        await release();
        throw error;
      });
      try {
        await act();
        await page.waitForTimeout(400);
        assert.equal(await read('isPreparing'), isPlaceOld, 'only an old place makes the view wait');
      } finally {
        await release();
      }
      await waitFor(async () => !(await read('isPreparing')), 'the view stands', 60_000);
      await editShown('the edit is drawn once the view stands');
    };
    const isChosen = (id, what) => waitFor(async () => (await chosen()) === id, what, 10_000);
    const steps = [];
    const step = async (name, run) => {
      await rest();
      await run().then(
        () => steps.push(`${name}: ok`),
        (error) => steps.push(`${name}: ${error.message.split('\n')[0]}`),
      );
      await shot(`prepared-${one.name}-${isPlaceOld ? 'old-' : ''}${name.replaceAll(' ', '-')}`);
    };

    const [row] = [componentRowsIn(page, JSON.parse(files[`${own}.json`]).name).first()];
    await row.click({ timeout: 90_000 });
    await waitFor(
      async () => {
        const drawn = ['nested', 'zweite'].map((id) => box(chipOf(id)).locator('[data-ready]').count());

        return (await Promise.all(drawn)).every((count) => count > 0);
      },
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

    if (isPlaceOld) {
      const path = await pathTo(product, one.piece);
      const place = { component: one.piece, page: 'start', device: 'desktop', width: 320, path };
      await page.evaluate((measured) => {
        const shell = window.ng.getComponent(document.querySelector('et-studio-shell'));
        shell.bridge.placeDrawing(shell.chat(), measured).subscribe();
      }, place);
      await canvas().locator(`[data-frame-box="drawing-${one.piece}-${one.piece}:desktop"]`).waitFor();
    }

    await step('chip', async () => {
      await whileEdited(async () => {
        await label('zweite').click();
        await label('nested').click();
      });
      await isChosen(nestedId, 'the last chip clicked is chosen');
      await adopt.waitFor({ timeout: 5_000 });
    });
    await step('enter', async () => {
      await whileEdited(async () => {
        await label('zweite').click();
        await label('nested').press('Enter');
      });
      await isChosen(nestedId, 'the chip entered last is chosen');
    });
    await step('chip with the comment tool', async () => {
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await whileEdited(async () => {
        await label('zweite').click();
        await label('nested').click();
      });
      await isChosen(nestedId, 'the last chip clicked is chosen');
      await page.keyboard.press('v');
    });
    await step('canvas', async () => {
      await whileEdited(async () => page.mouse.click(...(await middleOf(box(chipOf('nested'))))));
      await isChosen(nestedId, 'the frame clicked is chosen');
    });
    await step('answer under way', async () => {
      const at = await middleOf(drawing());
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
        const at = await middleOf(drawing());
        await whileEdited(() => page.mouse.click(...at, { button: 'right' }));
      }),
    );
    await step('menu under way', () =>
      menuAsked(async () => {
        const at = await middleOf(drawing());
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
      await whileEdited(async () => page.mouse.click(...(await middleOf(box(chipOf('nested'))))));
      await field.waitFor({ timeout: 10_000 });
    });
    await page.evaluate(() => {
      const view = window.ng.getComponent(document.querySelector('et-canvas'));
      view.cancelComment();
      view.tool.set('move');
    });
    if (isPlaceOld)
      await step('zoom', async () => {
        await whileEdited(async () => {
          await label('nested').click();
          await page.keyboard.press('+');
        });
        await page.waitForTimeout(800);
        assert.equal(await chosen(), null, 'a zoom after the click drops it');
      });
    await step('gone', async () => {
      await whileEdited(async () => {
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
  });
