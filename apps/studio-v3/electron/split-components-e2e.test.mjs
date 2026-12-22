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
import { partKindsOf } from './studio-part-markup.mjs';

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
    const { files, components } = splitComponentFilesOf(
      { html: await read('html'), css: await read('css'), source: await read('component.ts') },
      { kindOf: partKindsOf(product) },
    );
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
    pages.push({ id, html, product, files: splitOf(page, { kindOf: partKindsOf(product) }).files });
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
