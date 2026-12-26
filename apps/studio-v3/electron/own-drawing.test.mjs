import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { drawComponentsIn, placeDrawingIn, splitPartsIn } from './bausteine.mjs';
import { hostNamesOf } from './own-drawing.mjs';

const PRODUCTS = {
  tischlerei: {
    id: 'zeile',
    device: 'phone',
    width: 343.5,
    parts: {
      zeile: ['<b>{{ titel() }}</b><ng-content />', "export class Zeile { titel = input(''); }"],
      rahmen: ['<ng-content />', 'export class Rahmen {}'],
    },
    first: '<main><p studio-component-zeile titel="Verdeckt"></p></main>',
    second: `<main>@let mass = 'cm'; @for (one of arbeiten; track one.titel; let platz = $index) { @if (one.titel; as titel) {
      <section studio-component-rahmen><div class="breit" style="margin: 9px" id="x" studio-component-zeile [titel]="titel"><i>{{ one.holz }} {{ platz }}{{ mass }}</i></div></section> } }</main>`,
    way: [['pages/zwei/page.html', '<div class="breit"']],
    templates: [
      `<div style="display: flex; flex-direction: column; width: 343.5px">
<main data-drawing-around>
@let mass = 'cm';
@for (one of arbeiten; track one.titel; let platz = $index) {
@if (one.titel; as titel) {
<section data-drawing-around>
<div studio-component-zeile [titel]="titel" data-drawing style="box-sizing: border-box; flex: none; width: 343.5px; min-width: 0; max-width: none; margin: 0"><i>{{ one.holz }} {{ platz }}{{ mass }}</i></div>
</section>
}
}
</main>
</div>
`,
    ],
    changed: ['{{ one.holz }}', '{{ one.art }}'],
    lost: ['<main>', '<main><input #feld />', '[titel]="titel"', '[titel]="feld.value"', /„feld“/u],
  },
  lagerleitstand: {
    id: 'auftrag',
    device: 'desktop',
    width: 720,
    parts: {
      auftrag: ['{{ nr() }}', 'export class Auftrag { nr = input.required<number>(); offen = input(false); }'],
      halle: [
        '<ul>@for (one of sortiert(); track one.nr) { @switch (one.art) { @case (1) { <hr> } @default { <p studio-component-auftrag [nr]="one.nr" [offen]="istOffen(one)" (click)="waehle(one)"></p> } } }</ul>',
        "import { ordne } from './ordne';\nexport class Halle { reihen = input<{ nr: number }[]>([]); sortiert = computed(() => ordne(this.reihen())); istOffen = () => true; waehle = () => null; }",
      ],
    },
    first: '<p studio-component-auftrag [nr]="0"></p>',
    second:
      '@for (one of hallen(); track one.name) { <section class="a" studio-component-halle [reihen]="one.reihen"></section> }',
    way: [
      ['pages/zwei/page.html', '<section'],
      ['components/halle/halle.html', '<p'],
    ],
    templates: [
      `<div style="display: flex; flex-direction: column; width: 720px">
@for (one of hallen(); track one.name) {
<section studio-auftrag-level-1 data-drawing-around class="a" [reihen]="one.reihen"></section>
}
</div>
`,
      `<ul data-drawing-around>
@for (one of sortiert(); track one.nr) {
@switch (one.art) {
@case (1) {
}
@default {
<p studio-component-auftrag [nr]="one.nr" [offen]="istOffen(one)" (click)="waehle(one)" data-drawing style="box-sizing: border-box; flex: none; width: 720px; min-width: 0; max-width: none; margin: 0"></p>
}
}
}
</ul>
`,
    ],
    levelSource: /from '\.\.\/\.\.\/\.\.\/halle\/ordne'[\s\S]*sortiert = computed/u,
    changed: ['one.reihen', 'one.zeilen'],
    lost: ['@for', '<b #kopf></b>@for', '"one.reihen"', '"kopf.reihen"', /„kopf“/u],
  },
};

for (const [name, one] of Object.entries(PRODUCTS)) {
  const { id, device, width, parts, first, second, way, templates } = one;
  const productOf = async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-own-drawing-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const folder = join(root, 'produkt');
    const write = async (path, text) => {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), text);
    };
    for (const [part, [markup, source]] of Object.entries(parts)) {
      await write(`components/${part}/${part}.html`, markup);
      await write(`components/${part}/${part}.component.ts`, source);
    }
    const pages = { eins: first, zwei: second };
    for (const page of Object.keys(pages))
      await write(
        `pages/${page}/page.component.ts`,
        "import { x } from './werte';\nexport class Seite { arbeiten = x; hallen = x; }",
      );
    let stand;
    const read = async (changes = {}) => {
      Object.assign(pages, changes);
      for (const [page, html] of Object.entries(pages)) await write(`pages/${page}/page.html`, html);
      const components = Object.entries(pages).flatMap(([page, html]) => splitPartsIn(folder, page, html).components);
      drawComponentsIn(folder, components);
      stand = components[0].placeStand;

      return components.filter((component) => component.id === id).map(({ drawings }) => drawings);
    };
    const placeNow = async () => ({
      page: 'zwei',
      device,
      width,
      stand,
      path: await Promise.all(
        way.map(async ([file, tag]) => ({ file, offset: (await readFile(join(folder, file), 'utf8')).indexOf(tag) })),
      ),
    });
    const dir = join(folder, 'components', id, 'drawings');
    const folders = templates.map((_, depth) => (depth ? `${id}-level-${depth}` : id));
    const written = () => Promise.all(folders.map((level) => readFile(join(dir, level, `${level}.html`), 'utf8')));

    return { folder, write, read, placeNow, dir, folders, written };
  };

  test(`${name}: without a measured place a component has no drawing`, async (t) => {
    const { folder, read } = await productOf(t);
    for (const drawings of await read()) assert.equal(drawings, undefined);
    assert.equal((await readdir(join(folder, 'components', id))).includes('drawings'), false);
  });

  test(`${name}: the drawing comes from the given place on the second page, as wide as there`, async (t) => {
    const { folder, read, placeNow, dir, folders, written } = await productOf(t);
    await read();
    assert.equal(placeDrawingIn([folder], id, await placeNow()), true);
    const all = await read();
    assert.ok(all.length > 1, 'the component is on both pages');
    for (const [own, ...others] of all)
      assert.deepEqual(
        [own.name, own.device, own.error, own.isPlaceGone, others],
        ['', device, undefined, undefined, []],
      );
    assert.deepEqual(await written(), templates);
    assert.deepEqual((await readdir(dir)).sort(), [...folders].sort());
    if (one.levelSource)
      assert.match(await readFile(join(dir, folders[1], `${folders[1]}.component.ts`), 'utf8'), one.levelSource);
    const source = await readFile(all[0][0].file, 'utf8');
    assert.match(source, /arbeiten = x/u);
    assert.match(source, /from '\.\.\/\.\.\/\.\.\/\.\.\/pages\/zwei\/werte'/u);
    await read({ zwei: second.replace(...one.changed) });
    assert.ok((await written()).join('').includes(one.changed[1]), 'an edit behind the place is drawn');
  });

  test(`${name}: a place is old once a file changed that decides its size, until it is measured again`, async (t) => {
    const { folder, write, read, placeNow } = await productOf(t);
    const isOld = async () => (await read())[0][0].isPlaceOld === true;
    await read();
    placeDrawingIn([folder], id, await placeNow());
    assert.equal(await isOld(), false);
    await write(`components/${id}/${id}.json`, '{"name":"Anders"}');
    assert.equal(await isOld(), false, 'a note about the component moves nothing');
    for (const file of ['pages/eins/page.css', 'foundations/spacing/spacing.css', 'data/werte.json']) {
      await write(file, '{}');
      const place = await placeNow();
      assert.equal(await isOld(), true, file);
      placeDrawingIn([folder], id, place);
      assert.equal(await isOld(), true, `${file}: the place was measured before the change`);
      placeDrawingIn([folder], id, await placeNow());
      assert.equal(await isOld(), false, file);
    }
  });

  test(`${name}: a place that is gone is refused, and the drawing before stays`, async (t) => {
    const { folder, read, placeNow, written } = await productOf(t);
    await read();
    const place = await placeNow();
    placeDrawingIn([folder], id, place);
    const [[before]] = await read();
    const [[gone]] = await read({ zwei: `<hr>${second}` });
    assert.deepEqual(gone, { ...before, isPlaceGone: true });
    assert.deepEqual(await written(), templates);
    assert.equal(placeDrawingIn([folder], id, place), false);
    for (const wrong of [
      { page: 'eins' },
      { page: '../zwei' },
      { path: [] },
      { path: [...place.path, { file: `components/${id}/${id}.html`, offset: 0 }] },
    ])
      assert.equal(placeDrawingIn([folder], id, { ...place, ...wrong }), false, JSON.stringify(wrong));
    assert.deepEqual((await read())[0], [gone]);

    assert.equal(placeDrawingIn([folder], id, await placeNow()), true);
    assert.deepEqual((await read())[0], [before]);
  });

  test(`${name}: an element of the page the use reads stays unseen in the drawing`, async (t) => {
    const { folder, read, placeNow, dir } = await productOf(t);
    const { lost } = one;
    await read({ zwei: second.replace(lost[0], lost[1]).replace(lost[2], lost[3]) });
    placeDrawingIn([folder], id, await placeNow());
    assert.equal((await read())[0][0].error, undefined);
    const files = (await readdir(dir, { recursive: true })).filter((file) => file.endsWith('.html'));
    const drawn = (await Promise.all(files.map((file) => readFile(join(dir, file), 'utf8')))).join('');
    assert.equal(drawn.match(/<div style="display: none">/gu)?.length, 1);
    assert.match(drawn, /<div style="display: none"><\w+ #(?:feld|kopf)/u);
  });

  test(`${name}: a drawing says what it needs from an element around it`, async (t) => {
    const { folder, read, placeNow } = await productOf(t);
    const { lost } = one;
    const around = `<div #${/#(\w+)/u.exec(lost[1])[1]}>${second.replace(lost[2], lost[3])}</div>`;
    await read({ zwei: around });
    placeDrawingIn([folder], id, await placeNow());
    assert.match((await read())[0][0].error, lost[4]);
  });

  test(`${name}: a file of drawings goes before the measured place, and leaves it when it goes`, async (t) => {
    const { folder, read, write, placeNow, dir, folders } = await productOf(t);
    await read();
    placeDrawingIn([folder], id, await placeNow());
    await read();
    await write(`components/${id}/${id}.drawings.html`, `<p data-drawing="Eins" studio-component-${id}></p>`);
    const [[drawn]] = await read();
    assert.deepEqual([drawn.name, drawn.device], ['Eins', undefined]);
    assert.deepEqual(await readdir(dir), ['eins']);
    await rm(join(folder, `components/${id}/${id}.drawings.html`));
    assert.equal((await read())[0][0].name, '');
    assert.deepEqual((await readdir(dir)).sort(), [...folders].sort());
  });
}

test('the use keeps of its classes, id and data only what the styles of the component ask of its own tag', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-own-drawing-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, 'produkt');
  const html =
    '<section class="breit"><details open class="mehr breit" id="oben" [class.offen]="true" [class.links]="true" data-art="gross" data-ort="links" studio-component-klappe></details></section>';
  const css =
    ':host(.mehr[open]:not(.zu)) summary { margin: 8px } :host(.offen) b, :host([data-art="gross"]) .breit { margin: 0 }';
  for (const [path, text] of Object.entries({
    'pages/start/page.html': html,
    'pages/start/page.component.ts': 'export class Seite {}',
    'components/klappe/klappe.html': '<summary>Mehr</summary>',
    'components/klappe/klappe.css': css,
    'components/klappe/klappe.component.ts': 'export class Klappe {}',
  })) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }
  const { components } = splitPartsIn(folder, 'start', html);
  const path = [{ file: 'pages/start/page.html', offset: html.indexOf('<details') }];
  placeDrawingIn([folder], 'klappe', { page: 'start', device: 'desktop', width: 200, path });
  drawComponentsIn(folder, components);
  const drawn = await readFile(join(folder, 'components/klappe/drawings/klappe/klappe.html'), 'utf8');

  assert.match(
    drawn,
    /<details open class="mehr" \[class\.offen\]="true" data-art="gross" studio-component-klappe data-drawing /u,
  );
});

test('the names a component asks of its own tag come from every form of its host selector', () => {
  assert.deepEqual(
    [...hostNamesOf('.a :host(.b:not(.c)).d .e, :host #f { top: 0.5px } :host(#g):hover, :host([ data-h="i"]) j {}')],
    ['.b', '.c', '.d', '#g', '[data-h'],
  );
});
