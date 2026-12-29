import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { element } from './fixtures/split-canvas.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { pageDrawingsOf, pickedDrawingsOf, showsAtPart } from './page-drawings.mjs';
import { commentNameOf, drawingFrameOf, pageLayoutOf } from '../src/app/canvas-layout.ts';
import { startStateOf } from './product-state.mjs';
import { syncShown } from './shown-copy.mjs';
import { changeTo, historyOf, keepState } from './states.mjs';

const FILE = 'pages/start/page.drawings.html';
const PRODUCTS = {
  tischlerei: {
    files: {
      'pages/start/page.html':
        '<section studio-element-anfrage data-section="anfrage" data-name="Anfrage"></section><button id="masse" type="button">Maße</button>',
      'pages/start/page.component.ts': 'export class Seite { protected gesendet = signal(false); }',
      ...element('anfrage', { name: 'Anfrage', tag: 'section', html: 'Holz', css: '' }),
    },
    drawings: `<page data-drawing="Gesendet" [gesendet]="true"><section studio-element-anfrage [zeilen]="[{ holz: 'Eiche', dm: -4 }]"></section></page>
<page data-drawing="Maße offen" data-press="masse  tiefe"></page>`,
    read: [
      {
        id: 'gesendet',
        name: 'Gesendet',
        condition: {
          members: { gesendet: true },
          parts: [{ attribute: 'studio-element-anfrage', members: { zeilen: [{ holz: 'Eiche', dm: -4 }] } }],
        },
      },
      { id: 'masse-offen', name: 'Maße offen', condition: { members: {}, parts: [], press: ['masse', 'tiefe'] } },
    ],
  },
  lagerleitstand: {
    files: {
      'pages/start/page.html':
        '<main><p studio-component-karte data-section="halle" data-name="Halle" name="Nord"></p></main>',
      'pages/start/page.component.ts': "export class Seite { protected halle = signal('Nord'); }",
    },
    drawings: `<page data-drawing="Halle Süd" [halle]="'Süd'"></page>
<page data-drawing="Offen" [halle]="andere"><p studio-element-kran [last]="3"></p></page>`,
    read: [
      { id: 'halle-sued', name: 'Halle Süd', condition: { members: { halle: 'Süd' }, parts: [] } },
      {
        id: 'offen',
        name: 'Offen',
        condition: { members: {}, parts: [{ attribute: 'studio-element-kran', members: { last: 3 } }] },
        error: '[halle]="andere" hat keinen festen Wert.\nDen Teil studio-element-kran gibt es nicht.',
      },
    ],
  },
};

for (const [name, { files, drawings, read }] of Object.entries(PRODUCTS)) {
  const productOf = async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-page-drawings-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const project = join(root, 'project');
    const folder = join(project, '.ethlete/design', name);
    await mkdir(dirname(folder), { recursive: true });
    await writeSplitPage(folder, files);
    await writeFile(join(folder, 'product.json'), JSON.stringify({ name }));
    const drawn = async () => (await startStateOf(folder)).page.drawings;

    return { root, folder, drawn, write: (text) => writeFile(join(folder, FILE), text) };
  };

  test(`${name}: the page has the drawings of its file, by name, in order, with their values`, async (t) => {
    const { drawn, write } = await productOf(t);
    assert.equal(await drawn(), undefined);
    await write(drawings);
    assert.deepEqual(await drawn(), read);
  });

  test(`${name}: undo and the shown copy carry the drawings of the page`, async (t) => {
    const { root, folder, write } = await productOf(t);
    const [states, shown] = [join(root, 'states'), join(root, 'shown', name)];
    const textIn = (dir) => readFile(join(dir, FILE), 'utf8').catch(() => null);
    await write(drawings);
    await keepState(states, folder);
    await syncShown(folder, shown);
    assert.equal(await textIn(shown), drawings);
    await write('<page data-drawing="Anders"></page>');
    await keepState(states, folder);
    const { next } = await changeTo(states, folder, (await historyOf(states)).undo);
    assert.equal(next[FILE], drawings);
  });

  test(`${name}: a further page has the drawings beside its content`, async (t) => {
    const { folder } = await productOf(t);
    await mkdir(join(folder, 'pages/team'), { recursive: true });
    await writeFile(join(folder, 'pages/team/content.drawings.html'), drawings);
    assert.deepEqual(pageDrawingsOf(folder, 'team').drawings, read);
  });

  test(`${name}: a comment on a drawing of the page is named after it`, async (t) => {
    const { folder, write } = await productOf(t);
    await write(drawings);
    const { page } = await startStateOf(folder);
    const { frames } = pageLayoutOf({ option: { id: 'start', name: 'Start', page }, drawings: page.drawings });
    assert.deepEqual(
      frames.slice(2).map(commentNameOf),
      read.flatMap((one) => [`${one.name} · Desktop`, `${one.name} · Mobil`]),
    );
    assert.deepEqual(
      frames.slice(2).map(({ selectId }) => selectId),
      read.flatMap((one) => [drawingFrameOf(one.id), drawingFrameOf(one.id)]),
      'both devices are the one drawing',
    );
  });
}

const PART_CASES = [
  { name: 'tischlerei', section: 'anfrage', part: 'anfrage', input: 'stand', empty: 'leer' },
  { name: 'lagerleitstand', section: 'halle-nord', part: 'tore', input: 'lage', empty: 'ohne' },
];

for (const { name, section, part, input, empty } of PART_CASES) {
  const partProductOf = async (t, { isDrawnAtPart = true } = {}) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-part-cases-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    const round = `pages/start/${section}-round-1`;
    const own = `elements/${part}/${part}.drawings.html`;
    const files = {
      'pages/start/page.html': `<section studio-element-${part} [textIn]="(a) => text(a)" data-section="${section}"></section>`,
      [`elements/${part}/${part}.html`]: 'Holz',
      ...(isDrawnAtPart && {
        [own]: `<section data-drawing="Geladen" studio-element-${part}></section>
<div data-drawing="Leer"><section studio-element-${part} ${input}="${empty}"></section></div>`,
      }),
      [`${round}/a.drawings.html`]: `<page data-drawing="Ganz leer"><section studio-element-${part} [${input}]="'${empty}'"></section></page>
<page data-drawing="Anders"><section studio-element-${part} [${input}]="'neu'"></section></page>
<page data-drawing="Offen" data-press="mehr"><section studio-element-${part} [${input}]="'${empty}'"></section></page>
<page data-drawing="Mit Wert der Seite" [frei]="true"><section studio-element-${part} [${input}]="'${empty}'"></section></page>`,
    };
    for (const [path, text] of Object.entries(files)) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), text);
    }

    return { folder, round, own: join(folder, own) };
  };
  const pickedIn = ({ folder, round }) =>
    [
      ...pickedDrawingsOf(folder, { pageId: 'start', roundDir: round, id: 'a' })[0][1].matchAll(
        /data-drawing="([^"]+)"/gu,
      ),
    ].map(([, drawing]) => drawing);

  test(`${name}: a pick leaves the page no state that one of its parts already draws`, async (t) => {
    assert.deepEqual(pickedIn(await partProductOf(t)), ['Anders', 'Offen', 'Mit Wert der Seite']);
    assert.deepEqual(pickedIn(await partProductOf(t, { isDrawnAtPart: false })), [
      'Ganz leer',
      'Anders',
      'Offen',
      'Mit Wert der Seite',
    ]);
  });

  test(`${name}: a change shows at its part once the same work drew the part`, async (t) => {
    const { folder, own } = await partProductOf(t);
    const shows = (written, place = { section }) =>
      showsAtPart(folder, { pageId: 'start', place, isWritten: (path) => path === written });
    assert.equal(shows(own), true);
    assert.equal(shows(null), false, 'drawings of earlier work say nothing of this change');
    assert.equal(shows(own, { section: 'fremd' }), false);
  });
}
