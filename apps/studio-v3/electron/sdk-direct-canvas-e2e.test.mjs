import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn } from './fixtures/explorer-rows.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const PAGE = `<section data-section="antraege" data-name="Anträge"><h2>Anträge</h2>
<et-tab-group><et-tab label="Offen"><div class="karte">Drei offen</div></et-tab><et-tab label="Erledigt"><div class="karte">Neun erledigt</div></et-tab></et-tab-group>
<div etMenu><button et-button etMenuTrigger type="button">Aktionen</button><ng-template etMenuSurface><et-menu><button et-menu-item type="button">Archivieren</button></et-menu></ng-template></div>
<et-form-field><et-label>Status</et-label><et-select placeholder="Alle"><et-select-option value="neu">Neu</et-select-option><et-select-option value="alt">Alt</et-select-option></et-select></et-form-field>
<button et-button class="hilfe" type="button" etTooltip="Nur für dich sichtbar">Hilfe</button></section>`;
const CSS = 'section{padding:32px;display:grid;gap:24px}.karte{padding:40px;background:#dfe6ea;color:#123}';

const centerOf = async (locator) => {
  // A page that is drawn anew swaps its elements: the one just found has no box then.
  const box = await waitFor(() => locator.boundingBox(), `${locator} has a box`, 30_000);

  return [box.x + box.width / 2, box.y + box.height / 2];
};

test(
  'SDK components written directly work in use, and their overlays open inside their own frame',
  { timeout: 240_000 },
  async (t) => {
    const { page, canvas, shot } = await openProduct(t, { 'pages/start/page.html': PAGE, 'pages/start/page.css': CSS });
    let box = canvas().locator('[data-frame-box="page:desktop"]');
    const click = async (locator) => page.mouse.click(...(await centerOf(locator)));
    const boxHolding = (selector) =>
      waitFor(
        () =>
          canvas()
            .locator(selector)
            .first()
            .evaluate((element) => (element.closest('[data-screen]') ? 'the screen' : 'outside the screen'), null, {
              timeout: 1000,
            }),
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
    assert.equal(await canvas().locator('[data-screen]').count(), 0, 'a click does not start the use of the page');

    box = await openPrototype({ page, canvas: canvas() });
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
    assert.equal(await box.count(), 1, 'Esc closes the menu first');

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
    assert.deepEqual(places, { menu: 'the screen', select: 'the screen', tooltip: 'the screen' });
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

/** The trigger and the content of each overlay by their text: a pick drops the class names nothing reads. */
const OVERLAYS = {
  blatt: ['Filter', 'Filter wählen'],
  frage: ['Löschen', 'Wirklich löschen?'],
  hinweis: ['Hinweis', 'Gespeichert'],
};

/** Opens the sheet and the two dialogs of `OVERLAY_PAGE` with real clicks, in the prototype at the size of each device. */
const opensItsOverlays = async ({ page, canvas, shot }, prefix = 'overlay', left = null) => {
  const seen = {};
  for (const device of ['desktop', 'phone']) {
    const drawn = canvas().locator(`[data-frame-box="page:${device}"]`);
    await waitFor(
      async () => (await drawn.getByRole('button', { name: 'Hinweis' }).count()) === 1,
      `the ${device} page`,
      40_000,
    );
    await page.waitForTimeout(1500);
    const box = await openPrototype({ page, canvas: canvas() }, device);
    for (const [name, [trigger, text]] of Object.entries(OVERLAYS)) {
      const content = canvas().getByText(text, { exact: true });
      await page.mouse.click(...(await centerOf(box.getByRole('button', { name: trigger, exact: true }))));
      const isOpen = await waitFor(async () => (await content.count()) === 1, `${name} opens`, 6_000).catch(
        () => false,
      );
      await page.waitForTimeout(800);
      await shot(`${prefix}-${device}-${name}`);
      seen[`${device} ${name}`] = isOpen
        ? await content.evaluate((element) => {
            const frame = element.closest('[data-screen]');
            const [inner, outer] = [element, frame ?? document.body].map((node) => node.getBoundingClientRect());
            const isInside =
              inner.left >= outer.left - 1 &&
              inner.right <= outer.right + 1 &&
              inner.top >= outer.top - 1 &&
              inner.bottom <= outer.bottom + 1;
            const isScaled =
              Math.abs(inner.width / element.offsetWidth - outer.width / (frame ?? document.body).offsetWidth) < 0.02;

            return `${frame ? 'the screen' : 'outside the screen'}${isInside ? '' : ', cut'}${isScaled ? '' : ', unscaled'}`;
          })
        : 'closed';
      await page.keyboard.press('Escape');
      if (isOpen) await waitFor(async () => (await content.count()) === 0, `${name} closes`, 10_000);
      assert.equal(await box.count(), 1, `Escape closes ${name}, not the prototype`);
      await page.waitForTimeout(400);
    }
    if (left) assert.equal(await box.getByText(left).count(), 1, `${device}: what the overlays leave on the page`);
    await leavePrototype({ page, canvas: canvas() });
  }
  const placed = (device) => Object.keys(OVERLAYS).map((name) => [`${device} ${name}`, 'the screen']);
  assert.deepEqual(seen, Object.fromEntries([...placed('desktop'), ...placed('phone')]));
};

test(
  'a sheet and dialogs written directly open inside their own frame at its scale, and close',
  { timeout: 240_000 },
  async (t) => {
    const { page, canvas, shot } = await openProduct(t, {
      'pages/start/page.html': OVERLAY_PAGE,
      'pages/start/page.css': CSS,
      'pages/start/page.component.ts': OVERLAY_SOURCE,
    });
    await opensItsOverlays({ page, canvas, shot });
  },
);

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

/** Resolves once the names are written and both the canvas and Studio around it have the page with the new ids. */
const namesDrawn = async ({ page, canvas, product, output }) => {
  await waitFor(() => /names of produkt-a after \d+ ms: \w+/u.test(output()), 'the names are written');
  const ids = (await readdir(join(product, 'components')).catch(() => [])).sort();
  for (const device of ['desktop', 'phone']) {
    const frameId = `page:${device}`;
    const known = () =>
      page.evaluate((id) => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        const frame = view.held
          .layoutAt()(view.scale())
          .frames.find((one) => one.id === id);

        return (frame.page.components ?? []).map((component) => component.id).sort();
      }, frameId);
    await waitFor(async () => `${await known()}` === `${ids}`, `Studio has the names of ${frameId}`);
    for (const id of ids)
      await canvas().locator(`[data-frame-box="${frameId}"] [studio-component-${id}]`).first().waitFor();
  }
};

/** Picks the start page `{ html, css, source }` from a round with real clicks; `turns` is what the agent was sent. */
const pickedPage = async (t, { html, css, source }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-direct-pick-'));
  const { project, roundDir } = await canvasProductOf(dir);
  const product = join(project, '.ethlete/design/produkt-a');
  for (const old of [roundDir, join(product, 'elements'), join(product, 'components')])
    await rm(old, { recursive: true, force: true });
  await mkdir(roundDir, { recursive: true });
  const json = JSON.stringify({ name: 'Eins', why: 'Weil.', recommended: true });
  for (const [end, text] of Object.entries({ html, css, 'component.ts': source, json }))
    await writeFile(join(roundDir, `eins.${end}`), text);
  const [bin, gate, log] = ['bin', 'names', 'turns.log'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(gate, '');
  const previous = { ...process.env };
  t.after(() => (process.env = previous));
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: project,
    FAKE_AGENT_TURN_LOG: log,
    FAKE_AGENT_NAMES_GATE: gate,
    FAKE_AGENT_NAMES: JSON.stringify({ names: {}, same: [] }),
    STUDIO_V3_RECORD: '',
  });
  const { page, output } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  const option = page.locator('et-select-option').filter({ hasText: /Produkt A/u });
  await option.first().click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
  const painted = (id) =>
    waitFor(() => canvas()?.locator(`[data-frame-id="${id}"][data-ready]`).count(), `${id} paints`, 60_000);
  const fit = async () => {
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1200);
  };
  await painted('r1:eins:desktop');
  await fit();
  const box = await canvas().locator('[data-frame-box="r1:eins:desktop"]').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + Math.min(box.height / 2, 20));
  await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  for (const device of ['desktop', 'phone']) await painted(`page:${device}`);
  await namesDrawn({ page, canvas, product, output });
  await fit();
  const shotDir = process.env['STUDIO_SHOT_DIR'];
  const shot = async (name) => shotDir && page.screenshot({ path: join(shotDir, `${name}.png`) });

  return { page, canvas, product, shot, turns: () => readFile(log, 'utf8').catch(() => '') };
};

test(
  'a picked page with a dialog component above its class is split, keeps that code and opens its dialogs',
  { timeout: 300_000 },
  async (t) => {
    const source = OVERLAY_SOURCE.replace('@Component(', "const TON = 'ruhig';\n@Component(")
      .replace('class Hinweis {}', 'class Hinweis { protected ton = TON; }')
      .replace('this.hinweis.open();', 'this.hinweis.open(); this.zahl += 1;')
      .replace('export class Seite {', 'export class Seite {\n  protected zahl = 0;');
    const picked = await pickedPage(t, {
      html: `${OVERLAY_PAGE}<section data-section="stand" data-name="Stand"><p class="zahl">{{ zahl }} gesehen</p></section>`,
      css: CSS,
      source,
    });
    const { product } = picked;
    assert.deepEqual((await readdir(join(product, 'elements'))).sort(), ['antraege', 'stand']);
    const written = await readFile(join(product, 'pages/start/page.component.ts'), 'utf8');
    for (const kept of ["const TON = 'ruhig';", "selector: 'app-hinweis'", 'class Hinweis { protected ton = TON; }'])
      assert.ok(written.includes(kept), written);
    await opensItsOverlays(picked, 'pick', '1 gesehen');
  },
);

const CAROUSEL_PAGE = `<section data-section="regal" data-name="Regal"><h2>Neu im Laden</h2><et-carousel itemSize="full"><ng-template [etCarouselSlide]="ware" let-one><div class="karte"><h3>{{ one }}</h3><button et-button type="button" size="sm">Ansehen</button></div></ng-template></et-carousel></section>`;
const CAROUSEL_SOURCE = "export class Seite { protected readonly ware = ['Teekanne', 'Becher', 'Schale']; }";

test(
  'a comment on a card in a carousel written directly opens there, keeps its section and names its component',
  { timeout: 300_000 },
  async (t) => {
    const picked = await pickedPage(t, { html: CAROUSEL_PAGE, css: CSS, source: CAROUSEL_SOURCE });
    const { page, canvas, product, shot, turns } = picked;
    const text = 'Die Karte bitte ruhiger.';
    const card = canvas()
      .locator('[data-frame-box="page:desktop"]')
      .getByText('Teekanne', { exact: true })
      .filter({ visible: true })
      .first();
    const [x, y] = await centerOf(card);
    await page.getByRole('button', { name: 'Kommentar (C)' }).click();
    await page.mouse.click(x, y);
    const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
    await field.fill(text, { timeout: 10_000 });
    const place = 'Baustein';
    await page.getByText(`Desktop · ${place}`, { exact: true }).waitFor({ timeout: 10_000 });
    await componentRowsIn(page, place).waitFor({ timeout: 10_000 });
    const opened = await field.boundingBox();
    await shot('carousel-1-box');
    assert.ok(Math.abs(opened.x - x) < 400 && Math.abs(opened.y - y) < 250, JSON.stringify({ x, y, opened }));
    await field.press('Enter');
    const pin = page.locator(`[data-pin][title="${text}"]`);
    await pin.waitFor();
    const files = await readdir(join(product, 'comments'));
    assert.equal(files.length, 1, 'one comment is stored');
    const stored = JSON.parse(await readFile(join(product, 'comments', files[0]), 'utf8'));
    assert.deepEqual([stored.sectionId, stored.section], ['regal', place]);
    await page.getByRole('button', { name: '1 Kommentar senden' }).click();
    const line = `, Abschnitt regal, Breite 1280, Bereich ${place}, Punkt`;
    await waitFor(async () => (await turns()).includes(line), 'the agent is told the section and the component');
    await page.getByText(`Desktop · ${place}`).first().waitFor();
    assert.equal(await pin.count(), 1);
    await page.waitForTimeout(1500);
    await shot('carousel-2-sent');
  },
);
