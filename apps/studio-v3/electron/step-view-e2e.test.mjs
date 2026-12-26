import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { chipSettled, chooseProduct, openProduct } from './fixtures/split-canvas.mjs';

const SHOTS = process.env.STEP_SHOTS;

const filesOf = async (t, one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-step-view-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeSectionPick(dir, one, { replaces: true });
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .filter((path) =>
      /^(?:elements|components|data)\/|^pages\/start\/(?:page\.|[^/]+-round-1\/(?!.*seite\.))|^parts\.json$/u.test(
        path,
      ),
    );

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(dir, path), 'utf8')])),
  );
};

const studioOn = (page, shot) => {
  const bar = page.locator('[data-canvas-header]');
  const [undo, redo] = ['Rückgängig', 'Wiederholen'].map((name) => bar.getByRole('button', { name, exact: true }));
  const read = () =>
    page.evaluate(() => {
      const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
      const { clientHeight } = canvas.viewport().nativeElement;
      const [scale, tx, ty] = [canvas.scale(), canvas.tx(), canvas.ty()];
      const shown = canvas
        .layout()
        .frames.filter(({ y, h }) => ty + (y + h) * scale > 0 && ty + y * scale < clientHeight)
        .map(({ id }) => id);
      const isOpen = canvas.layout().frames.some(({ id }) => id.startsWith('section:'));

      return { isOpen, view: [scale, tx, ty].map((value) => Math.round(value * 1000) / 1000), shown };
    });
  /** The view once it stood still for a second. */
  const settled = async (name) => {
    let last = '';
    let since = Date.now();
    const seen = await waitFor(async () => {
      const now = await read();
      if (JSON.stringify(now) !== last) [last, since] = [JSON.stringify(now), Date.now()];

      return Date.now() - since > 1_500 ? now : null;
    }, `the view stands still after ${name}`);
    await shot(page, name);

    return seen;
  };
  /** Clicks `button` and waits until the round is there, or gone. */
  const step = async (button, name) => {
    const { isOpen } = await read();
    await waitFor(() => button.isEnabled(), name);
    await button.click();
    await waitFor(async () => (await read()).isOpen !== isOpen, `${name} changes the round`, 30_000);

    return settled(name);
  };
  const wheel = async ({ x = 0, y = 0 }) => {
    const { x: left, y: top, width } = await page.locator('et-canvas').boundingBox();
    await page.mouse.move(left + width / 2, top + 20);
    await page.mouse.wheel(x, y);
  };

  return { undo, redo, read, settled, step, wheel };
};

const roundIn = ({ shown }) => shown.some((id) => id.startsWith('section:'));
const pageIn = ({ shown }) => shown.some((id) => id.startsWith('page:'));

for (const one of PICKS) {
  test(`${one.name}: undo and redo leave zoom and place of the canvas alone`, { timeout: 240_000 }, async (t) => {
    const { section } = one;
    const files = await filesOf(t, one);
    const label = JSON.parse(files[`elements/${section}/${section}.json`]).name;
    const app = await openProduct(t, files);
    const { page } = app;
    let at = 0;
    const shot = async (of, name) => {
      if (!SHOTS) return;
      await mkdir(SHOTS, { recursive: true });
      await of.screenshot({ path: join(SHOTS, `${one.name}-${++at}-${name}.png`) });
    };
    const { undo, redo, settled, step, wheel } = studioOn(page, shot);
    const part = async (name, run) => {
      t.diagnostic(name);
      await run();
    };
    const chip = `section:${section}:r1:fresh:desktop`;
    const zoom = async (name, times) => {
      for (let time = 0; time < times; time++) await page.getByRole('button', { name, exact: true }).click();
    };

    await sectionRowsIn(page, label).first().click();
    await chipSettled(app, chip);
    await settled('opened');
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await chipSettled(app, chip);
    await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
    await waitFor(() => undo.isEnabled(), 'picked');
    const fitted = await settled('picked');

    await part('the round shows', async () => {
      for (const time of [1, 2]) {
        const back = await step(undo, `undo-${time}`);
        assert.ok(roundIn(back));
        assert.deepEqual(back.view, fitted.view);
        assert.deepEqual((await step(redo, `redo-${time}`)).view, fitted.view);
      }
    });

    await page.getByRole('button', { name: 'Einpassen' }).click();
    await zoom('Vergrößern', 4);
    const near = await settled('near');

    await part('zoomed in, the round is out of view', async () => {
      const back = await step(undo, 'near-undo');
      assert.ok(roundIn(back));
      assert.equal(back.view[0], near.view[0]);
      assert.deepEqual((await step(redo, 'near-redo')).view, near.view);
    });

    await part('zoomed in, moved by hand between the steps', async () => {
      await step(undo, 'moved-undo');
      await wheel({ x: 30 });
      const moved = await settled('moved');
      const after = await step(redo, 'moved-redo');
      assert.equal(after.view[0], moved.view[0]);
      assert.notDeepEqual(after.view, near.view);
      assert.ok(pageIn(after));
    });

    await part('the way back in the chat line', async () => {
      const before = await settled('chat-before');
      const back = await step(undo, 'chat-undo');
      assert.ok(roundIn(back));
      assert.equal(back.view[0], before.view[0]);
      const way = page.locator('et-chat-panel').getByRole('button', { name: 'Zurück zu diesem Stand', exact: true });
      const after = await step(way.last(), 'chat-way-back');
      assert.deepEqual(after.view, before.view);
    });

    await part('a restart between undo and redo', async () => {
      const left = await step(undo, 'restart-undo');
      await app.stop();
      const { page: again } = await launchCanvasApp(t, { dir: app.dir, project: app.project });
      await chooseProduct(again, /Produkt A/u);
      const next = studioOn(again, shot);
      await sectionRowsIn(again, label).first().click();
      await waitFor(async () => (await next.read()).isOpen, 'the round shows again');
      const opened = await next.settled('restarted');
      const after = await next.step(next.redo, 'restart-redo');
      t.diagnostic(JSON.stringify({ left, opened, after }));
      assert.equal(after.view[0], opened.view[0]);
      assert.ok(pageIn(after));
    });
  });
}
