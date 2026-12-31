import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canvasFitted, waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const BODY = (html, source = '') => ({
  'pages/start/page.html': `<section data-section="probe" data-name="Probe" style="padding: 24px">${html}</section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': `export class Seite { ${source} }`,
});
const selectOf = (label, options) =>
  `<et-form-field style="width: 180px"><et-select aria-label="${label}" placeholder="${label}">${options
    .map((one) => `<et-select-option value="${one}">${one}</et-select-option>`)
    .join('')}</et-select></et-form-field>`;
const menuOf = (label, entries) =>
  `<div etMenu style="width: max-content"><button et-button etMenuTrigger type="button">${label}</button><ng-template etMenuSurface><et-menu>${entries
    .map((one) => `<button et-menu-item type="button">${one}</button>`)
    .join('')}</et-menu></ng-template></div>`;
const WOODS = 'Eiche Buche Esche Ahorn Kiefer Fichte Lärche Tanne Birke Erle Linde Ulme Eibe Nuss'.split(' ');
const PRODUCTS = {
  tischlerei: {
    files: BODY(
      `<et-empty-state heading="Noch keine Anfrage" description="Hier stehen neue Anfragen." /><et-form-field etToggletip="In Zentimetern" [etToggletipOpen]="true" style="width: 260px"><et-input aria-label="Länge" /></et-form-field>${selectOf('Holz', WOODS)}`,
    ),
    heading: 'Noch keine Anfrage',
  },
  lagerleitstand: {
    files: BODY(
      `<div style="display: grid; grid-template-columns: 1fr 1fr"><et-empty-state heading="Tor 4 ist frei" [description]="hinweis" /></div><et-form-field etToggletip="Wie auf dem Schein" [etToggletipOpen]="true" style="width: 180px"><et-input aria-label="Kennzeichen" /></et-form-field>${selectOf('Zone', ['Nord', 'Ost', 'West', 'Süd', 'Rampe'])}`,
      "protected readonly hinweis = 'Kein Lkw wartet.';",
    ),
    heading: 'Tor 4 ist frei',
  },
};

const drawnIn = () =>
  [...document.querySelectorAll('[data-frame-box]')].map((frame) => {
    const drawing = frame.querySelector('[data-design-host] [data-drawing]');
    const boxOf = (element) => element.getBoundingClientRect().toJSON();
    const seenIn = (selector) =>
      [...(drawing?.querySelectorAll(selector) ?? [])].filter((one) => one.checkVisibility());

    return {
      frame: boxOf(frame),
      drawing: drawing && boxOf(drawing),
      scale: frame.getBoundingClientRect().width / frame.offsetWidth,
      uses: seenIn('[data-use]').map(boxOf),
      texts: drawing?.innerText ?? '',
      heights: seenIn('.et-form-field-shell').map((one) => one.offsetHeight),
      titles: seenIn('[data-use-title]').map(boxOf),
      fields: seenIn('.et-form-field-shell').map(boxOf),
      panes: [...frame.querySelectorAll('[data-design-host] .et-overlay-runtime-pane')].map(boxOf),
      error: frame.querySelector('[data-design-error]')?.textContent ?? null,
    };
  });

const touches = (one, other) =>
  one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom;

for (const [name, { files, heading }] of Object.entries(PRODUCTS))
  test(`${name}: an SDK component that lives from its place opens as its page uses it, and what it opens covers nothing`, async (t) => {
    const { page, canvas, pick, shot } = await openProduct(t, files);
    let drawn = [];
    const read = async (isReached, what) => {
      await waitFor(async () => {
        drawn = await canvas()
          .evaluate(drawnIn)
          .catch(() => []);

        return !!drawn.length && drawn.every(({ uses }) => uses.length) && isReached();
      }, what);
    };
    const widthOnPage = await waitFor(
      () =>
        canvas()
          .locator('[data-frame-box] .et-empty-state')
          .first()
          .evaluate((element) => element.offsetWidth),
      'the empty state on its page',
    );
    const list = canvas().locator('[data-frame-box]').first().locator('.et-select-overlay-pane');
    const field = canvas().locator('[data-frame-box] .et-form-field-shell:has([role="combobox"])').first();
    await canvas()
      .locator('[data-frame-box] [role="combobox"]')
      .first()
      .evaluate((trigger) => trigger.click());
    await waitFor(() => list.count(), 'the list on its page');
    await page.waitForTimeout(1500);
    const gapOnPage = await field.evaluate((shell) => {
      const frame = shell.closest('[data-frame-box]');
      const own = shell.getBoundingClientRect();
      const pane = frame.querySelector('.et-select-overlay-pane').getBoundingClientRect();

      return (
        Math.max(pane.top - own.bottom, own.top - pane.bottom) /
        (frame.getBoundingClientRect().width / frame.offsetWidth)
      );
    });
    await shot(`${name}-page`);
    const inputs = page.locator('[data-section-stack="eingaben"]');

    await pick('Empty state');
    await read(() => drawn[0].texts.includes(heading), 'the empty state of the page');
    assert.ok(
      drawn[0].uses.every(({ width }) => Math.abs(width / drawn[0].scale - widthOnPage) < 2),
      `as wide as on its page, ${widthOnPage}: ${JSON.stringify(drawn[0].uses)}`,
    );
    await waitFor(
      async () => (await inputs.locator('[data-input-field="heading"] input').inputValue()) === heading,
      'the heading of the use in its field',
    );

    await pick('Select');
    await read(
      () => drawn[0].panes.length && drawn[0].frame.width / drawn[0].scale < 600,
      'the opened list in a frame as wide as its content',
    );
    const checkOpened = async (zoom) => {
      await page.waitForTimeout(1500);
      drawn = await canvas().evaluate(drawnIn);
      await shot(`${name}-select-${zoom}`);
      const [{ panes, fields, uses, titles, frame, drawing, scale }] = drawn;
      const seen = JSON.stringify(drawn[0]);
      assert.ok(panes.length, 'a list is open');
      assert.deepEqual(
        panes.flatMap((pane) => [...uses, ...titles].filter((other) => touches(pane, other))),
        [],
        `the list covers no row at ${zoom}`,
      );
      for (const pane of panes)
        assert.ok(
          fields.some(
            (field) =>
              Math.abs((pane.top - field.bottom) / scale - gapOnPage) < 1.5 &&
              Math.abs(pane.left - field.left) / scale < 1.5,
          ),
          `the list stands below its field, ${gapOnPage} away, at ${zoom}: ${seen}`,
        );
      assert.ok(panes.every(({ bottom, right }) => bottom <= frame.bottom && right <= frame.right));
      assert.ok(Math.abs(frame.bottom - drawing.bottom) / scale < 3, `the frame ends with its content at ${zoom}`);

      return scale;
    };
    await canvasFitted(page);
    for (const zoom of [1, 0.3]) {
      await page.evaluate((next) => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        view.zoomBy(next / view.scale());
      }, zoom);
      const scale = await checkOpened(`${zoom * 100}`);
      assert.ok(Math.abs(scale - zoom) < 0.02, `${scale} at ${zoom}`);
    }

    await pick('Form field');
    await read(() => drawn[0].heights.length, 'the form field');
    await read(() => drawn[0].panes.length === drawn[0].uses.length, 'a hint at every use');
    await page.waitForTimeout(1500);
    drawn = await canvas().evaluate(drawnIn);
    await shot(`${name}-above`);
    const [{ panes, uses, titles, frame }] = drawn;
    assert.ok(titles.length > 1, 'rows with titles');
    assert.deepEqual(
      panes.flatMap((pane) => [...uses, ...titles].filter((other) => touches(pane, other))),
      [],
      'what opens above covers no title',
    );
    assert.ok(panes.every(({ bottom }) => uses.some(({ top }) => top >= bottom && top - bottom < 14)));
    assert.ok(panes.every(({ top, left, right }) => top >= frame.top && left >= frame.left && right <= frame.right));
    const before = drawn[0].heights;
    await inputs.locator('[data-input-field="size"] et-select').click();
    await page
      .locator('et-select-option')
      .filter({ visible: true, hasText: /^\s*Lg\s*$/u })
      .click();
    await read(
      () => drawn[0].heights.every((height, at) => height > before[at]),
      'the tried size in every row of the first drawing',
    );
    assert.deepEqual(
      drawn.flatMap(({ error }) => error ?? []),
      [],
    );
  });

const MENUS = {
  tischlerei: { label: 'Mehr', entries: ['Drucken', 'Teilen'] },
  lagerleitstand: { label: 'Tor 4', entries: ['Freigeben', 'Sperren', 'Lkw rufen'] },
};

for (const [name, { label, entries }] of Object.entries(MENUS))
  test(`${name}: a menu stands closed and open with its entries, covers nothing and takes no focus`, async (t) => {
    const { page, canvas, pick, shot } = await openProduct(t, BODY(menuOf(label, entries)));
    await pick('Menu');
    await waitFor(() => canvas().locator('[data-frame-box^="drawing-sdk-menu"] .et-menu').count(), 'the open menu');
    await canvasFitted(page);
    await page.waitForTimeout(1500);
    const drawn = await canvas().evaluate(drawnIn);
    await shot(`${name}-menu`);
    const [{ panes, titles, frame, error }] = drawn;
    assert.equal(error, null);
    assert.equal(drawn.length, 1);
    assert.deepEqual(await canvas().locator('.et-menu [et-menu-item]').allInnerTexts(), entries);
    assert.equal(titles.length, 2, 'closed and open');
    assert.equal(
      await canvas()
        .locator('[data-design-host]:not([inert]) .et-overlay-runtime-pane')
        .evaluateAll((all) => all.filter((one) => one.checkVisibility()).length),
      1,
      'nothing of a row that is not laid out is painted',
    );
    assert.deepEqual(
      titles.filter((title) => touches(panes[0], title)),
      [],
      'the menu covers no title',
    );
    assert.ok(panes[0].bottom <= frame.bottom && panes[0].right <= frame.right, 'the frame holds the whole menu');
    assert.equal(await canvas().locator('.et-menu :focus').count(), 0, 'no entry takes the focus');

    const boxOf = (locator) => locator.boundingBox();
    const inFrame = await boxOf(canvas().locator('[data-frame-box^="drawing-sdk-menu"]'));
    const title = await boxOf(canvas().locator('[data-use-title]').first());
    for (const [x, y] of [
      [inFrame.x + inFrame.width + 40, inFrame.y + inFrame.height / 2],
      [title.x + title.width / 2, title.y + title.height / 2],
    ]) {
      await page.mouse.click(x, y);
      await page.waitForTimeout(700);
      assert.equal(await canvas().locator('.et-menu').count(), 1, `the menu stays open after a click at ${x}, ${y}`);
    }
    await shot(`${name}-menu-clicked`);
  });

for (const [name, heading] of Object.entries({ tischlerei: 'Noch keine Anfrage', lagerleitstand: 'Tor 4 ist frei' }))
  test(`${name}: what is open at a row that is not laid out is not painted`, async (t) => {
    const { page, canvas, pick, shot } = await openProduct(
      t,
      BODY(
        `<et-empty-state heading="${heading}" etToggletip="Seit heute" [etToggletipOpen]="true" style="width: 260px" />`,
      ),
    );
    const read = () =>
      canvas()
        .evaluate(() => {
          const live = (query) => [...document.querySelectorAll(`[data-design-host]:not([inert]) ${query}`)];
          const seen = (query) => live(query).filter((one) => one.checkVisibility()).length;
          const uses = '[data-use-row]';

          return { rows: seen(uses), hidden: live(uses).length - seen(uses), panes: seen('.et-overlay-runtime-pane') };
        })
        .catch(() => ({ rows: 0 }));
    await pick('Empty state');
    await waitFor(async () => (await read()).rows, 'the drawing');
    await canvasFitted(page);
    await page.waitForTimeout(3000);
    await shot(`${name}-opened-hidden`);
    const { rows, hidden, panes } = await read();
    assert.ok(hidden, `${rows} rows, none hidden`);
    assert.equal(panes, rows);
  });

const OPENED = {
  tischlerei: { side: 'top', part: 'Avatar', html: (tip) => `<et-avatar name="Ada Berg" ${tip} />` },
  lagerleitstand: {
    side: 'top',
    part: 'Empty state',
    html: (tip) => `<et-empty-state heading="Tor 4 ist frei" ${tip} style="width: 260px" />`,
  },
  shop: {
    side: 'left',
    part: 'Empty state',
    html: (tip) => `<et-empty-state heading="Korb ist leer" ${tip} style="width: 260px" />`,
  },
  club: { side: 'bottom', part: 'Avatar', html: (tip) => `<et-avatar name="Mia Kurz" ${tip} />` },
};

for (const [name, { side, part, html }] of Object.entries(OPENED))
  test(`${name}: what is open on the ${side} of a use without a title stands whole in the frame`, async (t) => {
    const { page, canvas, pick, shot } = await openProduct(
      t,
      BODY(html(`etToggletip="Seit heute" [etToggletipOpen]="true" placement="${side}"`)),
    );
    const read = async () => {
      const [atRest] = await canvas()
        .evaluate(drawnIn)
        .catch(() => []);
      const panes = atRest?.panes.filter(({ width }) => width) ?? [];
      if (!panes.length) return null;
      const { frame, scale } = atRest;
      const roomOf = (edge) =>
        Math.round(((edge === 'top' || edge === 'left' ? 1 : -1) * (panes[0][edge] - frame[edge])) / scale);

      return {
        panes: panes.length,
        height: Math.round(frame.height / scale),
        side: roomOf(side),
        all: ['top', 'right', 'bottom', 'left'].map(roomOf),
      };
    };
    await pick(part);
    await waitFor(read, 'the open drawing');
    await canvasFitted(page);
    await page.waitForTimeout(2000);
    await shot(`${name}-open-${side}`);
    const drawn = await read();
    assert.equal(drawn.panes, 1);
    assert.ok(Math.abs(drawn.side - 25) <= 1 && Math.min(...drawn.all) >= 24, JSON.stringify(drawn));
    await page.waitForTimeout(1000);
    assert.deepEqual(await read(), drawn, 'the room stays as it is');
  });

const NAMED = {
  tischlerei: {
    part: 'Avatar',
    html: (tip) => `<et-avatar name="Ada Berg" ${tip} />`,
  },
  lagerleitstand: {
    part: 'Avatar',
    html: (tip) => `<et-avatar name="Tor Vier" ${tip.replace('Seit heute', 'Frei seit heute')} />`,
  },
};

const namesIn = () =>
  [...document.querySelectorAll('[data-frame-box] [data-design-host]:not([inert]) [data-use-title][data-use-also]')]
    .filter((title) => title.checkVisibility())
    .map((title) => {
      const frame = title.closest('[data-frame-box]');
      const [own, around] = [title, frame].map((one) => one.getBoundingClientRect());
      const left = ((own.left - around.left) * frame.offsetWidth) / around.width;

      return {
        left: Math.round(left),
        right: Math.round(frame.offsetWidth - left - parseFloat(getComputedStyle(title, '::after').width)),
        veil: title.style.getPropertyValue('--studio-name-veil'),
      };
    });

for (const [name, { part, html }] of Object.entries(NAMED))
  test(`${name}: the names of rows left out stand in the frame beside what opens wider than the use`, async (t) => {
    process.env['STUDIO_V3_SDK_ALIKE_LOG'] = '1';
    t.after(() => delete process.env['STUDIO_V3_SDK_ALIKE_LOG']);
    const { page, canvas, pick, shot, output } = await openProduct(t, {
      ...BODY(html('etToggletip="Seit heute" [etToggletipOpen]="true" placement="top"')),
    });
    const id = part.toLowerCase().replace(' ', '-');
    const isAnswered = () =>
      [...output().matchAll(/sdk-alike (\{.*\})/gu)].some(([, json]) => JSON.parse(json).part.endsWith(id));
    await waitFor(isAnswered, 'the answer', 90_000);
    await page.waitForTimeout(1000);
    await pick(part);
    const read = () =>
      canvas()
        .evaluate(namesIn)
        .catch(() => []);
    await waitFor(async () => (await read()).length, 'the names');
    await canvasFitted(page);
    await page.waitForTimeout(2000);
    await shot(`${name}-names-beside-opened`);
    for (const names of await read()) {
      assert.ok(names.left >= 24 && names.right >= 24, JSON.stringify(names));
      assert.equal(names.veil, '', 'the names need no ground of their own');
    }
  });
