import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { useTextWriter } from './atomic-write.mjs';
import { restoreUnfinishedSwap } from './extract.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { PRODUCTS } from './fixtures/split-page.mjs';
import { settledAtOf } from './page.mjs';

const CASES = [
  { ...PRODUCTS[0], element: 'regal', component: 'angebot' },
  { ...PRODUCTS[1], element: 'kalender', component: 'verein' },
];
const PHOTO = Buffer.from([0x89, 0x50, 0xff, 0xfe, 0x00]);

const nextHtmlOf = (element) => `<main data-section="${element}" data-name="Neu"><p>Zweite Runde</p></main>\n`;

const productOf = async (t, { split, element, component }, more = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-replace-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(checkedInCase, dir, { recursive: true });
  const design = join(dir, '.ethlete/design');
  const [name] = Object.keys(JSON.parse(await readFile(join(design, 'config.json'), 'utf8')).products);
  const folder = join(design, name);
  for (const part of ['pages', 'elements', 'components'])
    await rm(join(folder, part), { recursive: true, force: true });
  const files = {
    ...split,
    'pages/start/page.css': '.alt { color: inherit; }',
    'start/adopted.json': JSON.stringify({ startseite: 1 }),
    'pages/start/changes.json': JSON.stringify({ settledAt: { [element]: 1 }, asked: [element] }),
    [`pages/start/${element}-round-1/a.json`]: '{}',
    [`pages/start/${element}-round-2/a.json`]: '{}',
    [`pages/start/new-after-${element}-round-3/a.json`]: '{}',
    [`elements/${element}/foto.png`]: PHOTO,
    [`elements/${element}/previous/${element}.html`]: 'noch älter',
    'pages/start/layouts-round-2/neu.html': nextHtmlOf(element),
    'pages/start/layouts-round-2/neu.css': '',
    'pages/start/layouts-round-2/neu.json': '{ "name": "Neu", "why": "Ein Satz.", "recommended": true }',
    ...more,
  };
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }

  return {
    folder,
    component,
    pick: () => adoptOption(folder, { step: 'startseite', round: 2, id: 'neu' }),
    read: (path) => readFile(join(folder, path), 'utf8').catch(() => null),
    ids: (dir) => readdir(join(folder, dir)).catch(() => []),
  };
};

const assertNew = async ({ read, ids, folder }, { element, component, split }) => {
  assert.equal(await read('pages/start/page.html'), nextHtmlOf(element));
  assert.deepEqual([await ids('elements'), await ids('components')], [[], []]);
  assert.deepEqual(settledAtOf(JSON.parse(await read('pages/start/changes.json'))), {
    [element]: 2,
    [`new:${element}`]: 3,
  });
  assert.equal(JSON.parse(await read('pages/start/changes.json')).asked, undefined);
  assert.equal(await read('start/replacing.json'), null);
  const previous = 'pages/start/previous';
  assert.equal(await read(`${previous}/page.html`), split['pages/start/page.html']);
  const markup = `elements/${element}/${element}.html`;
  assert.equal(await read(`${previous}/${markup}`), split[markup]);
  assert.equal(await read(`${previous}/elements/${element}/previous/${element}.html`), null);
  assert.ok(await read(`${previous}/components/${component}/${component}.html`));
  assert.deepEqual(await readFile(join(folder, previous, `elements/${element}/foto.png`)), PHOTO);
};

for (const product of CASES) {
  const { name, element, component } = product;

  test(`${name}: a whole-page pick over a split page leaves no old Baustein and settles every old section round`, async (t) => {
    const made = await productOf(t, product);
    await made.pick();
    await assertNew(made, product);
  });

  test(`${name}: a Baustein another page reaches stays, with the ones inside it`, async (t) => {
    const made = await productOf(t, product, {
      'pages/zweite/page.html': `<main><div studio-component-${component}></div></main>`,
    });
    await made.pick();
    assert.deepEqual([await made.ids('elements'), await made.ids('components')], [[], [component]]);
  });

  test(`${name}: a page Studio generates from the start page keeps no Baustein of the old one`, async (t) => {
    const place = `<section studio-element-${element} data-section="${element}" data-name="Alt"></section>`;
    const { pick, ids } = await productOf(t, product, {
      'pages/team/page.json': '{ "free": true, "split": true, "name": "Team" }',
      'pages/team/content.html': '<section data-section="leute" data-name="Leute"><p>Leute</p></section>',
      'pages/team/page.html': place,
      'pages/team/leute-round-1/a.page.html': place,
    });
    await pick();
    assert.equal((await ids('elements')).includes(element), false);
  });

  test(`${name}: a pick that stops half way is the whole old page before the journal and the whole new one after recovery`, async (t) => {
    const made = await productOf(t, product);
    const failingAt = async (pattern) => {
      const restore = useTextWriter((path, text) => {
        if (pattern.test(path)) throw new Error('Platte voll');

        return writeFile(path, text);
      });
      await assert.rejects(made.pick(), /Platte voll/u);
      restore();
    };

    await failingAt(/replacing\.json/u);
    await restoreUnfinishedSwap(made.folder);
    assert.equal(await made.read('pages/start/page.html'), product.split['pages/start/page.html']);
    assert.deepEqual([await made.ids('elements'), await made.ids('components')], [[element], [component]]);

    await failingAt(/start\/page\.html/u);
    await restoreUnfinishedSwap(made.folder);
    await assertNew(made, product);
  });
}
