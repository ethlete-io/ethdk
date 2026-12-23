import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { splitPixelsOf } from './fixtures/split-pixels.mjs';
import { splitComponentFilesOf } from './split-components.mjs';
import { splitOf } from './split-start-page.mjs';

const PAGES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'split-pages');
/** What the user clicks, and the component that has to hold it. */
const CLICKS = {
  'kaffee-shop': { host: 'li.karte', target: 'li.karte >> nth=1 >> text=In den Korb' },
  lagerleitstand: { host: 'tr', target: 'tbody tr >> nth=2 >> button.nr' },
  sportverein: { host: 'details.gruppe', target: 'details.gruppe:not([open]) >> nth=0 >> summary' },
  tischlerei: { host: 'li.angebot', target: 'li.angebot >> nth=1 >> button' },
};
const stateOf = (frame) =>
  frame.evaluate((element) => [
    element.innerText.replace(/\s+/gu, ' '),
    ...[...element.querySelectorAll('[aria-current], [aria-pressed], [aria-selected], details, select')].map((one) =>
      [one.localName, one.ariaCurrent, one.ariaPressed, one.ariaSelected, one.open, one.value].join(' '),
    ),
  ]);

test('a click inside a component does what it does on the whole page', { timeout: 300_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-split-clicks-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const base = join(checkedInCase, '.ethlete/design/tomflix');
  const pages = [];
  for (const id of Object.keys(CLICKS)) {
    const product = join(dir, id);
    await cp(join(PAGES, id), product, { recursive: true });
    await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
    await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
    const html = join(product, 'pages/start/layouts-round-1/seite.html');
    const read = (type) => readFile(html.replace(/html$/u, type), 'utf8');
    const { files, components } = splitComponentFilesOf({
      html: await read('html'),
      css: await read('css'),
      source: await read('component.ts'),
    });
    const [tag] = CLICKS[id].host.split('.');
    const attributes = components.filter((one) => one.tag === tag).map((one) => `studio-component-${one.id}`);
    assert.ok(attributes.length, `${id} has a component for ${CLICKS[id].host}`);
    pages.push({ id, html, product, files });
  }
  const act = async ({ id }, frame) => {
    const before = await stateOf(frame);
    await frame.locator(CLICKS[id].target).click({ timeout: 20_000 });
    await new Promise((resolve) => setTimeout(resolve, 500));

    return { before, after: await stateOf(frame) };
  };
  const done = [];
  for await (const { id, error, acted } of splitPixelsOf(pages, { change: (_, page) => page.files, act })) {
    assert.equal(error, undefined, id);
    assert.notDeepEqual(acted.whole.after, acted.whole.before, `${id}: the click changes the whole page`);
    assert.deepEqual(acted.split, acted.whole, id);
    done.push(id);
  }
  assert.deepEqual(done, Object.keys(CLICKS));
});

/** One section writes, another reads it through a method; one state a signal can hold, one list changed in place. */
const STATES = {
  field: 'count = 0; add() { this.count += 1; } total() { return this.count; }',
  list: 'rows: number[] = []; add() { this.rows.push(1); } total() { return this.rows.length; }',
};

test('a section shows what a click in another one changes, as the whole page does', { timeout: 300_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-split-state-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const base = join(checkedInCase, '.ethlete/design/tomflix');
  const pages = [];
  for (const [id, body] of Object.entries(STATES)) {
    const product = join(dir, id);
    await cp(join(PAGES, 'lagerleitstand'), product, { recursive: true });
    await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
    await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
    const folder = join(product, 'pages/start/layouts-round-1');
    const page = {
      html: '<section data-section="shelf"><button class="add" (click)="add()">Add</button></section><section data-section="cart"><p>Items: {{ total() }}</p></section>',
      css: '.add { padding: 20px; }',
      source: `export class Page {\n  ${body}\n}\n`,
    };
    const html = join(folder, 'seite.html');
    await writeFile(html, page.html);
    await writeFile(join(folder, 'seite.css'), page.css);
    await writeFile(join(folder, 'seite.component.ts'), page.source);
    pages.push({ id, html, product, files: splitOf(page).files });
  }
  const act = async (_, frame) => {
    await frame.locator('button.add').click({ timeout: 20_000 });
    await new Promise((resolve) => setTimeout(resolve, 500));

    return stateOf(frame);
  };
  const done = [];
  for await (const { id, error, acted } of splitPixelsOf(pages, { change: (_, page) => page.files, act })) {
    assert.equal(error, undefined, id);
    assert.match(acted.whole[0], /Items: 1/u, id);
    assert.deepEqual(acted.split, acted.whole, id);
    done.push(id);
  }
  assert.deepEqual(done, Object.keys(STATES));
});

/** A list in a repeated thing whose buttons write to the row around it and set a signal of the page. */
const MIXED = {
  workshop: {
    list: "orders = [{ id: 1, name: 'Door', by: '' }, { id: 2, name: 'Stairs', by: '' }]; people = [{ id: 7, name: 'Kim' }, { id: 8, name: 'Alex' }];",
    write: 'row.by = one.name; chosen.set(chosen() === one.id ? 0 : one.id)',
  },
  club: {
    list: "orders = [{ id: 1, name: 'Under 12', by: '' }, { id: 2, name: 'Women', by: '' }]; people = [{ id: 3, name: 'Hall' }, { id: 4, name: 'Pitch' }];",
    write: '$any(row).by = one.name; chosen.set(one.id + row.id)',
  },
};

test(
  'a handler in a component writes to the row and the signal of the page around it',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-split-mixed-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const base = join(checkedInCase, '.ethlete/design/tomflix');
    const pages = [];
    for (const [id, { list, write }] of Object.entries(MIXED)) {
      const product = join(dir, id);
      await cp(join(PAGES, 'lagerleitstand'), product, { recursive: true });
      await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
      await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
      const page = {
        html: `<section data-section="list"><p>Chosen {{ chosen() }}</p><ul>@for (row of orders; track row.id) {<li class="row"><h3>{{ row.name }}</h3><p>{{ row.by }}</p>@for (one of people; track one.id) {<button type="button" (click)="${write}">{{ one.name }}</button>}</li>}</ul></section>`,
        css: '.row { padding: 20px; }',
        source: `import { signal } from '@angular/core';\nexport class Page {\n  chosen = signal(0); ${list}\n}\n`,
      };
      const html = join(product, 'pages/start/layouts-round-1/seite.html');
      await writeFile(html, page.html);
      await writeFile(html.replace(/html$/u, 'css'), page.css);
      await writeFile(html.replace(/html$/u, 'component.ts'), page.source);
      const { files, components } = splitComponentFilesOf(page);
      assert.deepEqual(
        components.map((one) => one.id),
        ['row'],
        id,
      );
      pages.push({ id, html, product, files });
    }
    const act = async (_, frame) => {
      const states = [await stateOf(frame)];
      for (const at of [3, 0, 0]) {
        await frame.locator('li.row button').nth(at).click({ timeout: 20_000 });
        await new Promise((resolve) => setTimeout(resolve, 300));
        states.push(await stateOf(frame));
      }

      return states;
    };
    const done = [];
    for await (const { id, error, acted } of splitPixelsOf(pages, { change: (_, page) => page.files, act })) {
      assert.equal(error, undefined, id);
      assert.notDeepEqual(acted.whole[1], acted.whole[0], id);
      assert.deepEqual(acted.split, acted.whole, id);
      done.push([id, acted.split.map(([text]) => text)]);
    }
    t.diagnostic(JSON.stringify(done));
    assert.equal(done.length, 2);
  },
);

/** Rows of the product that stand by their state: a button and an entry of a menu write that state, which moves the row and changes the height. */
const MOVES = {
  workshop: {
    set: 'jobs',
    states: ['Open', 'At work', 'Finished'],
    rows: [
      { title: 'Oak door', state: 'Open' },
      { title: 'Stairs', state: 'Open' },
      { title: 'Shelf', state: 'At work' },
    ],
    more: { title: 'Table', state: 'Open' },
    people: ['Mia', 'Noah'],
  },
  club: {
    set: 'members',
    states: ['Asked', 'Trial', 'Joined'],
    rows: [
      { title: 'Kim', state: 'Asked' },
      { title: 'Alex', state: 'Asked' },
      { title: 'Robin', state: 'Trial' },
    ],
    more: { title: 'Sam', state: 'Asked' },
    people: ['Coach A', 'Coach B'],
  },
};
const dataSetOf = ({ set }, rows) =>
  JSON.stringify({ name: set, source: 'Test', fields: { title: 'Title', state: 'State' }, rows });

test(
  'a click that writes a row moves it, also from a menu, until Studio sends other rows',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-split-rows-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const base = join(checkedInCase, '.ethlete/design/tomflix');
    const pages = [];
    for (const [id, move] of Object.entries(MOVES)) {
      const product = join(dir, id);
      await cp(join(PAGES, 'lagerleitstand'), product, { recursive: true });
      await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
      await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
      await mkdir(join(product, 'data'));
      await writeFile(join(product, 'data', `${move.set}.json`), dataSetOf(move, move.rows));
      const [, second, last] = move.states;
      const page = {
        html: `<section data-section="board">@for (state of ['${move.states.join("', '")}']; track state) {<div class="column"><h2>{{ state }}</h2><ul>@for (row of ${move.set}(); track row.title) {@if (row.state === state) {<li class="row"><h3>{{ row.title }}</h3><p>{{ $any(row).by }}</p><button type="button" class="next" (click)="$any(row).state = '${second}'">Next</button><div etMenu><button et-button etMenuTrigger type="button">Choose</button><ng-template etMenuSurface><et-menu>@for (one of people; track one) {<button et-menu-item type="button" (click)="$any(row).by = one; $any(row).state = '${last}'">{{ one }}</button>}</et-menu></ng-template></div></li>}}</ul></div>}</section>`,
        css: '.row { padding: 200px 20px; }',
        source: `import { injectStudioRows } from 'studio:design';\nexport class Page {\n  protected readonly ${move.set} = injectStudioRows('${move.set}');\n  protected readonly people = ${JSON.stringify(move.people)};\n}\n`,
      };
      const html = join(product, 'pages/start/layouts-round-1/seite.html');
      await writeFile(html, page.html);
      await writeFile(html.replace(/html$/u, 'css'), page.css);
      await writeFile(html.replace(/html$/u, 'component.ts'), page.source);
      const { files, components } = splitComponentFilesOf(page);
      assert.ok(
        components.some((one) => one.id === 'row'),
        id,
      );
      pages.push({ id, html, product, files, move });
    }
    const act = async ({ move }, frame, folder) => {
      const columns = () =>
        frame.evaluate((element) =>
          [...element.querySelectorAll('.column')].map((column) =>
            [...column.querySelectorAll('.row')]
              .map((row) =>
                [...row.querySelectorAll('h3, p')]
                  .map(({ textContent }) => textContent)
                  .join(' ')
                  .trim(),
              )
              .join(', '),
          ),
        );
      // Longer than Studio takes to answer a new height with the content of the frame.
      const settled = () => new Promise((resolve) => setTimeout(resolve, 900));
      const seen = [await columns()];
      await frame.locator('.column >> nth=0 >> .next').first().click({ timeout: 20_000 });
      await settled();
      seen.push(await columns());
      await frame.locator('.column >> nth=0 >> [etMenuTrigger]').first().click({ timeout: 20_000 });
      await frame
        .page()
        .frameLocator('iframe[src*="canvas.html"]')
        .locator('[et-menu-item]')
        .first()
        .click({ timeout: 20_000 });
      await settled();
      seen.push(await columns());
      await writeFile(join(folder, 'data', `${move.set}.json`), dataSetOf(move, [...move.rows, move.more]));
      await frame.getByText(move.more.title).waitFor({ timeout: 20_000 });
      seen.push(await columns());

      return seen;
    };
    const done = [];
    for await (const { id, error, acted } of splitPixelsOf(pages, { change: (_, page) => page.files, act })) {
      assert.equal(error, undefined, id);
      const [one, two, three] = MOVES[id].rows.map(({ title }) => title);
      const moved = [
        [`${one}, ${two}`, three, ''],
        [two, `${one}, ${three}`, ''],
        ['', `${one}, ${three}`, `${two} ${MOVES[id].people[0]}`],
        [`${one}, ${two}, ${MOVES[id].more.title}`, three, ''],
      ];
      assert.deepEqual(acted, { whole: moved, split: moved }, id);
      done.push(id);
    }
    assert.deepEqual(done, Object.keys(MOVES));
  },
);
