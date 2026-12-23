import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
