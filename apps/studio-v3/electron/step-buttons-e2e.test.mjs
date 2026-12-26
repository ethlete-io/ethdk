import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { chipSettled, chooseProduct, openProduct } from './fixtures/split-canvas.mjs';

const SHOTS = process.env.STEP_SHOTS;
const FOREIGN = 'assets/images/fremd.svg';

const slowWrites = fileURLToPath(new URL('./fixtures/slow-write-studio.mjs', import.meta.url));
const TYPE_ROUND = await readFile(new URL('./fixtures/typography-round-1.json', import.meta.url), 'utf8');
const LONG = 'Zeichne lange weiter';
const LONG_PAGE = 'Alles über unsere Arbeitsweise und die Menschen dahinter';
const LONG_PRODUCT = 'Produkt A mit einem Namen, der länger ist als der Platz in der Leiste';
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

/** The files below `dir` whose path matches `wanted`, as text. */
const readAll = async (dir, wanted) => {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .filter((path) => wanted.test(path))
    .sort();

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(dir, path), 'latin1')])),
  );
};

const filesOf = async (t, one, wanted = /^(?:elements|components|data)\/|^pages\/start\/page\.|^parts\.json$/u) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-steps-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeSectionPick(dir, one, { replaces: true });
  const files = await readAll(dir, wanted);

  return Object.fromEntries(
    Object.entries(files).map(([path, text]) => [path, Buffer.from(text, 'latin1').toString('utf8')]),
  );
};

/** A `claude` that answers every pick at once and works on `LONG` until the returned function is called. */
const agentOf = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-steps-agent-'));
  const [bin, script, gate] = ['bin', 'script.json', 'gate'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(
    script,
    JSON.stringify([
      { when: LONG, gate, files: {}, say: 'Fertig.' },
      { when: 'bernommen', files: {}, say: 'Gut.' },
    ]),
  );
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
  t.after(async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });

  return () => writeFile(gate, '');
};

const barOf = (page) => {
  const header = page.locator('[data-canvas-header]');
  const [undo, redo] = ['Rückgängig', 'Wiederholen'].map((name) => header.getByRole('button', { name, exact: true }));
  const areOn = (back, forward) =>
    waitFor(
      async () => {
        // Both in one read: a step that begins between two reads looks like the state after it.
        const [canUndo, canRedo] = await header.evaluate((element) =>
          ['Rückgängig', 'Wiederholen'].map((name) => {
            const button = element.querySelector(`[aria-label="${name}"]`);

            return !!button && !button.disabled && button.getAttribute('aria-disabled') !== 'true';
          }),
        );

        return canUndo === back && canRedo === forward;
      },
      `undo ${back}, redo ${forward}`,
      30_000,
    );
  /** What both buttons are, one after the other, from now on: `[undo, redo]` each time one of them changes. */
  const changes = async () => {
    const seen = await header.evaluateHandle((element) => {
      const buttons = ['Rückgängig', 'Wiederholen'].map((name) => element.querySelector(`[aria-label="${name}"]`));
      const isOn = (button) => !button.disabled && button.getAttribute('aria-disabled') !== 'true';
      const all = [];
      new MutationObserver(() => all.push(buttons.map(isOn))).observe(element, {
        attributes: true,
        attributeFilter: ['disabled', 'aria-disabled'],
        subtree: true,
      });

      return all;
    });

    return () => seen.jsonValue();
  };

  return { header, undo, redo, areOn, changes };
};

const shotOf = (page, one) => async (name) => {
  if (!SHOTS || one !== PICKS[0]) return;
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};

const labelOf = (files, { section }) => JSON.parse(files[`elements/${section}/${section}.json`]).name;

const moveSection = async (page, label) => {
  await sectionRowsIn(page, label).first().click();
  const down = page.getByRole('button', { name: /nach unten/iu });
  await ((await down.isEnabled()) ? down : page.getByRole('button', { name: /nach oben/iu })).click();
};

const focusOn = (frame) =>
  frame.evaluate(() => {
    document.body.tabIndex = -1;
    document.body.focus();
  });

for (const one of PICKS) {
  test(`${one.name}: both buttons stay off while Studio names the parts after opening`, async (t) => {
    const { page, output } = await openProduct(t, await filesOf(t, one), { launcher: slowWrites });
    const { areOn, changes } = barOf(page);
    await areOn(false, false);
    const seen = await changes();
    assert.doesNotMatch(output(), /names of produkt-a/u, 'the buttons are watched before the names are written');
    await waitFor(() => /names of produkt-a after \d+ ms: \w+/u.test(output()), 'the names are written');
    await delay(1_000);
    assert.deepEqual(
      (await seen()).filter(([canUndo]) => canUndo),
      [],
    );
    await areOn(false, false);
  });

  test(`${one.name}: the buttons and the keys step back and forward, a text field keeps its keys`, async (t) => {
    const files = await filesOf(t, one);
    const { page, product, canvas } = await openProduct(t, files);
    const { undo, redo, areOn } = barOf(page);
    const shot = shotOf(page, one);
    const order = () => readFile(join(product, 'pages/start/page.html'), 'utf8');
    const isThere = () => readFile(join(product, FOREIGN)).then(Boolean, () => false);

    await areOn(false, false);
    await shot('both-off');
    const before = await order();
    await moveSection(page, labelOf(files, one));
    await areOn(true, false);
    const moved = await order();
    assert.notEqual(moved, before);
    await mkdir(join(product, 'assets/images'), { recursive: true });
    await writeFile(join(product, FOREIGN), '<svg xmlns="http://www.w3.org/2000/svg"/>\n');

    await undo.click();
    await waitFor(async () => !(await isThere()), 'the edit from outside is taken back');
    await areOn(true, true);
    await shot('both-on');
    await undo.click();
    await areOn(false, true);
    await shot('undo-off');
    assert.equal(await order(), before);
    await redo.click();
    await areOn(true, true);
    assert.equal(await order(), moved);

    const input = page.locator('et-chat-panel textarea').first();
    await input.click();
    await page.keyboard.type('Hallo');
    await page.keyboard.press('Control+z');
    await waitFor(async () => (await input.inputValue()) !== 'Hallo', 'the field takes its text back');
    assert.equal(await order(), moved);
    await areOn(true, true);

    await focusOn(canvas());
    await page.keyboard.press('Control+z');
    await areOn(false, true);
    assert.equal(await order(), before);
    await focusOn(canvas());
    await page.keyboard.press('Control+Shift+z');
    await areOn(true, true);
    assert.equal(await order(), moved);
  });

  test(
    `${one.name}: a pick and a font change go back and forward with their old bytes, the buttons are off during work and during a step`,
    { timeout: 240_000 },
    async (t) => {
      const { section } = one;
      const files = {
        ...(await filesOf(
          t,
          one,
          /^(?:elements|components|data)\/|^pages\/start\/(?:page\.|[^/]+-round-1\/(?!.*seite\.))|^parts\.json$/u,
        )),
        'product.json': JSON.stringify({ name: LONG_PRODUCT }),
        'start/typography-round-2.json': TYPE_ROUND,
        'pages/zweite/page.json': JSON.stringify({ free: true, split: true, name: LONG_PAGE }),
        'pages/zweite/content.html': '<section data-section="dort" data-name="Dort"><h1>Dort</h1></section>',
        'pages/zweite/content.css': '',
      };
      const endWork = await agentOf(t);
      const app = await openProduct(t, files);
      const { page, product } = app;
      const { header, undo, redo, areOn, changes } = barOf(page);
      const shot = shotOf(page, one);
      const read = () =>
        readAll(product, /^(?:elements|components|data|pages|foundations|assets\/fonts)\/|^parts\.json$/u);
      const isAt = async (files, what) => {
        let now;
        await waitFor(async () => JSON.stringify((now = await read())) === JSON.stringify(files), what, 15_000).catch(
          () => assert.deepEqual(now, files, what),
        );
      };
      const namesWritten = (count) =>
        waitFor(
          () => (app.output().match(/names of produkt-a after \d+ ms: \w+/gu) ?? []).length === count,
          `the names are written ${count} times`,
        );
      const take = async (chip) => {
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await chipSettled(app, chip);
        await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
        await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      };

      await namesWritten(1);
      await areOn(false, false);
      const before = await read();
      await sectionRowsIn(page, labelOf(files, one)).first().click();
      await take(`section:${section}:r1:fresh:desktop`);
      await namesWritten(2);
      await areOn(true, false);
      const picked = await read();
      assert.notDeepEqual(picked, before);

      await app.pick('Schrift');
      const choose = page.locator('[data-chip^="r2:b"] [role="button"]').first();
      const adopt = page.getByRole('button', { name: 'Übernehmen', exact: true });
      // The round moves while its frames are drawn: a click then can miss the chip.
      await waitFor(async () => {
        await choose.click({ timeout: 5_000 });

        return adopt.isEnabled({ timeout: 2_000 });
      }, 'the other type is selected');
      await adopt.click();
      await waitFor(async () => JSON.stringify(await read()) !== JSON.stringify(picked), 'the type is written');
      await areOn(true, false);
      const typed = await read();

      const seen = await changes();
      // Both clicks in one task: the first step cannot have ended before the second click.
      await undo.evaluate((button) => {
        button.click();
        button.click();
      });
      await areOn(true, true);
      assert.deepEqual((await seen())[0], [false, false], 'both buttons are off while the step runs');
      await isAt(picked, 'the font change is taken back');
      await redo.click();
      await areOn(true, false);
      await isAt(typed, 'one step forward is the newest state: the second click made no step');
      await undo.click();
      await areOn(true, true);
      await isAt(picked, 'the font change is taken back again');
      await undo.click();
      await areOn(false, true);
      await isAt(before, 'the pick is taken back');
      await redo.click();
      await areOn(true, true);
      await isAt(picked, 'the pick is there again');
      await redo.click();
      await areOn(true, false);
      await isAt(typed, 'the font change is there again');
      await undo.click();
      await areOn(true, true);

      const input = page.getByLabel('Nachricht an den Agent');
      await input.fill(LONG);
      await input.press('Enter');
      await page.locator('et-chat-panel span.whitespace-pre-line').waitFor();
      await areOn(false, false);
      await shot('agent-works');
      await endWork();
      await areOn(true, true);
      await isAt(picked, 'the work changed nothing');

      await pageRowIn(page, LONG_PAGE).first().click();
      await page.setViewportSize({ width: 1024, height: 768 });
      await areOn(true, true);
      await pageRowIn(page, LONG_PAGE).locator('xpath=ancestor-or-self::*[@aria-selected="true"]').first().waitFor();
      await shot('1024-long-names');
      const bar = await header.boundingBox();
      for (const button of [undo, redo]) {
        const { x, width } = await button.boundingBox();
        assert.ok(x >= bar.x && x + width <= bar.x + bar.width, 'long names leave both buttons in the bar');
      }
    },
  );

  test(
    `${one.name}: a page or a field keeps the keys it handles, a held key makes one step, a restart and another product keep the steps`,
    { timeout: 240_000 },
    async (t) => {
      const files = await filesOf(t, one);
      const { page, dir, project, product, canvas, stop } = await openProduct(t, files);
      const { undo, areOn } = barOf(page);
      const order = () => readFile(join(product, 'pages/start/page.html'), 'utf8');
      const label = labelOf(files, one);
      const before = await order();
      const back = async () => {
        await undo.click();
        await areOn(true, true);
      };
      // From the middle state only a redo that finds it untouched ends at the newest one: a step the keys made before would take it.
      const redoIsNext = async () => {
        await page.keyboard.press('Control+Shift+z');
        await areOn(true, false);
      };

      await moveSection(page, label);
      await areOn(true, false);
      const moved = await order();
      await moveSection(page, label);
      await waitFor(async () => (await order()) !== moved, 'the second move is written');
      await areOn(true, false);

      await t.test('a page that handles the key itself', async () => {
        await back();
        await focusOn(canvas());
        const handled = await canvas().evaluateHandle(() => {
          const keys = [];
          document.body.addEventListener(
            'keydown',
            (event) => {
              if (event.key !== 'z') return;
              event.preventDefault();
              keys.push(event.key);
            },
            { signal: (window.pageKeys = new AbortController()).signal },
          );

          return keys;
        });
        await page.keyboard.press('Control+z');
        await canvas().evaluate(() => window.pageKeys.abort());
        assert.deepEqual(await handled.jsonValue(), ['z']);
        await redoIsNext();
      });

      await t.test('a field of the page', async () => {
        await back();
        await canvas().evaluate(() => {
          const field = document.createElement('input');
          field.id = 'step-field';
          document.body.append(field);
          field.focus();
        });
        const field = canvas().locator('#step-field');
        await page.keyboard.type('Hallo');
        await page.keyboard.press('Control+z');
        await waitFor(async () => (await field.inputValue()) !== 'Hallo', 'the field takes its text back', 15_000);
        await field.evaluate((element) => element.remove());
        await focusOn(canvas());
        await redoIsNext();
      });

      for (const [where, focus] of [
        ['canvas', () => focusOn(canvas())],
        ['shell', () => page.evaluate(() => document.activeElement?.blur())],
      ])
        await t.test(`a key held in the ${where}`, async () => {
          await focus();
          await page.keyboard.down('Control');
          await page.keyboard.down('z');
          await areOn(true, true);
          assert.equal(await order(), moved);
          await page.keyboard.down('z');
          await page.keyboard.up('z');
          await page.keyboard.up('Control');
          await redoIsNext();
        });

      await back();
      await stop();
      const designs = join(project, '.ethlete', 'design');
      const config = JSON.parse(await readFile(join(designs, 'config.json'), 'utf8'));
      config.products['produkt-b'] = config.products['produkt-a'];
      await cp(product, join(designs, 'produkt-b'), { recursive: true });
      await writeFile(join(designs, 'produkt-b', 'product.json'), JSON.stringify({ name: 'Anderes' }));
      await writeFile(join(designs, 'config.json'), JSON.stringify(config));

      const { page: again } = await launchCanvasApp(t, { dir, project });
      const bar = barOf(again);
      await chooseProduct(again, /Produkt A/u);
      await bar.areOn(true, true);
      await chooseProduct(again, /Anderes/u);
      await bar.areOn(false, false);
      await chooseProduct(again, /Produkt A/u);
      await bar.areOn(true, true);
      await bar.undo.click();
      await bar.areOn(false, true);
      assert.equal(await order(), before);
    },
  );
}
