import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { inspecting } from './fixtures/inspecting.mjs';
import { BOTH, openProduct, squeezed } from './fixtures/split-canvas.mjs';

const PAGE = 'pages/start/page';
const REST = '<main data-section="rest" data-name="Rest"><h2>Bestand</h2></main>';
const CSS =
  'header { padding: 40px; min-height: 420px; } main { padding: 40px; min-height: 500px; } .feld { width: 260px; height: 200px; padding: 20px; background: white; }';
const CORNER = { across: 0.02, down: 0.05 };
const PRODUCTS = {
  werkzeugverleih: {
    html: `<header data-section="kopf" data-name="Kopf"><h1>Verleih</h1><div etOverlay mode="modal" role="dialog"><button id="auf" et-button type="button" etOverlayTrigger>Auswahl</button><ng-template etOverlaySurface><div class="feld"><h3>Bohrer</h3><p>Zwei Tage</p></div></ng-template></div></header>${REST}`,
    inside: '.et-overlay-runtime-root p',
    inspected: 'open',
    named: /› das Geöffnete$/u,
  },
  ruderclub: {
    html: `<header data-section="kopf" data-name="Kopf"><h1>Boote</h1><button id="auf" type="button" commandfor="plan" command="show-modal">Plan</button><dialog id="plan" class="feld"><h3>Achter</h3><p>Steg Nord</p></dialog></header>${REST}`,
    inside: 'dialog p',
    inspected: 'element',
    named: /› Steg Nord$/u,
  },
};

for (const [name, { html, inside, inspected, named }] of Object.entries(PRODUCTS))
  test(`${name}: a click in what is open outlines it, in the clicked state only`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, {
      [`${PAGE}.html`]: html,
      [`${PAGE}.css`]: CSS,
      [`${PAGE}.drawings.html`]: '<page data-drawing="Offen" data-press="auf"></page>',
    });
    const { page, canvas, shot, product } = app;
    const { mark: hovered, move, pointIn } = inspecting(app);
    const frame = (id) => canvas().locator(`[data-frame-box="${id}"]`);
    const STATE = BOTH.map((device) => `page-drawing-offen:${device}`);
    const marks = () =>
      canvas()
        .locator('[data-frame-box]')
        .evaluateAll((boxes, selector) => {
          const found = {};
          for (const box of boxes)
            for (const mark of box.querySelectorAll('.outline-4.outline-et-tone-brand-fill')) {
              const { left, top, right, bottom } = mark.getBoundingClientRect();
              const word = box.querySelector(selector)?.getBoundingClientRect();
              const isWord =
                !!word && Math.abs(word.width - (right - left)) < 2 && Math.abs(word.height - (bottom - top)) < 2;
              const head = box.querySelector('[data-section="kopf"]').getBoundingClientRect();
              const holds =
                !!word && word.left >= left && word.right <= right && word.top >= top && word.bottom <= bottom;
              const isHead = Math.abs(head.width - (right - left)) < 2 && Math.abs(head.height - (bottom - top)) < 2;
              found[box.dataset.frameBox] = isHead
                ? `section${getComputedStyle(mark).clipPath === 'none' ? '' : ' cut'}`
                : isWord
                  ? 'element'
                  : holds
                    ? 'open'
                    : 'other';
            }

          return found;
        }, inside);
    const is = async (read, wanted, what) => {
      let last;
      await waitFor(async () => JSON.stringify((last = await read())) === JSON.stringify(wanted), what, 15_000).catch(
        () => assert.deepEqual(last, wanted, what),
      );
    };
    const click = async (place, spot) => {
      await move(await pointIn(place, spot));
      await page.mouse.down();
      await page.mouse.up();
    };
    const all = (value, ids) => Object.fromEntries(ids.map((id) => [id, value]));
    const context = async () => (await page.getByText(/^Im Kontext:/u).allInnerTexts()).map(squeezed).join();
    await waitFor(async () => (await canvas().locator(inside).count()) >= 2, 'the open state', 90_000);
    await page.waitForTimeout(1500);

    await click(frame(STATE[0]).locator(inside).first());
    await is(marks, all('open', STATE), 'the click inside');
    assert.match(await context(), /„Offen“ › Kopf › das Geöffnete/u);
    await shot(`open-mark-${name}`);
    await move(await pointIn(frame(STATE[0]).locator(inside).first()));
    await page.keyboard.down('Control');
    await waitFor(hovered, 'the outline under Ctrl', 10_000);
    await page.mouse.down();
    await page.mouse.up();
    await page.keyboard.up('Control');
    await is(marks, all(inspected, STATE), 'Ctrl + click inside');
    assert.match(await context(), named);
    await click(frame(STATE[0]).locator('[data-section="kopf"]'), CORNER);
    await is(marks, all('section cut', STATE), 'the click beside it');
    await page.locator('et-tree[aria-label="Aufbau"] .et-tree-node-label', { hasText: 'Kopf' }).first().click();
    await is(marks, all('section cut', STATE), 'the row in the marked state');
    await page.waitForTimeout(1500);
    await click(frame('page:desktop').locator('[data-section="kopf"]'), CORNER);
    await is(marks, all('section', ['page:desktop', 'page:phone']), 'the click on the page itself');

    await writeFile(
      join(product, `${PAGE}.css`),
      `${CSS} @media (max-width: 600px) { .feld { display: none !important; } }`,
    );
    await waitFor(
      async () => !(await frame(STATE[1]).locator(inside).first().isVisible()),
      'closed on the phone',
      60_000,
    );
    await page.waitForTimeout(1500);
    await click(frame(STATE[0]).locator(inside).first());
    await is(marks, all('open', [STATE[0]]), 'open on the desktop only');
  });

test(
  'of two open dialogs the clicked one is outlined, cut where the other covers it',
  { timeout: 300_000 },
  async (t) => {
    const app = await openProduct(t, {
      [`${PAGE}.html`]: `<header data-section="kopf" data-name="Kopf"><button id="auf" type="button" commandfor="plan" command="show-modal">Plan</button><dialog id="plan"><p>Achter</p><button id="mehr" type="button" commandfor="ort" command="show-modal">Ort</button></dialog><dialog id="ort"><p>Steg</p></dialog></header>${REST}`,
      [`${PAGE}.css`]: `${CSS} dialog { background: white; } #plan { width: 300px; height: 400px; } #ort { width: 160px; height: 120px; }`,
      [`${PAGE}.drawings.html`]: '<page data-drawing="Offen" data-press="auf mehr"></page>',
    });
    const { page, canvas } = app;
    const { move, pointIn } = inspecting(app);
    const frame = canvas().locator('[data-frame-box="page-drawing-offen:desktop"]');
    const marked = () =>
      frame.evaluate((box) =>
        [...box.querySelectorAll('.outline-4.outline-et-tone-brand-fill')].map((mark) => {
          const { width, height } = mark.getBoundingClientRect();
          const dialog = [...box.querySelectorAll('dialog')].find((one) => {
            const rect = one.getBoundingClientRect();

            return Math.abs(rect.width - width) < 2 && Math.abs(rect.height - height) < 2;
          });

          return `${dialog?.id}${getComputedStyle(mark).clipPath === 'none' ? '' : ' cut'}`;
        }),
      );
    await waitFor(() => frame.locator('#ort p').isVisible(), 'both dialogs open', 90_000);
    await page.waitForTimeout(1500);
    for (const [id, wanted] of [
      ['plan', 'plan cut'],
      ['ort', 'ort'],
    ]) {
      await move(await pointIn(frame.locator(`#${id}`), CORNER));
      await page.mouse.down();
      await page.mouse.up();
      let last;
      await waitFor(async () => (last = (await marked()).join()) === wanted, wanted, 15_000).catch(() =>
        assert.equal(last, wanted),
      );
    }
  },
);

const BLANK = '<div class="leer"></div><main data-section="rest" data-name="Rest"><h2>Bestand</h2></main>';
const BLANK_CSS =
  '.leer { height: 800px; } .feld { box-sizing: border-box; width: 260px; height: 200px; padding: 20px; background: white; }';
const OVER_BLANK = {
  werkzeugverleih: `<header data-section="kopf" data-name="Kopf"><div etOverlay mode="modal" role="dialog"><button id="auf" et-button type="button" etOverlayTrigger>Auswahl</button><ng-template etOverlaySurface><div class="feld"><p>Zwei Tage</p></div></ng-template></div></header>${BLANK}`,
  ruderclub: `<header data-section="kopf" data-name="Kopf"><button id="auf" type="button" commandfor="plan" command="show-modal">Plan</button></header>${BLANK}<dialog id="plan" class="feld"><p>Steg Nord</p></dialog>`,
};

for (const [name, html] of Object.entries(OVER_BLANK))
  test(`${name}: what is open is outlined where no section lies under it`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, {
      [`${PAGE}.html`]: html,
      [`${PAGE}.css`]: BLANK_CSS,
      [`${PAGE}.drawings.html`]: '<page data-drawing="Offen" data-press="auf"></page>',
    });
    const { page, canvas, shot } = app;
    const { move, pointIn } = inspecting(app);
    const STATE = BOTH.map((device) => `page-drawing-offen:${device}`);
    const frame = canvas().locator(`[data-frame-box="${STATE[0]}"]`);
    const marks = () =>
      canvas()
        .locator('[data-frame-box]')
        .evaluateAll((boxes) =>
          boxes.flatMap((box) =>
            [...box.querySelectorAll('.outline-4.outline-et-tone-brand-fill')].map((mark) => {
              const [area, seen] = [box.querySelector('.feld'), mark].map((one) => one?.getBoundingClientRect());
              const isArea = ['left', 'top', 'width', 'height'].every((key) => Math.abs(area?.[key] - seen[key]) < 2);

              return `${box.dataset.frameBox} ${isArea ? 'open' : 'other'}`;
            }),
          ),
        );
    const are = async (wanted, what) => {
      let last;
      await waitFor(async () => (last = await marks()).join() === wanted.join(), what, 15_000).catch(() =>
        assert.deepEqual(last, wanted, what),
      );
    };
    const click = async (place, spot) => {
      await move(await pointIn(place, spot));
      await page.mouse.down();
      await page.mouse.up();
    };
    const context = async () => (await page.getByText(/^Im Kontext:/u).allInnerTexts()).map(squeezed).join();
    await waitFor(async () => (await canvas().locator('.feld').count()) >= 2, 'the open state', 90_000);
    await page.waitForTimeout(1500);

    await click(frame.locator('.feld'), CORNER);
    await are(
      STATE.map((id) => `${id} open`),
      'the click on its body',
    );
    assert.match(await context(), /„Offen“ › das Geöffnete/u);
    await shot(`open-mark-blank-${name}`);
    await page.keyboard.press('Escape');
    await are([], 'Escape');
    await click(frame.locator('.leer'), CORNER);
    await page.waitForTimeout(1000);
    await are([], 'the click beside it');
  });
