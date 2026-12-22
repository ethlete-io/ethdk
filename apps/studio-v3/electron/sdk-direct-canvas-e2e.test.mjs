import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const PAGE = `<section data-section="antraege" data-name="Anträge"><h2>Anträge</h2>
<et-tab-group><et-tab label="Offen"><div class="karte">Drei offen</div></et-tab><et-tab label="Erledigt"><div class="karte">Neun erledigt</div></et-tab></et-tab-group>
<div etMenu><button et-button etMenuTrigger type="button">Aktionen</button><ng-template etMenuSurface><et-menu><button et-menu-item type="button">Archivieren</button></et-menu></ng-template></div>
<et-form-field><et-label>Status</et-label><et-select placeholder="Alle"><et-select-option value="neu">Neu</et-select-option><et-select-option value="alt">Alt</et-select-option></et-select></et-form-field>
<button et-button class="hilfe" type="button" etTooltip="Nur für dich sichtbar">Hilfe</button></section>`;
const CSS = 'section{padding:32px;display:grid;gap:24px}.karte{padding:40px;background:#dfe6ea;color:#123}';

const centerOf = async (locator) => {
  const box = await locator.boundingBox();

  return [box.x + box.width / 2, box.y + box.height / 2];
};

test(
  'SDK components written directly work in use, and their overlays open inside their own frame',
  { timeout: 240_000 },
  async (t) => {
    const { page, canvas, shot } = await openProduct(t, { 'pages/start/page.html': PAGE, 'pages/start/page.css': CSS });
    const box = canvas().locator('[data-frame-box="page:desktop"]');
    const click = async (locator) => page.mouse.click(...(await centerOf(locator)));
    const boxHolding = (selector) =>
      waitFor(
        () =>
          canvas()
            .locator(selector)
            .first()
            .evaluate(
              (element) => element.closest('[data-frame-box]')?.dataset.frameBox ?? 'outside every frame',
              null,
              {
                timeout: 1000,
              },
            ),
        `${selector} opens`,
        10_000,
      );
    await waitFor(async () => (await box.locator('[role=tab]').count()) === 2, 'the tabs');
    await page.waitForTimeout(1500);

    await click(box.locator('.karte').first());
    await waitFor(
      () =>
        page
          .getByText(/Im Kontext:.*Anträge/u)
          .first()
          .isVisible(),
      'a click on the card selects its section',
      10_000,
    );
    await page.waitForTimeout(500);
    await shot('direct-1-selected');
    assert.equal(await box.getAttribute('data-operating'), null, 'a click does not start the use of the frame');

    await page.mouse.dblclick(...(await centerOf(box.locator('h2'))));
    await waitFor(async () => (await box.getAttribute('data-operating')) !== null, 'the frame in use');
    const second = box.locator('[role=tab]').nth(1);
    await click(second);
    await waitFor(async () => (await second.getAttribute('aria-selected')) === 'true', 'the second tab', 10_000);
    await page.waitForTimeout(500);
    await shot('direct-2-tab');

    const places = {};
    await click(box.locator('[etMenuTrigger]'));
    places.menu = await boxHolding('et-menu');
    await page.waitForTimeout(500);
    await shot('direct-3-menu');
    await page.keyboard.press('Escape');
    await waitFor(async () => (await canvas().locator('et-menu').count()) === 0, 'the menu closes');
    assert.notEqual(await box.getAttribute('data-operating'), null, 'Esc closes the menu first');

    await click(box.locator('et-select'));
    places.select = await boxHolding('et-select-panel, [role=listbox]');
    await page.waitForTimeout(500);
    await shot('direct-4-select');
    await page.keyboard.press('Escape');
    await waitFor(async () => (await canvas().locator('[role=listbox]').count()) === 0, 'the select closes');

    await page.mouse.move(...(await centerOf(box.locator('.hilfe'))));
    places.tooltip = await boxHolding('et-tooltip');
    await page.waitForTimeout(300);
    await shot('direct-5-tooltip');
    assert.deepEqual(places, { menu: 'page:desktop', select: 'page:desktop', tooltip: 'page:desktop' });
  },
);
