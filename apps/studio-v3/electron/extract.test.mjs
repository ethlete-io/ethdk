import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { composedFilesOf } from './composed-page.mjs';
import { extractRepairPromptOf } from './extract-prompt.mjs';
import { bitmapDiffOf, componentFindingsOf, extractElements, liftSessionOf } from './extract.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8/.ethlete/design/tomflix', import.meta.url));

const freeProductOf = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-extract-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(fixture, dir, { recursive: true });
  const round = join(dir, 'pages/start/layouts-round-2');
  await cp(join(round, 'stoebern.html'), join(dir, 'pages/start/page.html'));
  await cp(join(round, 'stoebern.css'), join(dir, 'pages/start/page.css'));
  await writeFile(join(dir, 'pages/start/page.json'), '{\n  "free": true\n}\n');

  return dir;
};

const bitmapOf = (width, height, value = 0) => ({ width, height, bitmap: Buffer.alloc(width * height * 4, value) });

test('extractElements keeps the page free when a frame would look different', async (t) => {
  const dir = await freeProductOf(t);
  const html = await readFile(join(dir, 'pages/start/page.html'), 'utf8');
  const look = async () => [
    { device: 'desktop', same: true },
    { device: 'phone', same: false },
  ];

  const result = await extractElements(dir, { look });

  assert.equal(result.state, 'refused');
  assert.match(result.reason, /Mobil/);
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'pages/start/page.json'), 'utf8')), { free: true });
  assert.equal(await readFile(join(dir, 'pages/start/page.html'), 'utf8'), html);
  assert.equal((await readdir(join(dir, 'pages/start'))).includes('extract'), false);
  await assert.rejects(readdir(join(dir, 'elements')));
});

test('bitmapDiffOf tolerates a few off pixels and refuses more or a size change', () => {
  const before = bitmapOf(100, 100);
  const few = bitmapOf(100, 100);
  few.bitmap[0] = 255;
  const many = bitmapOf(100, 100);
  many.bitmap.fill(255, 0, 4 * 10);

  assert.deepEqual(bitmapDiffOf(before, bitmapOf(100, 100, 5)), { same: true, pixels: 0, box: null });
  assert.deepEqual(bitmapDiffOf(before, few), { same: true, pixels: 1, box: { left: 0, top: 0, right: 0, bottom: 0 } });
  assert.deepEqual(bitmapDiffOf(before, many), {
    same: false,
    pixels: 10,
    box: { left: 0, top: 0, right: 9, bottom: 0 },
  });
  assert.equal(bitmapDiffOf(before, bitmapOf(100, 120)).same, false);
});

test('the lift session resolves a turn at its end and rejects it on a failed turn, an exit or the timeout', async () => {
  let onEvent;
  const sent = [];
  const lift = liftSessionOf(
    (listener) => {
      onEvent = listener;

      return { send: (text) => sent.push(text), stop: () => undefined };
    },
    { timeoutMs: 50 },
  );
  const first = lift.send('eins');
  onEvent({ type: 'turn-end', error: null });
  await first;
  const failed = lift.send('zwei');
  onEvent({ type: 'turn-end', error: 'kaputt' });
  await assert.rejects(failed, /kaputt/u);
  await assert.rejects(lift.send('drei'), /keine Antwort/u);
  onEvent({ type: 'exit', error: 'Der Agent wurde beendet (Code 1).' });
  await assert.rejects(lift.send('vier'), /beendet/u);
  assert.deepEqual(sent, ['eins', 'zwei', 'drei']);
});

const sectionHtml = `<section data-section="first"><div class="c-area"><h2>Titel</h2><p>Text</p><img src="a.webp" alt=""></div><nav class="c-nav"><a href="#">Eins</a></nav>
<div class="c-shelf"><h3>Links</h3><ul><li class="c-card"><img src="a.webp" alt=""><b>A</b></li><li class="c-card"><img src="b.webp" alt=""><b>B</b><i class="c-mark">neu</i></li></ul></div></section>`;
const shelfGroups = [
  {
    id: 'w1',
    places: [
      { section: 'first', path: [2, 1, 0] },
      { section: 'first', path: [2, 1, 1] },
    ],
    html: '',
  },
];
const card = { id: 'karte', props: { bild: 'asset', titel: 'text', neu: 'text' }, css: '' };
const cardHtml =
  '<li class="c-card"><img studio-src="bild" alt=""><b><studio-prop name="titel"></studio-prop></b><i class="c-mark" studio-if="neu"><studio-prop name="neu"></studio-prop></i></li>';
const partsOf = (element, components) => ({
  shell: '<studio-use part="first"></studio-use>',
  elements: [{ id: 'first', html: element, css: '' }],
  components,
});

test('a split may lift a section area once and nest uses through a slot, never a bare link', () => {
  const shelf = {
    id: 'regal',
    props: {},
    css: '',
    html: '<div class="c-shelf"><h3>Links</h3><ul><studio-slot></studio-slot></ul></div>',
  };
  const area = {
    id: 'buehne',
    props: {},
    css: '',
    html: '<div class="c-area"><h2>Titel</h2><p>Text</p><img src="a.webp" alt=""></div>',
  };
  const element = sectionHtml
    .replace(/<div class="c-area">.*?<\/div>/u, '<studio-use part="buehne"></studio-use>')
    .replace(
      /<div class="c-shelf">[\s\S]*<\/div>/u,
      '<studio-use part="regal"><studio-use part="karte" bild="a.webp" titel="A"></studio-use><studio-use part="karte" bild="b.webp" titel="B" neu="neu"></studio-use></studio-use>',
    );
  const parts = partsOf(element, [area, shelf, { ...card, html: cardHtml }]);

  assert.deepEqual(componentFindingsOf({ groups: shelfGroups, ...parts }), []);
  assert.equal(composedFilesOf({ ...parts, css: '', order: [] }).html, sectionHtml);

  const link = { id: 'navi', props: {}, css: '', html: '<nav class="c-nav"><a href="#">Eins</a></nav>' };
  const linked = partsOf(element.replace(/<nav class="c-nav">.*?<\/nav>/u, '<studio-use part="navi"></studio-use>'), [
    area,
    shelf,
    link,
    { ...card, html: cardHtml },
  ]);
  assert.match(componentFindingsOf({ groups: shelfGroups, ...linked }).join('\n'), /navi ist zu klein/u);
});

test('a split names two components of one build', () => {
  const twin = { ...card, id: 'kachel', html: cardHtml };
  const element = sectionHtml
    .replace(
      /<li class="c-card"><img src="a.webp".*?<\/li>/u,
      '<studio-use part="karte" bild="a.webp" titel="A"></studio-use>',
    )
    .replace(
      /<li class="c-card"><img src="b.webp".*?<\/li>/u,
      '<studio-use part="kachel" bild="b.webp" titel="B" neu="neu"></studio-use>',
    );

  assert.match(
    componentFindingsOf({ groups: shelfGroups, ...partsOf(element, [{ ...card, html: cardHtml }, twin]) }).join('\n'),
    /karte und kachel haben denselben Aufbau/u,
  );
});

test('a split refuses a component used once that is one entry of a list of another component', () => {
  const more = '<li class="c-more"><h4>Mehr</h4><p>Weitere Titel</p></li>';
  const element = sectionHtml
    .replace('</li></ul>', `</li>${more}</ul>`)
    .replace(
      /<li class="c-card"><img src="a.webp".*?<\/li>/u,
      '<studio-use part="karte" bild="a.webp" titel="A"></studio-use>',
    )
    .replace(
      /<li class="c-card"><img src="b.webp".*?<\/li>/u,
      '<studio-use part="karte" bild="b.webp" titel="B" neu="neu"></studio-use>',
    );
  const used = { ...card, html: cardHtml };
  const single = { id: 'mehr', props: {}, css: '', html: more };

  assert.deepEqual(componentFindingsOf({ groups: shelfGroups, ...partsOf(element, [used]) }), []);
  assert.match(
    componentFindingsOf({
      groups: shelfGroups,
      ...partsOf(element.replace(more, '<studio-use part="mehr"></studio-use>'), [used, single]),
    }).join('\n'),
    /mehr gibt es nur einmal und steht in der Liste von karte/u,
  );
});

const rowComponent = {
  id: 'zeile',
  props: { titel: 'text' },
  css: '',
  html: '<div class="c-row"><h4><studio-prop name="titel"></studio-prop></h4><p>Zeile</p></div>',
};
const areaComponent = {
  id: 'buehne',
  props: {},
  css: '',
  html: '<div class="c-area"><h2>Titel</h2><p>Text</p><img src="a.webp" alt=""></div>',
};
const rowGroups = [
  {
    id: 'w2',
    places: [
      { section: 'first', path: [1] },
      { section: 'first', path: [2] },
    ],
    html: '',
  },
];
const rowsUsed =
  '<studio-use part="buehne"></studio-use><studio-use part="zeile" titel="A"></studio-use><studio-use part="zeile" titel="B"></studio-use>';

test('a split lets a distinct area stand beside repeated rows', () => {
  const parts = partsOf(`<section data-section="first">${rowsUsed}</section>`, [areaComponent, rowComponent]);

  assert.deepEqual(componentFindingsOf({ groups: rowGroups, ...parts }), []);
});

const headerHtml = (inner) =>
  `<section data-section="first"><div class="c-bar"><a class="c-logo" href="#">Logo</a>${inner}<button type="button">Los</button></div></section>`;
const navHtml = '<nav class="c-nav"><a href="#">Eins</a><a href="#">Zwei</a><a href="#">Drei</a></nav>';
const navComponent = { id: 'navi', props: {}, css: '', html: navHtml };

test('a split makes a navigation of several links beside other content its own area', () => {
  const original = headerHtml(navHtml);
  const inline = partsOf(original, []);
  const inlineFindings = componentFindingsOf({ groups: [], original, ...inline });
  assert.match(inlineFindings.join('\n'), /Navigation mit mehreren Links/u);

  const own = partsOf(original.replace(navHtml, '<studio-use part="navi"></studio-use>'), [navComponent]);
  assert.deepEqual(componentFindingsOf({ groups: [], original, ...own }), []);
});

test('a split keeps a single-link navigation wrapper inline', () => {
  const single = '<nav class="c-nav"><a href="#">Eins</a></nav>';
  const original = headerHtml(single);
  const parts = partsOf(original, []);

  assert.deepEqual(componentFindingsOf({ groups: [], original, ...parts }), []);
});

test('a split leaves a section that is itself the navigation as it is', () => {
  const original = `<nav data-section="first"><img src="a.webp" alt=""><a href="#">Eins</a><a href="#">Zwei</a></nav>`;
  const parts = partsOf(original, []);

  assert.deepEqual(componentFindingsOf({ groups: [], original, ...parts }), []);
});

test('a split element keeps the device its section is declared for in its json', async (t) => {
  const dir = await freeProductOf(t);
  const pageFiles = fileURLToPath(new URL('./fixtures/b1989-per-breakpoint/', import.meta.url));
  await cp(join(pageFiles, 'page.html'), join(dir, 'pages/start/page.html'));
  await cp(join(pageFiles, 'page.css'), join(dir, 'pages/start/page.css'));
  const look = async () => ['desktop', 'phone'].map((device) => ({ device, same: true }));

  assert.equal((await extractElements(dir, { look })).state, 'extracted');

  const metaOf = async (id) => JSON.parse(await readFile(join(dir, `elements/${id}/${id}.json`), 'utf8'));
  assert.deepEqual(await metaOf('leiste'), { name: 'Leiste', page: 'start', only: 'phone' });
  assert.deepEqual(await metaOf('kopfzeile'), { name: 'Kopfzeile', page: 'start' });
});

test('a split keeps the phone bar and the desktop nav at the same destinations', () => {
  const nav = (only, labels) =>
    `<nav class="n-${only}" data-only="${only}">${labels.map((label) => `<a class="l" href="#">${label}</a>`).join('')}</nav>`;
  const lift = {
    id: 'navi',
    props: {},
    css: '',
    html: nav('phone', ['Start', 'Katalog', 'Merkliste']),
  };
  const parts = (html) => ({
    shell: '<studio-use part="kopf"></studio-use><studio-use part="leiste"></studio-use>',
    elements: [
      {
        id: 'kopf',
        html: `<header data-section="kopf">${nav('desktop', ['Start', 'Katalog', 'Merkliste'])}</header>`,
        css: '',
      },
      { id: 'leiste', html: '<div data-section="leiste"><studio-use part="navi"></studio-use></div>', css: '' },
    ],
    components: [{ ...lift, html }],
  });
  const groups = [{ id: 'w1', places: [{ section: 'leiste', path: [0] }], html: '' }];

  assert.deepEqual(componentFindingsOf({ groups, ...parts(lift.html) }), []);
  assert.match(
    componentFindingsOf({ groups, ...parts(lift.html.replace('Katalog', 'Alles')) }).join('\n'),
    /„kopf“ › nav\.n-desktop \(nur Desktop\) und „leiste“ › nav\.n-phone \(nur Mobil\).*nur Desktop „Katalog“; nur Mobil „Alles“/u,
  );
});

const unusedSplitOf = async (t) => {
  const dir = await freeProductOf(t);
  const page = join(dir, 'pages/start');
  await writeFile(join(page, 'page.html'), sectionHtml);
  await writeFile(join(page, 'page.css'), '');
  const staged = join(page, 'extract');
  const usedCard = '<studio-use part="karte" bild="a.webp" titel="A"></studio-use>';
  const usedCardB = '<studio-use part="karte" bild="b.webp" titel="B" neu="neu"></studio-use>';
  const lifted = sectionHtml
    .replace(/<li class="c-card"><img src="a.webp".*?<\/li>/u, usedCard)
    .replace(/<li class="c-card"><img src="b.webp".*?<\/li>/u, usedCardB);
  const writeComponent = async (id, html, props = {}) => {
    await mkdir(join(staged, 'components', id), { recursive: true });
    await writeFile(join(staged, 'components', id, `${id}.html`), html);
    await writeFile(join(staged, 'components', id, `${id}.json`), JSON.stringify({ name: id, props }));
  };
  const turns = [];
  const lift = () => ({
    send: async (text) => {
      turns.push(text);
      if (turns.length === 1) {
        await writeFile(join(staged, 'elements/first/first.html'), lifted);
        await writeComponent('karte', cardHtml, card.props);
        await writeComponent('leer', '<div class="c-empty"><b>Leer</b><i>x</i></div>');
      }
    },
    stop: () => undefined,
  });
  const look = async () => ['desktop', 'phone'].map((device) => ({ device, same: true }));

  return { dir, lift, look, turns };
};

test('a lift turn that leaves an unused component ends extracted with only the used one', async (t) => {
  const { dir, lift, look, turns } = await unusedSplitOf(t);

  const result = await extractElements(dir, { look, lift });

  assert.equal(result.state, 'extracted');
  assert.equal(turns.length, 1);
  assert.deepEqual(await readdir(join(dir, 'components')), ['karte']);
});

test('a repair turn that stops using a component no longer refuses on its folder', async (t) => {
  const { dir, lift, look, turns } = await unusedSplitOf(t);
  const elementPath = join(dir, 'pages/start/extract/elements/first/first.html');
  const nav = sectionHtml.match(/<nav class="c-nav">.*?<\/nav>/u)[0];
  const cardB = sectionHtml.match(/<li class="c-card"><img src="b.webp".*?<\/li>/u)[0];
  const first = lift();
  const repairing = () => ({
    send: async (text) => {
      await first.send(text);
      const lifted = await readFile(elementPath, 'utf8');
      if (turns.length === 1) {
        await writeFile(
          elementPath,
          lifted
            .replace(/<studio-use part="karte" bild="b.webp"[^>]*><\/studio-use>/u, cardB)
            .replace(/<nav class="c-nav">.*?<\/nav>/u, '<studio-use part="leer"></studio-use>'),
        );
      } else {
        await writeFile(
          elementPath,
          lifted
            .replace('<studio-use part="leer"></studio-use>', nav)
            .replace(cardB, '<studio-use part="karte" bild="b.webp" titel="B" neu="neu"></studio-use>'),
        );
      }
    },
    stop: () => undefined,
  });

  const result = await extractElements(dir, { look, lift: repairing });

  assert.equal(result.state, 'extracted');
  assert.equal(turns.length, 2);
  assert.deepEqual(await readdir(join(dir, 'components')), ['karte']);
});

test('a split refuses a component named like an element or another component', () => {
  const area = {
    id: 'flaeche',
    name: ' Leinwand ',
    props: {},
    css: '',
    html: '<div class="c-area"><h2>Titel</h2></div>',
  };
  const other = {
    id: 'zeile',
    name: 'Eine Zeile',
    props: {},
    css: '',
    html: '<div class="c-row"><h2>Zeile</h2></div>',
  };
  const parts = (components) => ({
    ...partsOf('<section data-section="first"><studio-use part="flaeche"></studio-use></section>', components),
  });
  const withName = (name) => ({
    ...parts([area, other]),
    elements: [{ id: 'first', name, html: parts([]).elements[0].html, css: '' }],
  });

  assert.match(componentFindingsOf({ groups: [], ...withName('leinwand') }).join('\n'), /heißen beide/u);
  assert.match(
    componentFindingsOf({ groups: [], ...parts([area, { ...other, name: 'LEINWAND' }]) }).join('\n'),
    /heißen beide/u,
  );
  assert.doesNotMatch(componentFindingsOf({ groups: [], ...withName('Seite') }).join('\n'), /heißen beide/u);
});

test('a split keeps a text-only area in the element but lets a list area and a named wrapper stand and refuses a bare one', () => {
  const wrap = {
    id: 'liste',
    props: {},
    css: '.c-list { display: flex; }',
    html: '<ul class="c-list"><studio-slot></studio-slot></ul>',
  };
  const text = { ...wrap, html: '<div class="c-intro"><h2>Titel</h2><p>Eine Zeile Text.</p></div>' };
  const heading = { ...wrap, html: '<div class="c-list"><h3>Links</h3><ul><studio-slot></studio-slot></ul></div>' };
  const page = (component) =>
    partsOf(
      '<section data-section="first"><p>Davor</p><studio-use part="liste"><studio-use part="zeile" titel="A"></studio-use><studio-use part="zeile" titel="B"></studio-use></studio-use></section>',
      [component, rowComponent],
    );
  const groups = [
    {
      id: 'w',
      places: [
        { section: 'first', path: [1, 0] },
        { section: 'first', path: [1, 1] },
      ],
      html: '',
    },
  ];
  const textPage = partsOf(
    '<section data-section="first"><p>Davor</p><studio-use part="liste"></studio-use></section>',
    [text],
  );

  assert.match(componentFindingsOf({ groups: [], ...textPage }).join('\n'), /nur aus Text/u);
  assert.doesNotMatch(componentFindingsOf({ groups, ...page(heading) }).join('\n'), /nur aus Text/u);
  const named = { ...wrap, html: '<ol class="c-list" aria-label="Auswahl"><studio-slot></studio-slot></ol>' };
  const surface = { ...wrap, css: '.c-list { background: var(--x); box-shadow: 0 0 1px #000; }' };

  assert.match(componentFindingsOf({ groups, ...page(wrap) }).join('\n'), /Hülle/u);
  assert.match(componentFindingsOf({ groups, ...page(surface) }).join('\n'), /Hülle/u);
  assert.doesNotMatch(componentFindingsOf({ groups, ...page(named) }).join('\n'), /nur aus Text|Hülle/u);
  assert.doesNotMatch(
    componentFindingsOf({
      groups,
      ...page({ ...wrap, html: '<ul role="list" class="c-list"><studio-slot></studio-slot></ul>' }),
    }).join('\n'),
    /Hülle/u,
  );
});

test('the repair prompt never asks the agent or the person to delete', () => {
  const text = extractRepairPromptOf(['ein Befund']);

  assert.match(text, /Lösche nichts/u);
  assert.match(text, /Studio selbst entfernt/u);
});

test('extractElements refuses a page whose look comes from Angular bindings the plain html parts cannot carry', async (t) => {
  const dir = await freeProductOf(t);
  const pagePath = join(dir, 'pages/start/page.html');
  const html = (await readFile(pagePath, 'utf8')).replace(
    /(<[^>]*data-section="[^"]+"[^>]*>)/u,
    '$1<h1>{{ title }}</h1>',
  );
  await writeFile(pagePath, html);
  const look = async () => [
    { device: 'desktop', same: true },
    { device: 'phone', same: true },
  ];

  const result = await extractElements(dir, { look });

  assert.equal(result.state, 'refused');
  assert.match(result.reason, /Angular/u);
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'pages/start/page.json'), 'utf8')), { free: true });
  assert.equal(await readFile(pagePath, 'utf8'), html);
  await assert.rejects(readdir(join(dir, 'elements')));
});

test('extractElements skips a page with a scaffolded component', async (t) => {
  const dir = await freeProductOf(t);
  const html = await readFile(join(dir, 'pages/start/page.html'), 'utf8');
  await writeFile(join(dir, 'pages/start/page.component.ts'), 'export class Page {}\n');
  let looked = 0;
  const look = async () => {
    looked++;

    return [
      { device: 'desktop', same: true },
      { device: 'phone', same: true },
    ];
  };

  assert.deepEqual(await extractElements(dir, { look }), { state: 'skipped' });
  assert.equal(looked, 0);
  assert.equal(await readFile(join(dir, 'pages/start/page.html'), 'utf8'), html);
  await assert.rejects(readdir(join(dir, 'elements')));
});

test('extractElements skips a page that is already split, also without a scaffolded component', async (t) => {
  const dir = await freeProductOf(t);
  await writeFile(join(dir, 'pages/start/page.json'), JSON.stringify({ free: true, split: true }));
  const html = await readFile(join(dir, 'pages/start/page.html'), 'utf8');
  const look = async () => assert.fail('a split page is not rendered for a split');

  assert.deepEqual(await extractElements(dir, { look }), { state: 'skipped' });
  assert.equal(await readFile(join(dir, 'pages/start/page.html'), 'utf8'), html);
  await assert.rejects(readdir(join(dir, 'elements')));
});
