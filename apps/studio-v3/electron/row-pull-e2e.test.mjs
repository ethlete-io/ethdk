import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const SHOTS = process.env.PIECE_PULL_SHOTS;
const SOURCE = `export class Zeiten {
  protected readonly zeiten = [{ tag: 'Montag' }, { tag: 'Mittwoch' }, { tag: 'Freitag' }];
}
`;
const FILES = {
  'pages/start/page.html': `<header data-section="zeiten" data-shared data-name="Zeiten"><div>@for (one of zeiten; track one.tag) {<p>{{ one.tag }}</p>}</div></header>
<section data-section="waren" data-name="Waren"><div>@for (one of waren(); track one.name) {<b>{{ one.name }}</b>}</div></section>`,
  'pages/start/page.css': 'b, p { display: block; margin: 0; padding: 20px; font-size: 32px; }',
  'pages/kontakt/page.json': '{ "free": true, "split": true, "name": "Kontakt" }',
  'pages/kontakt/content.html': '<section data-section="weg" data-name="Weg"><h1>Weg</h1></section>',
  'pages/start/page.component.ts': SOURCE,
  'data/waren.json': JSON.stringify({
    name: 'Waren',
    fields: { name: 'Name' },
    rows: [{ name: 'Tee' }, { name: 'Brot' }, { name: 'Salz' }],
  }),
};

const openLists = async (t, files) => {
  let product = '';
  const { page, canvas } = await openProduct(t, files, {
    prepare: (design) => {
      product = join(design, 'produkt-a');
    },
  });
  await page.setViewportSize({ width: 1500, height: 950 });
  const rowsOf = (tag) => canvas().locator(`[data-frame-box="page:desktop"] ${tag}[data-outline-loop]`);
  const orderOf = async (tag) => (await rowsOf(tag).allInnerTexts()).join();
  const sourceOf = (file) => readFile(join(product, file), 'utf8');
  const shot = async (what) => {
    if (!SHOTS) return;
    await mkdir(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `${what}.png`) });
  };
  const pull = async (tag, { from = 0, to = 2, during } = {}) => {
    const start = await rowsOf(tag).nth(from).boundingBox();
    const end = await rowsOf(tag).nth(to).boundingBox();
    const beyond = to > from ? 4 : -4;
    const at = { x: start.x + start.width / 2, y: start.y + start.height / 2 };
    await page.keyboard.down('Control');
    await page.mouse.click(at.x, at.y);
    await page.keyboard.up('Control');
    await page.waitForTimeout(1000);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(end.x + end.width / 2 + beyond, end.y + end.height / 2 + beyond, { steps: 12 });
    await page.waitForTimeout(500);
    const seen = await during?.();
    await shot(`${tag}-during`);
    await page.mouse.up();

    return seen;
  };
  const markedRows = async (tag) => {
    const read = () =>
      rowsOf(tag).evaluateAll((rows) => {
        const marks = [...document.querySelectorAll('[data-frame-box] .outline-et-tone-brand-fill')];
        const sidesOf = (one) => {
          const { left, top, right, bottom } = one.getBoundingClientRect();

          return [left, top, right, bottom];
        };
        const isOn = (mark, row) => sidesOf(mark).every((side, at) => Math.abs(side - sidesOf(row)[at]) < 2);

        return rows.flatMap((row, at) => (marks.some((mark) => isOn(mark, row)) ? [at] : []));
      });
    await waitFor(async () => (await read()).length > 0, 5000).catch(() => null);

    return read();
  };
  await rowsOf('b').first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(2000);

  return { page, canvas, rowsOf, orderOf, sourceOf, shot, pull, markedRows };
};

test('a row of static data is pulled and keeps its mark', { timeout: 300_000 }, async (t) => {
  const { page, canvas, orderOf, sourceOf, shot, pull, markedRows } = await openLists(t, FILES);
  const daysIn = async () =>
    [...(await sourceOf('pages/start/page.component.ts')).matchAll(/tag: '(\w+)'/gu)].map(([, day]) => day).join();
  const stands = async (order) => {
    await waitFor(async () => (await daysIn()) === order, 20_000);
    await waitFor(async () => (await orderOf('p')) === order, 30_000);
    await page.waitForTimeout(1500);
  };
  const [before, after] = ['Montag,Mittwoch,Freitag', 'Mittwoch,Freitag,Montag'];
  await pull('p');
  await stands(after);
  assert.deepEqual(await markedRows('p'), [2], 'the mark stands on the dragged row');
  await shot('p-after');
  await page.keyboard.press('Control+z');
  await stands(before);
  await page.keyboard.press('Control+Shift+z');
  await stands(after);

  await page.getByText('Kontakt', { exact: true }).first().click();
  // A page is drawn unseen before it takes the place of the one before: only its frame box says that it stands.
  await canvas().locator('[data-frame-box="page:desktop"]').getByText('Weg').first().waitFor({ timeout: 30_000 });
  assert.equal(await orderOf('p'), after, 'the second page has the new order');
  await shot('second-page');
});

test('a pulled row keeps its mark among rows with the same text', { timeout: 300_000 }, async (t) => {
  const { page, orderOf, pull, markedRows } = await openLists(t, {
    'pages/start/page.html':
      '<section data-section="s" data-name="Teil"><div>@for (one of fest; track $index) {<b>{{ one }}</b>}</div></section>',
    'pages/start/page.css': 'b { display: block; padding: 20px; font-size: 32px; }',
    'pages/start/page.component.ts': "export class Seite { protected readonly fest = ['Eins', 'Eins', 'Zwei']; }",
  });
  await pull('b');
  await waitFor(async () => (await orderOf('b')) === 'Eins,Zwei,Eins', 30_000);
  await page.waitForTimeout(1500);
  assert.deepEqual(await markedRows('b'), [2]);
});

test('a row of a data set is not lifted and says why', { timeout: 300_000 }, async (t) => {
  const { page, orderOf, sourceOf, pull } = await openLists(t, FILES);
  const before = await sourceOf('data/waren.json');
  const during = await pull('b', { during: () => orderOf('b') });
  assert.equal(during, 'Tee,Brot,Salz', 'the row stays while the pointer moves');
  await page.getByText('Diese Einträge sind Beispieldaten').waitFor({ timeout: 3000 });
  assert.equal(await orderOf('b'), 'Tee,Brot,Salz');
  assert.equal(await sourceOf('data/waren.json'), before);
  assert.equal(await page.getByText(/^Setze „/u).count(), 0, 'the agent is not asked');
});

const SPACES = [
  {
    name: 'beside the rows, or bound to the data of one',
    written: '@for (one of fest; track one) {<b class="p-4">{{ one }}</b>}<s class="ml-auto p-4">Alle</s>',
    asked: '@for (one of lose; track one.n) {<i class="p-4" [class.mr-auto]="one.vorn">{{ one.n }}</i>}',
    to: 1,
  },
  {
    name: 'around every row, or bound to the first place',
    written: '@for (one of fest; track one) {<b class="mx-auto p-4">{{ one }}</b>}',
    asked: '@for (one of lose; track one.n) {<i class="p-4" [class.mr-auto]="$first">{{ one.n }}</i>}',
    from: 2,
    to: 0,
  },
];
for (const { name, written, asked, from = 0, to } of SPACES)
  test(
    `free space ${name}: the released rows are the ones shown, or the agent is asked`,
    { timeout: 300_000 },
    async (t) => {
      const { page, rowsOf, orderOf, sourceOf, pull } = await openLists(t, {
        'pages/start/page.html': [written, asked]
          .map(
            (rows, at) =>
              `<section data-section="s${at}" data-name="Teil ${at}"><div class="flex">${rows}</div></section>`,
          )
          .join('\n'),
        'pages/start/page.css': 'b, i, s { font-size: 32px; }',
        'pages/start/page.component.ts': `export class Seite {
  protected readonly fest = ['Eins', 'Zwei', 'Drei'];
  protected readonly lose = [{ n: 'Rot', vorn: true }, { n: 'Blau', vorn: false }, { n: 'Grau', vorn: false }];
}
`,
      });
      const picture = (tag) =>
        rowsOf(tag)
          .first()
          .evaluate(({ parentElement: row }) => {
            const { left: start, width } = row.getBoundingClientRect();

            return [...row.children].map((one) => {
              const { left, right } = one.getBoundingClientRect();

              return [one.innerText, ...[left, right].map((side) => Math.round(((side - start) / width) * 500) / 500)];
            });
          });
      const file = 'pages/start/page.component.ts';
      const isDrawnAs = async (tag, wanted, why) => {
        await waitFor(async () => JSON.stringify(await picture(tag)) === JSON.stringify(wanted), 20_000).catch(
          () => null,
        );
        await page.waitForTimeout(1500);
        assert.deepEqual(await picture(tag), wanted, why);
      };

      const [first, source] = [await picture('b'), await sourceOf(file)];
      await rowsOf('b').evaluateAll((rows) => rows.forEach((row) => row.setAttribute('data-old', '')));
      const during = await pull('b', { from, to, during: () => picture('b') });
      assert.notDeepEqual(during, first);
      await waitFor(async () => (await sourceOf(file)) !== source, 20_000);
      await waitFor(async () => !(await rowsOf('b[data-old]').count()), 30_000);
      await isDrawnAs('b', during, 'the released page is the one shown while dragging');

      const [untouched, sourceNow] = [await picture('i'), await sourceOf(file)];
      const moved = (await orderOf('i')).split(',')[from];
      await pull('i', { from, to });
      await page
        .getByText(`Setze „${moved}“ an Platz ${to + 1} von 3.`, { exact: true })
        .first()
        .waitFor({ timeout: 10_000 });
      await isDrawnAs('i', untouched, 'the row is back until the agent moved it');
      assert.equal(await sourceOf(file), sourceNow);
    },
  );

test('no outline and no name of the data shows while a section is pulled', { timeout: 300_000 }, async (t) => {
  const { page, canvas, shot } = await openLists(t, FILES);
  const names = canvas().locator('[data-set-badge], [data-set-outline]');
  const box = await canvas().locator('[data-frame-box="page:desktop"] [data-section="waren"]').boundingBox();
  const at = { x: box.x + box.width - 40, y: box.y + box.height / 2 };
  await page.mouse.click(at.x, at.y);
  await waitFor(async () => (await names.count()) > 0, 10_000);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x, at.y - box.height, { steps: 12 });
  await page.waitForTimeout(500);
  await shot('section-during');
  assert.equal(await names.count(), 0);
  await page.mouse.up();
  await waitFor(async () => (await names.count()) > 0, 30_000);
  assert.equal(await page.getByText('Reihenfolge geändert').count(), 0, 'the chat has no line of it');
});
