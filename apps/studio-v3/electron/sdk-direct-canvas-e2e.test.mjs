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

const OVERLAY_PAGE = `<section data-section="antraege" data-name="Anträge"><h2>Anträge</h2>
<button et-button class="blatt" type="button" [etSheetTrigger]="blatt">Filter</button><ng-template #blatt><p class="blatt-inhalt">Filter wählen</p></ng-template>
<div etOverlay mode="modal" role="dialog"><button et-button class="frage" type="button" etOverlayTrigger>Löschen</button><ng-template etOverlaySurface><p class="frage-inhalt">Wirklich löschen?</p></ng-template></div>
<button et-button class="hinweis" type="button" (click)="oeffnen()">Hinweis</button></section>`;
const OVERLAY_SOURCE = `import { Component } from '@angular/core';
import { createOverlayOpener, defineOverlay, dialogOverlayStrategy } from '@ethlete/components';
@Component({ selector: 'app-hinweis', template: '<p class="hinweis-inhalt">Gespeichert</p>' })
class Hinweis {}
export class Seite {
  private hinweis = createOverlayOpener(defineOverlay({ component: Hinweis, strategies: dialogOverlayStrategy() }));
  protected oeffnen() { this.hinweis.open(); }
}`;

test(
  'a sheet and dialogs written directly open inside their own frame at its scale, and close',
  { timeout: 240_000 },
  async (t) => {
    const { page, canvas, shot } = await openProduct(t, {
      'pages/start/page.html': OVERLAY_PAGE,
      'pages/start/page.css': CSS,
      'pages/start/page.component.ts': OVERLAY_SOURCE,
    });
    const seen = {};
    for (const device of ['desktop', 'phone']) {
      const box = canvas().locator(`[data-frame-box="page:${device}"]`);
      await waitFor(async () => (await box.locator('.hinweis').count()) === 1, `the ${device} page`, 40_000);
      await page.waitForTimeout(1500);
      await page.mouse.dblclick(...(await centerOf(box.locator('h2'))));
      await waitFor(async () => (await box.getAttribute('data-operating')) !== null, `the ${device} frame in use`);
      for (const name of ['blatt', 'frage', 'hinweis']) {
        const content = canvas().locator(`.${name}-inhalt`);
        await page.mouse.click(...(await centerOf(box.locator(`.${name}`))));
        const isOpen = await waitFor(async () => (await content.count()) === 1, `${name} opens`, 6_000).catch(
          () => false,
        );
        await page.waitForTimeout(800);
        await shot(`overlay-${device}-${name}`);
        seen[`${device} ${name}`] = isOpen
          ? await content.evaluate((element) => {
              const frame = element.closest('[data-frame-box]');
              const [inner, outer] = [element, frame ?? document.body].map((node) => node.getBoundingClientRect());
              const isInside =
                inner.left >= outer.left - 1 &&
                inner.right <= outer.right + 1 &&
                inner.top >= outer.top - 1 &&
                inner.bottom <= outer.bottom + 1;
              const isScaled =
                Math.abs(inner.width / element.offsetWidth - outer.width / (frame ?? document.body).offsetWidth) < 0.02;

              return `${frame?.dataset.frameBox ?? 'outside every frame'}${isInside ? '' : ', cut'}${isScaled ? '' : ', unscaled'}`;
            })
          : 'closed';
        await page.keyboard.press('Escape');
        if (isOpen) await waitFor(async () => (await content.count()) === 0, `${name} closes`, 10_000);
        if ((await box.getAttribute('data-operating')) === null)
          await page.mouse.dblclick(...(await centerOf(box.locator('h2'))));
        await page.waitForTimeout(400);
      }
      await page.keyboard.press('Escape');
      await waitFor(
        async () => (await box.getAttribute('data-operating')) === null,
        `the use of the ${device} frame ends`,
      );
    }
    const placed = (device) => ['blatt', 'frage', 'hinweis'].map((name) => [`${device} ${name}`, `page:${device}`]);
    assert.deepEqual(seen, Object.fromEntries([...placed('desktop'), ...placed('phone')]));
  },
);
