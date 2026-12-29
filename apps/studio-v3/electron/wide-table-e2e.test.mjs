import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openProduct } from './fixtures/split-canvas.mjs';

const PRODUCTS = {
  tischlerei: {
    fields: {
      id: 'Kennung',
      name: 'Name',
      holz: 'Holzart',
      masse: 'Maße in Zentimetern (Länge, Breite, Höhe)',
      preis: 'Preis',
      dauer: 'Bauzeit',
      oberflaeche: 'Oberfläche',
      text: 'Beschreibung',
      bild: 'Bild',
      detail: 'Detailbild',
      lager: 'Vorrätig (ja oder nein)',
      seit: 'Gebaut seit',
      meister: 'Gebaut von',
    },
    rows: [
      ['eichenbank-mit-lehne', 'Eichenbank mit Lehne', 'Eiche', '180 × 45 × 90', '1.480 €', '6 Wochen', 'Geölt'],
      ['esstisch-fuer-acht', 'Esstisch für acht', 'Nussbaum', '240 × 100 × 75', '3.200 €', '9 Wochen', 'Gewachst'],
    ],
    rest: [
      'Aus einem Stamm, verleimt ohne Schrauben und zweimal geölt',
      'bild-werkbank',
      'bild-kante',
      'ja',
      '2019',
      'Ida Brandt',
    ],
  },
  lagerleitstand: {
    fields: {
      kennzeichen: 'Kennzeichen',
      tor: 'Tor',
      status: 'Status',
      ankunft: 'Ankunft',
      spediteur: 'Spediteur',
      paletten: 'Paletten',
      gewicht: 'Gewicht in Kilogramm',
      fahrer: 'Fahrer',
      hinweis: 'Hinweis',
      kuehlung: 'Kühlung (ja oder nein)',
      auftrag: 'Auftrag',
      abfahrt: 'Abfahrt',
      telefon: 'Telefon',
    },
    rows: [
      ['HH-NL 7104', '7', 'Entladung läuft', '06:40', 'Nordlicht Logistik', '33', '18400'],
      ['B-UT 220', '12', 'Wartet', '07:15', 'Ulmer Transporte', '8', '4100'],
    ],
    rest: [
      'M. Voss',
      'Erst nach Freigabe durch die Schichtleitung an das Tor',
      'nein',
      'A-2026-118',
      '08:30',
      '040 5550142',
    ],
  },
};
const FEW = 3;
const READABLE = 160;

const rowsOf = ({ fields, rows, rest }) =>
  rows.map((row) => Object.fromEntries(Object.keys(fields).map((key, index) => [key, [...row, ...rest][index]])));
const sectionOf = (set, field) =>
  `<section data-section="${set}" data-name="${set}">@for (one of ${set}(); track $index) {<p>{{ one.${field} }}</p>}</section>`;

const cellsOf = (page, set) =>
  page.locator(`[data-data-entry="${set}"] input`).evaluateAll((inputs) =>
    inputs.map((input) => ({
      label: input.ariaLabel,
      width: input.clientWidth,
      isWhole: input.scrollWidth <= input.clientWidth,
    })),
  );
const isInSight = (locator) =>
  locator.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();

    return [left + 2, right - 2].every((x) => element.contains(document.elementFromPoint(x, (top + bottom) / 2)));
  });

for (const [name, product] of Object.entries(PRODUCTS))
  test(`${name}: a list with many fields keeps every cell readable and scrolls in its own place`, async (t) => {
    const keys = Object.keys(product.fields);
    const rows = rowsOf(product);
    const few = Object.fromEntries(Object.entries(product.fields).slice(0, FEW));
    const { page, pick, shot, errors } = await openProduct(t, {
      'data/viele.json': JSON.stringify({ name: 'Viele Felder', fields: product.fields, rows }),
      'data/wenige.json': JSON.stringify({
        name: 'Wenige Felder',
        fields: few,
        rows: rows.map((row) => Object.fromEntries(Object.keys(few).map((key) => [key, row[key]]))),
      }),
      'pages/start/page.html': sectionOf('viele', keys[0]) + sectionOf('wenige', keys[0]),
      'pages/start/page.css': '',
    });
    await pick('Viele Felder');
    const wide = page.locator('[data-data-entry="viele"]');
    await wide.locator('input').first().waitFor();
    await shot(`${name}-start`);
    const cells = await cellsOf(page, 'viele');
    assert.equal(cells.length, keys.length * rows.length);
    assert.deepEqual(
      cells.filter(({ isWhole, width }) => !isWhole && width < READABLE),
      [],
      'a cell shows its whole value, a long one a readable part of it',
    );

    const board = page.locator('et-part-board');
    assert.equal(await board.evaluate((element) => element.scrollWidth - element.clientWidth), 0, 'the panel stays');
    const narrow = page.locator('[data-data-entry="wenige"] table');
    assert.equal(
      await narrow.evaluate((table) => Math.round(table.getBoundingClientRect().width)),
      await page.locator('[data-data-entry="wenige"]').evaluate((entry) => entry.clientWidth),
      'a list with few fields fills the panel',
    );
    const fewWidths = (await cellsOf(page, 'wenige')).map(({ width }) => width);
    assert.equal(new Set(fewWidths).size, 1, 'its fields share the panel evenly');

    const first = wide.locator('[data-data-row="0"]');
    await first.locator('input').first().focus();
    for (const key of keys) {
      const input = first.locator(`[data-data-cell="0:${key}"] input`);
      assert.equal(await input.evaluate((element) => element === document.activeElement), true, `Tab reaches ${key}`);
      assert.equal(await isInSight(input), true, `${key} is in sight`);
      await page.keyboard.press('Tab');
    }
    await shot(`${name}-ende`);
    assert.equal(await isInSight(first.locator('button')), true, 'the action of the row stays in sight');
    const named = keys.find((key) => key !== 'id');
    assert.equal(await isInSight(first.locator(`[data-data-cell="0:${named}"] input`)), true, 'the row keeps its name');
    for (const key of keys.toReversed()) {
      await page.keyboard.press('Shift+Tab');
      assert.equal(
        await isInSight(first.locator(`[data-data-cell="0:${key}"] input`)),
        true,
        `${key} is back in sight`,
      );
    }
    assert.equal(await isInSight(first.locator('button')), true, 'the action of the row stays in sight');
    assert.deepEqual(errors, []);
  });
