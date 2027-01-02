import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { inspecting } from './fixtures/inspecting.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { pressVariant, variantFrame, withVariant } from './fixtures/pressed-variant.mjs';
import { BOTH, openProduct, squeezed } from './fixtures/split-canvas.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const PAGE = 'pages/start/page';
const TOP = `<button type="button" id="oben" (click)="fenster.showModal()">Oben</button>
<button type="button" id="nichts" (click)="fenster.show()">Nichts</button><dialog #fenster>Fenster</dialog>`;
const LOW = `<section data-section="lang" data-name="Lang" style="height: 2400px"></section>
<section data-section="tief" data-name="Tief" style="height: 1200px">
<button et-button type="button" id="unten" [etSheetTrigger]="blatt">Unten</button><ng-template #blatt><p>Inhalt</p></ng-template></section>`;
const STATES = ['oben', 'unten', 'nichts'];

/** Every height each frame of the page is painted at, from now on. */
const watchHeights = () => {
  if (!location.href.includes('canvas.html') || globalThis.frameHeights) return;
  const heights = (globalThis.frameHeights = {});
  const look = () => {
    for (const { dataset, clientHeight } of document.querySelectorAll('[data-frame-box^="page"]')) {
      const seen = (heights[dataset.frameBox] ??= []);
      if (seen.at(-1) !== clientHeight) seen.push(clientHeight);
    }
    requestAnimationFrame(look);
  };
  look();
};

const filesOf = async (id) => {
  const root = join(PAGES, id);
  const files = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name).slice(root.length + 1);
    if (entry.isFile() && /^(?:foundations|assets)\//u.test(path))
      files[path] = await readFile(join(root, path), 'utf8');
  }
  const [html, css, source] = await Promise.all(
    ['html', 'css', 'component.ts'].map((ending) =>
      readFile(join(root, `pages/start/layouts-round-1/seite.${ending}`), 'utf8'),
    ),
  );

  return {
    ...files,
    [`${PAGE}.html`]: html.replace('</header>', `${TOP}</header>`).replace('<footer', `${LOW}<footer`),
    [`${PAGE}.css`]: css,
    [`${PAGE}.component.ts`]: source,
    [`${PAGE}.drawings.html`]: STATES.map(
      (press) => `<page data-drawing="${press}" data-press="${press}"></page>`,
    ).join('\n'),
  };
};

for (const product of ['tischlerei', 'lagerleitstand'])
  test(
    `${product}: a state with something open over the page ends with its screen`,
    { timeout: 300_000 },
    async (t) => {
      const {
        page,
        product: folder,
        canvas,
        shot,
        errors,
      } = await openProduct(t, await filesOf(product), {
        beforeProduct: async (opened) => {
          await opened.addInitScript(watchHeights);
          for (const frame of opened.frames()) await frame.evaluate(watchHeights);
        },
      });
      const read = () =>
        canvas()
          .locator('body')
          .evaluate(() =>
            [...document.querySelectorAll('[data-frame-box^="page"]')].map((box) => {
              const outer = box.getBoundingClientRect();
              const zoom = outer.width / box.offsetWidth;
              const placeOf = (selector) => {
                const rect = box.querySelector(selector)?.getBoundingClientRect();

                return rect && [(rect.top - outer.top) / zoom, (rect.bottom - outer.top) / zoom];
              };

              return {
                id: box.dataset.frameBox,
                top: box.offsetTop,
                height: box.clientHeight,
                screen: Math.round(parseFloat(getComputedStyle(box).getPropertyValue('--studio-vh')) * 100),
                open: box.querySelectorAll('.et-overlay-runtime-root, dialog[open]').length,
                pressed: placeOf('#unten'),
                dialog: placeOf('dialog[open]'),
              };
            }),
          );
      const settled = () =>
        waitFor(
          async () => {
            const frames = await read();

            return frames.length === 8 && frames.slice(2).every(({ open }) => open);
          },
          'all states',
          90_000,
        );
      await settled();
      await page.waitForTimeout(2500);
      const frames = await read();
      await shot(product);
      t.diagnostic(JSON.stringify(frames));
      for (const [index, device] of BOTH.entries()) {
        const [normal, top, low, none] = [0, 2, 4, 6].map((at) => frames[at + index]);
        assert.ok(normal.height > normal.screen * 2, `${device}: the page keeps its length`);
        assert.deepEqual([top.height, low.height], [top.screen, low.screen], `${device}: one screen high`);
        assert.ok(none.height > none.screen * 2, `${device}: nothing over the page, full length`);
        assert.ok(low.pressed[0] >= 0 && low.pressed[1] <= low.screen, `${device}: shows what was pressed`);
        assert.ok(top.dialog[0] >= 0 && top.dialog[1] <= top.screen, `${device}: shows what opened`);
        assert.ok(low.top - top.top < 1400 && none.top - low.top < 1400, `${device}: no gap`);
      }

      const firstHeights = await canvas().evaluate(() => globalThis.frameHeights);
      t.diagnostic(JSON.stringify(firstHeights));
      for (const { id, screen } of frames.slice(2, 6))
        assert.ok(Math.max(...firstHeights[id]) <= screen, `${id}: never at page length while it loads`);

      const placesOf = (all) => all.map(({ id, top, height }) => [id, top, height]);
      const seen = await canvas()
        .locator('body')
        .evaluateHandle(() => {
          const places = new Set();
          const look = () => {
            places.add(
              [...document.querySelectorAll('[data-frame-box^="page"]')]
                .map((b) => [b.offsetTop, b.clientHeight])
                .join(),
            );
            requestAnimationFrame(look);
          };
          look();

          return places;
        });
      const source = await readFile(join(folder, `${PAGE}.html`), 'utf8');
      await writeFile(join(folder, `${PAGE}.html`), source.replace('>Unten<', '>Tiefer<'));
      await canvas().locator('#unten', { hasText: 'Tiefer' }).first().waitFor({ state: 'attached', timeout: 30_000 });
      await page.waitForTimeout(4000);
      await settled();
      assert.deepEqual(placesOf(await read()), placesOf(frames), 'the same places after it is drawn again');
      assert.equal(await seen.evaluate((places) => places.size), 1, 'no jump while it is drawn again');

      const longer = (await readFile(join(folder, `${PAGE}.html`), 'utf8')).replace('height: 2400px', 'height: 3300px');
      await writeFile(join(folder, `${PAGE}.html`), longer);
      await waitFor(async () => (await read())[0].height > frames[0].height + 800, 'the longer page', 30_000);
      await page.waitForTimeout(4000);
      await settled();
      for (const { id, pressed, screen } of (await read()).slice(4, 6))
        assert.ok(pressed[0] >= 0 && pressed[1] <= screen, `${id}: follows what is pressed, ${pressed}`);
      assert.deepEqual(errors, []);
    },
  );

for (const product of ['tischlerei', 'lagerleitstand']) {
  test(
    `${product}: a variant with something open over the page ends with its screen`,
    { timeout: 300_000 },
    async (t) => {
      const { page, product: folder, canvas, shot, errors } = await openProduct(t, withVariant(await filesOf(product)));
      const heights = (pressed) =>
        Promise.all(
          BOTH.map((device) =>
            canvas()
              .locator(`[data-frame-box="${variantFrame(device)}"]`)
              .evaluate((box, id) => {
                const outer = box.getBoundingClientRect();
                const { top, bottom } = box.querySelector(`#${id}`).getBoundingClientRect();

                return { height: box.clientHeight, isShown: top >= outer.top && bottom <= outer.bottom };
              }, pressed),
          ),
        );
      const are = (check, what, pressed = 'unten') =>
        waitFor(async () => (await heights(pressed).catch(() => null))?.every(check), what, 60_000);
      await are(({ height }) => height > 2400, 'whole variants');
      for (const pressed of ['oben', 'unten']) {
        await pressVariant(folder, pressed);
        await are(
          ({ height, isShown }, index) => height === [800, 844][index] && isShown,
          `cut to "${pressed}"`,
          pressed,
        );
        await shot(`${product}-variant-${pressed}`);
        await pressVariant(folder);
        await are(({ height }) => height > 2400, `whole again after "${pressed}"`);
      }
      await page.waitForTimeout(500);
      assert.deepEqual(errors, []);
    },
  );

  test(`${product}: a cut state is marked, inspected and commented like a page`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, await filesOf(product));
    const { page, canvas, shot, errors } = app;
    const { mark, placed, move, pointIn, isGone } = inspecting(app);
    const box = canvas().locator('[data-frame-box^="page-drawing-"][data-frame-box$=":desktop"]').nth(1);
    const text = box.locator('.et-overlay-runtime-root p', { hasText: 'Inhalt' });
    await text.waitFor({ timeout: 90_000 });
    await page.waitForTimeout(2500);
    await placed(await box.getAttribute('data-frame-box'), { scale: 0.5 });
    const pressed = box.locator('#unten');
    const isOn = async (locator, what, target = pressed) => {
      let seen, own;
      await waitFor(
        async () => {
          seen = await locator();
          own = await target.evaluate((element) => element.getBoundingClientRect().toJSON());

          return !!seen && ['x', 'y', 'width', 'height'].every((side) => Math.abs(seen[side] - own[side]) < 2);
        },
        what,
        15_000,
      ).catch(() => assert.fail(`${what}: ${JSON.stringify([seen, own])}`));
    };
    const context = async () => (await page.getByText(/^Im Kontext:/u).allInnerTexts()).map(squeezed).join();

    await page.keyboard.down('Control');
    await move(await pointIn(pressed));
    await isOn(async () => (await mark())?.box, 'Ctrl + hover outlines what was pressed');
    await page.keyboard.up('Control');
    await isGone('without Ctrl');

    const scrolledIn = (frame) => frame.evaluate((element) => element.querySelector('[data-frame-scroll]').scrollTop);
    const scrolledBefore = await scrolledIn(box);
    const at = await pointIn(pressed);
    await page.keyboard.down('Control');
    await page.mouse.click(at.x, at.y);
    await page.keyboard.up('Control');
    await waitFor(
      async () => /Startseite „unten“ › .*Unten$/u.test(await context()),
      'the click takes it into the context',
      15_000,
    ).catch(async () => assert.fail(`the context after the click: ${await context()}`));
    const phoneId = (await box.getAttribute('data-frame-box')).replace(/:desktop$/u, ':phone');
    await waitFor(
      () =>
        canvas()
          .locator(`[data-frame-box="${phoneId}"]`)
          .evaluate((frame) => {
            const section = frame.querySelector('[data-section="tief"]');

            return Math.abs(section.getBoundingClientRect().top - frame.getBoundingClientRect().top) < 2;
          }),
      'the phone beside it rolls to the section, which it showed only in part',
      15_000,
    );
    assert.equal(await scrolledIn(box), scrolledBefore, 'the frame clicked in does not roll');
    await isOn(
      () =>
        box.evaluate((frame) => {
          const marks = [...frame.querySelectorAll('.outline-et-tone-brand-fill')];

          return marks.at(-1)?.getBoundingClientRect().toJSON();
        }),
      'its mark',
    );
    const selected = page.locator('et-tree[aria-label="Aufbau"] [aria-selected="true"] .et-tree-node-label');
    await waitFor(async () => (await selected.allInnerTexts()).map(squeezed).join() === 'Unten', 'its row', 15_000);
    await shot(`${product}-marked`);

    const below = await box.boundingBox();
    await page.mouse.click(below.x + 200, below.y + below.height + 12);
    await waitFor(async () => !(await context()).endsWith('Unten'), 'a click below the cut leaves the state', 15_000);

    await page.getByRole('button', { name: 'Kommentar (C)' }).click();
    const spot = await pointIn(pressed);
    await page.mouse.click(spot.x, spot.y);
    const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
    await field.fill('Mehr Text');
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    const pin = page.locator('[data-pin][title="Mehr Text"]');
    await pin.waitFor({ timeout: 15_000 });
    const [stood, own] = [await pin.boundingBox(), await pointIn(pressed)];
    assert.ok(
      Math.hypot(stood.x - own.x, stood.y - own.y) < 40,
      `the pin stands where it was set: ${stood.x} ${stood.y}`,
    );
    assert.deepEqual(errors, []);
  });

  test(`${product}: a person closes in the prototype what a cut state has open`, { timeout: 300_000 }, async (t) => {
    const { page, canvas, shot, errors } = await openProduct(t, await filesOf(product));
    const states = canvas().locator('[data-frame-box^="page-drawing-"][data-frame-box$=":desktop"]');
    const open = '.et-overlay-runtime-root, dialog[open]';
    await waitFor(async () => (await states.locator(open).count()) === 3, 'all states', 90_000);
    await page.waitForTimeout(2500);
    const pages = page.locator('et-tree[aria-label="Seiten"]');
    await pages.locator('[aria-expanded="false"]').first().focus();
    await page.keyboard.press('ArrowRight');
    for (const state of ['oben', 'unten']) {
      for (const device of BOTH)
        for (const closing of state === 'unten' ? ['Escape', 'beside'] : ['Escape']) {
          const name = `${state} ${device} ${closing}`;
          await pages.locator('.et-tree-node-label').filter({ hasText: state }).click();
          await waitFor(
            async () => (await pages.locator('[aria-selected="true"]').innerText()).includes(state),
            `${name}: its row`,
            20_000,
          );
          const screen = await openPrototype({ page, canvas: canvas() }, device);
          await waitFor(async () => (await screen.locator(open).count()) === 1, `${name}: starts open`, 20_000);
          await page.waitForTimeout(1000);
          await shot(`${product}-${name.replaceAll(' ', '-')}`);
          const place = await screen.boundingBox();
          if (closing === 'Escape') await page.keyboard.press('Escape');
          else await page.mouse.click(place.x + place.width * 0.1, place.y + 30);
          await waitFor(async () => !(await screen.locator(open).count()), `${name}: closes`, 10_000);
          assert.equal(await screen.count(), 1, `${name}: the prototype stays`);
          await leavePrototype({ page, canvas: canvas() });
          assert.equal(await states.locator(open).count(), 3, `${name}: every state is open back on the canvas`);
        }
    }
    assert.deepEqual(errors, []);
  });
}
