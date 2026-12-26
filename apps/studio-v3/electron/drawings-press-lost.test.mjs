import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption, dropSection } from './adopt.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { element } from './fixtures/split-canvas.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { startStateOf } from './product-state.mjs';
import { replaceFiles } from './start-page-replace.mjs';
import { changeTo, enterState, historyOf, keepState } from './states.mjs';

const START = 'pages/start/page.drawings.html';
const TEAM = 'pages/team/content.drawings.html';
const place = (id, more = '') =>
  `<section studio-element-${id} data-section="${id}" data-name="${id}"${more}></section>`;
const part = (id, html, source = null) => ({
  ...element(id, { name: id, tag: 'section', html, css: '' }),
  ...(source && { [`elements/${id}/${id}.component.ts`]: source }),
});
const drawing = (name, press) => `<page data-drawing="${name}" data-press="${press}"></page>\n`;
const knopf = {
  'components/knopf/knopf.json': JSON.stringify({ name: 'Knopf', tag: 'button' }),
  'components/knopf/knopf.html': '<i [id]="kennung()">Auf</i>',
  'components/knopf/knopf.css': '',
  'components/knopf/knopf.component.ts': "export class Knopf { public kennung = input(''); }",
};

/** `goes` stands on every page and holds the ids `lost`; `stays` holds `kept`. */
const PRODUCTS = {
  tischlerei: {
    goes: 'masse',
    stays: 'holz',
    lost: 'laenge',
    kept: 'eiche',
    files: {
      ...knopf,
      ...part('masse', '<button studio-component-knopf kennung="laenge" type="button"></button>'),
      ...part('holz', '<button studio-component-knopf kennung="eiche" type="button"></button>'),
    },
  },
  lagerleitstand: {
    goes: 'tore',
    stays: 'schicht',
    lost: 'tor-4',
    kept: 'wechsel',
    files: {
      ...part(
        'tore',
        `@for (tor of tore(); track tor) {<button [id]="'tor-' + tor" type="button">{{ tor }}</button>}`,
        'export class Tore { protected tore = signal([3, 4]); }',
      ),
      ...part('schicht', '<button id="wechsel" type="button">Wechsel</button>'),
    },
  },
};

for (const [name, { goes, stays, lost, kept, files }] of Object.entries(PRODUCTS)) {
  const productOf = async (t, more) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-press-lost-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const folder = join(root, name);
    await writeSplitPage(folder, {
      'pages/start/page.html': `${place(goes, ' data-shared')}\n${place(stays)}\n`,
      'pages/start/page.css': '',
      ...files,
      ...more,
    });
    const read = (path) => readFile(join(folder, path), 'utf8').catch(() => null);
    const namesOn = async (pageId) => {
      const { page, errors } = await startStateOf(folder, { pageId });
      assert.deepEqual(errors, []);

      return (page.drawings ?? []).map((one) => one.name);
    };
    /** Runs `change`, then its undo and its redo; each stands byte for byte. */
    const changed = async (paths, change) => {
      const states = join(root, 'states');
      const texts = () => Promise.all(paths.map(read));
      await keepState(states, folder);
      const before = await texts();
      await change();
      await keepState(states, folder);
      const after = await texts();
      const go = async (id) => {
        const { next, remove = [] } = await changeTo(states, folder, id);
        await replaceFiles(folder, { next, remove });
        await enterState(states, id);
      };
      await go((await historyOf(states)).undo);
      assert.deepEqual(await texts(), before);
      await go((await historyOf(states)).redo);
      assert.deepEqual(await texts(), after);
    };

    return { folder, namesOn, changed };
  };
  const both = `${drawing('Bleibt', kept)}${drawing('Geht', lost)}${drawing('Beide', `${kept} ${lost}`)}`;

  test(`${name}: a drawing that presses what a dropped section held goes with it, one undo brings both back`, async (t) => {
    const { folder, namesOn, changed } = await productOf(t, { [START]: both });
    assert.deepEqual(await namesOn('start'), ['Bleibt', 'Geht', 'Beide']);
    await changed([START, 'pages/start/page.html', `elements/${goes}/${goes}.html`], () => dropSection(folder, goes));
    assert.deepEqual(await namesOn('start'), ['Bleibt']);
  });

  test(`${name}: the file goes with its last drawing`, async (t) => {
    const { folder, namesOn, changed } = await productOf(t, { [START]: drawing('Geht', lost) });
    await changed([START], () => dropSection(folder, goes));
    assert.deepEqual(await namesOn('start'), []);
    assert.equal(await readFile(join(folder, START), 'utf8').catch(() => null), null);
  });

  test(`${name}: a drawing stays while another place still has the id`, async (t) => {
    const { folder, namesOn } = await productOf(t, {
      [START]: both,
      'pages/start/page.html': `${place(goes)}\n${place(stays)}\n<b id="${lost}">Auch</b>\n`,
    });
    await dropSection(folder, goes);
    assert.deepEqual(await namesOn('start'), ['Bleibt', 'Geht', 'Beide']);
  });

  test(`${name}: a drawing goes with the id a picked variant of its section no longer has`, async (t) => {
    const round = `pages/start/${goes}-round-1`;
    const { folder, namesOn, changed } = await productOf(t, {
      [START]: both,
      [`${round}/a.json`]: JSON.stringify({ name: 'A', why: 'Ein Satz.', recommended: true }),
      [`${round}/a.html`]: '<h2>Neu</h2>',
    });
    const pick = { step: 'startseite', section: goes, round: 1, id: 'a' };
    await changed([START, `elements/${goes}/${goes}.html`], () => adoptOption(folder, pick));
    assert.deepEqual(await namesOn('start'), ['Bleibt']);
  });

  test(`${name}: a section of every page takes the drawings of a further page along, one of the start page does not`, async (t) => {
    const further = {
      [TEAM]: `${drawing('Eigen', kept)}${drawing('Geht', lost)}`,
      'pages/team/page.json': JSON.stringify({ name: 'Team', free: true, split: true }),
      'pages/team/content.html': `<section data-section="leute" data-name="Leute"><b id="${kept}">Wir</b></section>`,
      'pages/team/content.css': '',
    };
    const { folder, namesOn, changed } = await productOf(t, further);
    assert.deepEqual(await namesOn('team'), ['Eigen', 'Geht']);
    await changed([TEAM, 'pages/start/page.html'], () => dropSection(folder, goes));
    assert.deepEqual(await namesOn('team'), ['Eigen']);

    const other = await productOf(t, { ...further, 'pages/start/page.html': `${place(stays)}\n${place(goes)}\n` });
    await writeFiles(other.folder, { [TEAM]: drawing('Eigen', kept) });
    await dropSection(other.folder, stays);
    assert.deepEqual(await other.namesOn('team'), ['Eigen']);
  });
}
