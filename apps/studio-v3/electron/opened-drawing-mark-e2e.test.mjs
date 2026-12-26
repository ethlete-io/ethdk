import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { element, openProduct, squeezed } from './fixtures/split-canvas.mjs';
import { toldAgent } from './fixtures/told-agent.mjs';

const PAGE = 'pages/start/page';
const WISH = 'Das hier ruhiger.';

const PRODUCTS = {
  tischlerei: {
    row: 'Stück',
    opened: 'Komponente „Stück“',
    target: 'Komponente stueck',
    first: ['h3', 'Esstisch'],
    second: ['em', 'Auf Anfrage'],
    files: {
      [`${PAGE}.html`]:
        '<section data-section="arbeiten" data-name="Arbeiten"><article studio-component-stueck></article></section>',
      [`${PAGE}.css`]: '',
      'components/stueck/stueck.json': JSON.stringify({ name: 'Stück', tag: 'article' }),
      'components/stueck/stueck.html':
        '@if (offen()) {<em>Auf Anfrage</em><p>Bitte anrufen</p>} @else {<h3>Esstisch</h3><p>Aus Eiche</p>}',
      'components/stueck/stueck.css': ':host { display: block; padding: 24px; font-size: 24px; }',
      'components/stueck/stueck.component.ts': 'export class Stueck { public offen = input(false); }',
      'components/stueck/stueck.drawings.html': `<article studio-component-stueck data-drawing="Mit Preis"></article>
<article studio-component-stueck data-drawing="Ohne Preis" [offen]="true"></article>`,
    },
  },
  lagerleitstand: {
    row: 'Tore',
    isSection: true,
    opened: 'Startseite › Tore',
    target: 'Abschnitt tore',
    first: ['h2', 'Halle Nord'],
    second: ['b', 'Tor 7 klemmt'],
    files: {
      [`${PAGE}.html`]: `<div style="display: grid; grid-template-columns: 1fr 1fr"><div studio-element-tore data-section="tore" data-name="Tore"></div><aside data-section="lkw" data-name="Lkw">Drei warten</aside></div>`,
      [`${PAGE}.css`]: '',
      ...element('tore', {
        name: 'Tore',
        tag: 'div',
        html: '<h2>Halle Nord</h2>@if (stoerung()) {<div><i>Seit 6 Uhr</i><b>Tor 7 klemmt</b></div>}<button et-button type="button">Freigeben</button>',
        css: ':host { display: block; padding: 16px; } b { display: block; padding: 12px; }',
        source: 'export class Tore { public stoerung = input(false); }',
      }),
      'elements/tore/tore.drawings.html': `<div studio-element-tore data-drawing="Ruhig"></div>
<div studio-element-tore data-drawing="Gestört" [stoerung]="true"></div>`,
    },
  },
};

/** The product of `name`, opened at its drawn component; `files` go over those of the product. */
const openDrawings = async (t, name, { files, shown }) => {
  const { row, isSection, opened } = PRODUCTS[name];
  const { page, canvas, pick, shot } = await openProduct(t, { ...PRODUCTS[name].files, ...files });
  const outline = page.locator('et-tree[aria-label="Aufbau"]');
  const rows = async () => (await outline.locator('.et-tree-node-label').allInnerTexts()).map(squeezed);
  const markedRows = async () =>
    (await outline.locator('[aria-selected="true"] .et-tree-node-label').allInnerTexts()).map(squeezed);
  const is = async (read, wanted, what) => {
    let last;
    await waitFor(async () => (last = JSON.stringify(await read())) === JSON.stringify(wanted), what, 20_000).catch(
      async () => {
        await shot(`${name}-drawing-error`);
        assert.deepEqual(JSON.parse(last), wanted, what);
      },
    );
  };
  const context = async () => (await page.getByText(/^Im Kontext:/u).allInnerTexts()).map(squeezed).join();
  const drawings = canvas().locator('et-design-component-site[data-frame-id^="drawing-"]');
  const click = async (place) => {
    let box = null;
    await waitFor(async () => {
      const last = JSON.stringify(box);
      box = await place.boundingBox();
      await page.waitForTimeout(500);

      return box && JSON.stringify(box) === last;
    }, 'the drawing stands still');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  const marks = () =>
    drawings.evaluateAll((all) =>
      all.map((site) =>
        [...site.querySelectorAll('.outline-et-tone-brand-fill')].map((mark) => {
          const at = mark.getBoundingClientRect();
          const isAt = (one) => {
            const box = one.getBoundingClientRect();

            return ['x', 'y', 'width', 'height'].every((side) => Math.abs(box[side] - at[side]) < 2);
          };

          return [...site.querySelectorAll('[data-studio-alone] *')].find(isAt)?.localName ?? null;
        }),
      ),
    );
  await pick(row);
  if (isSection) {
    await page.waitForTimeout(500);
    await pick(row);
  }
  await waitFor(async () => (await drawings.nth(1).locator(shown).count()) === 1, 'both drawings', 60_000);
  await is(context, `Im Kontext: ${opened}`, 'it stands open');

  return { page, drawings, rows, markedRows, is, context, click, marks, shot };
};

for (const [name, { opened, target, first, second }] of Object.entries(PRODUCTS))
  test(`${name}: a click names what was clicked in the drawing that was clicked`, { timeout: 300_000 }, async (t) => {
    const agent = await toldAgent([{ when: WISH, say: 'Gut.', files: {} }]);
    const { page, drawings, rows, markedRows, is, context, click, marks, shot } = await openDrawings(t, name, {
      shown: second[0],
    }).finally(() => t.after(agent.clear));

    await click(drawings.nth(0).locator(first[0]));
    await is(context, `Im Kontext: ${opened} › ${first[1]}`, 'a click in the first drawing');
    await is(markedRows, [first[1]], 'its row is marked');
    const listed = await rows();

    await click(drawings.nth(1).locator(second[0]));
    await is(context, `Im Kontext: ${opened} › ${second[1]}`, 'a click in the second drawing');
    await is(marks, [[], [second[0]]], 'only the second drawing carries the mark');
    await is(rows, listed, '"Aufbau" lists the same rows');
    await shot(`${name}-second-drawing`);
    const field = page.getByLabel('Nachricht an den Agent');
    await field.fill(WISH);
    await field.press('Enter');
    await waitFor(async () => (await agent.turns()).includes(WISH), 'the agent is told the wish');
    const told = `Gezeigt in Studio: ${opened} › ${second[1]} (${target}).`;
    assert.ok((await agent.turns()).includes(told), `${told} is missing in: ${await agent.turns()}`);
    await page.getByRole('button', { name: 'Senden', exact: true }).waitFor({ timeout: 30_000 });
    await page.evaluate(() => document.activeElement?.blur());

    await page.keyboard.press('Escape');
    await is(context, `Im Kontext: ${opened}`, 'Escape takes only the mark');
    await is(marks, [[], []], 'no drawing carries a mark');
  });

const ALIKE = {
  tischlerei: {
    path: 'components/stueck/stueck.html',
    html: '@if (!offen()) {<p>Geölt</p>}<h3>Esstisch</h3><p class="zweit">Geölt</p>',
    alike: ['p', 'Geölt'],
    clear: ['h3', 'Esstisch'],
  },
  lagerleitstand: {
    path: 'elements/tore/tore.html',
    html: '<h2>Halle Nord</h2>@if (!stoerung()) {<b>Tor frei</b>}<b class="zweit">Tor frei</b>',
    alike: ['b', 'Tor frei'],
    clear: ['h2', 'Halle Nord'],
  },
};

for (const [name, { path, html, alike, clear }] of Object.entries(ALIKE))
  test(
    `${name}: a click in a further drawing marks no row that may stand for another element`,
    { timeout: 300_000 },
    async (t) => {
      const { opened } = PRODUCTS[name];
      const { drawings, markedRows, is, context, click, marks, shot } = await openDrawings(t, name, {
        files: { [path]: html },
        shown: '.zweit',
      });

      await click(drawings.nth(0).locator('.zweit'));
      await is(context, `Im Kontext: ${opened} › ${alike[1]}`, 'a click in the first drawing');
      await is(markedRows, [alike[1]], 'its row is marked');

      await click(drawings.nth(1).locator(clear[0]));
      await is(context, `Im Kontext: ${opened} › ${clear[1]}`, 'a clear click in the second drawing');
      await is(markedRows, [clear[1]], 'the row of the same element is marked');

      await click(drawings.nth(1).locator('.zweit'));
      await is(context, `Im Kontext: ${opened} › ${alike[1]}`, 'a click that fits two rows');
      await is(marks, [[], [alike[0]]], 'the clicked element carries the mark');
      await shot(`${name}-alike`);
      await is(markedRows, [], 'no row is marked');
    },
  );
