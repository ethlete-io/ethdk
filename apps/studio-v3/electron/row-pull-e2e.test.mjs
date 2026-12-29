import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { chooseProduct, element, openProduct, SHOP } from './fixtures/split-canvas.mjs';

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

const openLists = async (t, files, tag = 'b') => {
  let product = '';
  const { page, canvas, pick } = await openProduct(t, files, {
    prepare: (design) => {
      product = join(design, 'produkt-a');
    },
  });
  await page.setViewportSize({ width: 1500, height: 950 });
  const piecesOf = (selector, device = 'desktop') => canvas().locator(`[data-frame-box="page:${device}"] ${selector}`);
  const rowsOf = (tag, device) => piecesOf(`${tag}[data-outline-loop]`, device);
  const orderOf = async (tag) => (await rowsOf(tag).allInnerTexts()).join();
  const sourceOf = (file) => readFile(join(product, file), 'utf8');
  const shot = async (what) => {
    if (!SHOTS) return;
    await mkdir(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `${what}.png`) });
  };
  const pull = async (tag, { from = 0, to = 2, during, pieces = rowsOf(tag) } = {}) => {
    const start = await pieces.nth(from).boundingBox();
    const end = await pieces.nth(to).boundingBox();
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
  await rowsOf(tag).first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(2000);

  return { page, canvas, pick, piecesOf, rowsOf, orderOf, sourceOf, shot, pull, markedRows };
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
  const said = page.locator('[data-order-places]');
  assert.equal(
    await pull('p', { during: async () => (await said.innerText({ timeout: 5000 })).trim() }),
    'Die neue Reihenfolge gilt auch auf „Kontakt“.',
  );
  assert.equal(await said.count(), 0, 'the sentence left with the release');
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

test(
  'the pieces of a section are pulled on the page, those of a component are not',
  { timeout: 300_000 },
  async (t) => {
    const { page, piecesOf, sourceOf, shot, pull } = await openLists(t, SHOP, 'p');
    const rows = piecesOf('[studio-element-filter] p');
    const written = async () =>
      [...(await sourceOf('pages/start/page.component.ts')).matchAll(/name: '(\w+)'/gu)].map(([, name]) => name).join();
    const stands = async (order) => {
      await waitFor(async () => (await written()) === order, 20_000);
      await waitFor(async () => (await rows.allInnerTexts()).join() === order, 30_000);
      await page.waitForTimeout(1500);
    };
    const said = () => page.locator('[data-order-places]').innerText({ timeout: 5000 });
    assert.match(await pull('p', { to: 1, pieces: rows, during: said }), /gilt auch in „Regal“\.$/u);
    await stands('Nyeri,Huila');
    await shot('section-row-after');
    await page.keyboard.press('Control+z');
    await stands('Huila,Nyeri');

    const inside = piecesOf('[studio-component-sorte]').first().locator('> *');
    const before = await sourceOf('components/sorte/sorte.html');
    const seen = await pull('b', { to: 1, pieces: inside, during: () => inside.allInnerTexts() });
    assert.deepEqual(seen, ['Huila', '14 Euro']);
    await page.waitForTimeout(1500);
    assert.equal(await sourceOf('components/sorte/sorte.html'), before);
    assert.equal(await page.getByText(/^Setze „/u).count(), 0, 'the agent is not asked');
  },
);

const OWN_VIEWS = {
  shop: {
    files: {
      ...SHOP,
      'elements/filter/filter.drawings.html': `<aside data-drawing="Gefüllt" studio-element-filter [sorten]="$any([{ name: 'Nyeri' }, { name: 'Huila' }])"></aside>
<aside data-drawing="Zu Hause" studio-element-filter [sorten]="[{ name: 'Huila', preis: 1 }, { name: 'Nyeri', preis: 2 }]"></aside>`,
    },
    row: 'Filter',
    tag: 'p',
    attribute: 'studio-element-filter',
    own: 'elements/filter/filter.drawings.html',
    entries: /name: '(\w+)'/gu,
    before: { page: 'Huila,Nyeri', drawings: ['Nyeri,Huila', 'Huila,Nyeri'] },
    after: { page: 'Huila,Nyeri', drawings: ['Huila,Nyeri', 'Huila,Nyeri'] },
  },
  workshop: {
    files: {
      'pages/start/page.html':
        '<section studio-element-ablauf data-section="ablauf" data-name="Ablauf" [schritte]="schritte"></section>',
      'pages/start/page.css': 'body { font-family: Arial, sans-serif; }',
      'pages/start/page.component.ts':
        "export class Seite { protected readonly schritte = [{ tun: 'Messen' }, { tun: 'Sägen' }, { tun: 'Ölen' }]; }",
      ...element('ablauf', {
        name: 'Ablauf',
        tag: 'section',
        html: '@for (one of schritte(); track one.tun) {<h3>{{ one.tun }}</h3>}',
        css: ':host { display: flex; } h3 { margin: 0; padding: 24px; font-size: 28px; }',
        source: 'export class Ablauf { public schritte = input.required<{ tun: string }[]>(); }',
      }),
      'elements/ablauf/ablauf.drawings.html': `<section data-drawing="Ganz" studio-element-ablauf [schritte]="[{ tun: 'Messen' }, { tun: 'Sägen' }, { tun: 'Ölen' }]"></section>
<section data-drawing="Kurz" studio-element-ablauf [schritte]="[{ tun: 'Messen' }, { tun: 'Ölen' }]"></section>`,
    },
    row: 'Ablauf',
    tag: 'h3',
    attribute: 'studio-element-ablauf',
    own: 'elements/ablauf/ablauf.drawings.html',
    entries: /tun: '([^']+)'/gu,
    to: 2,
    before: { page: 'Messen,Sägen,Ölen', drawings: ['Messen,Sägen,Ölen', 'Messen,Ölen'] },
    after: { page: 'Sägen,Ölen,Messen', drawings: ['Sägen,Ölen,Messen', 'Messen,Ölen'] },
  },
};
for (const [name, { files, row, tag, attribute, own, entries, to = 1, before, after }] of Object.entries(OWN_VIEWS))
  test(`${name}: a pull in the own view of a section shows what the files say`, { timeout: 300_000 }, async (t) => {
    const { page, canvas, pick, sourceOf, shot, pull } = await openLists(t, files, tag);
    const views = () => canvas().locator('et-design-component-site[data-frame-id^="drawing-"]');
    const wordsIn = (text) => [...text.matchAll(entries)].map(([, word]) => word).join();
    const written = async () => ({
      page: wordsIn(await sourceOf('pages/start/page.component.ts')),
      drawings: (await sourceOf(own)).split('\n').map(wordsIn),
    });
    const drawn = () =>
      views().evaluateAll(
        (all, tag) => all.map((one) => [...one.querySelectorAll(tag)].map((piece) => piece.innerText.trim()).join()),
        tag,
      );
    const seen = async (read, wanted, why) => {
      await waitFor(async () => JSON.stringify(await read()) === JSON.stringify(wanted), why, 30_000).catch(() => null);
      assert.deepEqual(await read(), wanted, why);
    };
    const stands = async (wanted, why) => {
      await seen(written, wanted, `${why}: the files`);
      await seen(drawn, wanted.drawings, `${why}: the view`);
      await page.waitForTimeout(1500);
      assert.deepEqual(await drawn(), wanted.drawings, `${why}: the view stays`);
    };
    const open = async () => {
      await pick(row);
      await page.waitForTimeout(500);
      await pick(row);
      await waitFor(async () => (await views().count()) === before.drawings.length, 'the own view', 30_000);
    };
    await open();
    await stands(before, 'opened');
    await pull(tag, { to, pieces: views().first().locator(tag) });
    await stands(after, 'pulled');
    await shot(`${name}-own-after`);
    await page.keyboard.press('Control+z');
    await stands(before, 'undone');
    await shot(`${name}-own-undo`);
    await page.keyboard.press('Control+Shift+z');
    await stands(after, 'redone');

    await page.reload();
    await chooseProduct(page, /Produkt A/u);
    await waitFor(async () => Boolean(canvas()), 'the canvas', 60_000);
    await canvas()
      .locator(`[data-frame-box="page:desktop"] [${attribute}] ${tag}`)
      .first()
      .waitFor({ timeout: 60_000 });
    await open();
    await stands(after, 'reloaded');
  });

const LATER = 'Diese Reihenfolge kommt später vom Server.';
const SORTED = 'Diese Reihenfolge entsteht durch eine Sortierung.';

/** The sentence and the values of the piece stand whole in the canvas window, apart from each other and from the piece. */
const saysAt = async (canvas, piece, sentence) => {
  const note = canvas().locator('[data-piece-fixed]');
  await note.waitFor({ timeout: 5000 });
  assert.equal((await note.innerText()).trim(), sentence);
  const values = canvas().locator('[data-element-values]');
  assert.match(await values.innerText(), /Schrift/u);
  const [said, shown, pulled] = await Promise.all([note, values, piece].map((one) => one.boundingBox()));
  const window = await (await canvas().frameElement()).boundingBox();
  const isApart = (one, other) =>
    one.x + one.width <= other.x ||
    other.x + other.width <= one.x ||
    one.y + one.height <= other.y ||
    other.y + other.height <= one.y;
  const boxes = JSON.stringify({ said, shown, pulled, window });
  assert.ok(isApart(said, shown) && isApart(said, pulled) && isApart(shown, pulled), boxes);
  for (const { x, y, width, height } of [said, shown]) {
    assert.ok(x >= window.x && x + width <= window.x + window.width, boxes);
    assert.ok(y >= window.y && y + height <= window.y + window.height, boxes);
  }
  const gapOf = ({ y, height }) => Math.max(y - pulled.y - pulled.height, pulled.y - y - height);
  assert.ok(
    Math.min(gapOf(said), gapOf(shown)) < 40 && Math.abs(gapOf(said) - gapOf(shown)) < 100,
    `the sentence stands at the piece: ${boxes}`,
  );
};

test('a sorted row says why it stays, an SDK part outside a loop is pulled', { timeout: 300_000 }, async (t) => {
  const { page, canvas, piecesOf, rowsOf, orderOf, sourceOf, shot, pull } = await openLists(t, {
    'pages/start/page.html': `<section data-section="s" data-name="Teil"><div>@for (one of namen(); track one) {<b>{{ one }}</b>}</div>
<div class="flex gap-4"><button et-button type="button">Eins</button><button et-button type="button">Zwei</button><button et-button type="button">Drei</button></div></section>`,
    'pages/start/page.css': 'b { display: block; padding: 20px; font-size: 32px; }',
    'pages/start/page.component.ts':
      "import { computed } from '@angular/core';\nexport class Seite { protected readonly namen = computed(() => ['Bass', 'Alt', 'Tenor'].toSorted()); }",
  });
  const buttons = piecesOf('[et-button]');
  const placesOf = async (pieces) => Promise.all((await pieces.all()).map((one) => one.boundingBox()));
  const stood = [await placesOf(rowsOf('b')), await placesOf(buttons)];
  await pull('b');
  await saysAt(canvas, rowsOf('b').first(), SORTED);
  await shot('sorted-said');
  assert.equal(await orderOf('b'), 'Alt,Bass,Tenor');
  assert.deepEqual([await placesOf(rowsOf('b')), await placesOf(buttons)], stood, 'every piece stands where it stood');
  assert.equal(await page.getByText(/^Setze „/u).count(), 0, 'the agent is not asked');

  const written = async () =>
    [...(await sourceOf('pages/start/page.html')).matchAll(/>(Eins|Zwei|Drei)</gu)].map(([, name]) => name).join();
  const drawn = async () => (await buttons.allInnerTexts()).map((text) => text.trim()).join();
  await pull('button', { pieces: buttons });
  await waitFor(async () => (await written()) === 'Zwei,Drei,Eins', 20_000);
  await waitFor(async () => (await drawn()) === 'Zwei,Drei,Eins', 30_000);
  assert.equal(await canvas().locator('[data-piece-fixed]').count(), 0, 'the sentence left with its piece');
  await page.waitForTimeout(1500);
  await shot('button-after');
  await page.keyboard.press('Control+z');
  await waitFor(async () => (await written()) === 'Eins,Zwei,Drei', 20_000);
  await waitFor(async () => (await drawn()) === 'Eins,Zwei,Drei', 30_000);
});

test('at the edge of the window the sentence and the values stay whole', { timeout: 300_000 }, async (t) => {
  const { page, canvas, rowsOf, shot, pull } = await openLists(
    t,
    {
      'pages/start/page.html':
        '<section data-section="termine" data-name="Termine"><h2>Werkstatt</h2><ol>@for (one of termine(); track one.tag) {<li>{{ one.tag }}</li>}</ol></section>',
      'pages/start/page.css':
        'section { min-height: 780px; display: flex; flex-direction: column; justify-content: space-between; } ol { display: flex; justify-content: flex-end; gap: 8px; margin: 0; padding: 0; list-style: none; } li { padding: 16px; font-size: 28px; }',
      'pages/start/page.component.ts':
        "import { computed } from '@angular/core';\nexport class Seite { protected readonly termine = computed(() => [{ tag: 'Mi' }, { tag: 'Di' }, { tag: 'Fr' }].sort((a, b) => a.tag.localeCompare(b.tag))); }",
    },
    'li',
  );
  const pieces = rowsOf('li', 'phone');
  const boxOf = () => pieces.last().boundingBox();
  const seen = await boxOf();
  await page.mouse.move(seen.x + seen.width / 2, seen.y + seen.height / 2 - 200);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('Control');
  await page.waitForTimeout(1000);
  const [near, window] = [await boxOf(), await (await canvas().frameElement()).boundingBox()];
  const rest = [window.x + window.width - near.x - near.width, window.y + window.height - near.y - near.height];
  assert.ok(rest[0] > 0 && rest[0] < 150 && rest[1] > 0 && rest[1] < 220, `the piece stands at the edge: ${rest}`);
  await pull('li', { from: 2, to: 0, pieces });
  await saysAt(canvas, pieces.last(), SORTED);
  await shot('edge-said');
});

test('a row of a data set is not lifted and says why', { timeout: 300_000 }, async (t) => {
  const { page, canvas, rowsOf, orderOf, sourceOf, pull } = await openLists(t, FILES);
  const before = await sourceOf('data/waren.json');
  const during = await pull('b', { during: () => orderOf('b') });
  assert.equal(during, 'Tee,Brot,Salz', 'the row stays while the pointer moves');
  await saysAt(canvas, rowsOf('b').first(), LATER);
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
