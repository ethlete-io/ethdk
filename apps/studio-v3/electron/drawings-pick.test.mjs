import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { startStateOf } from './product-state.mjs';
import { replaceFiles } from './start-page-replace.mjs';
import { changeTo, enterState, historyOf, keepState } from './states.mjs';
import { PICKS, writeComponentPick, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { syncShown } from './shown-copy.mjs';

const FILE = 'pages/start/page.drawings.html';
const ROUND = 'pages/start/layouts-round-1';
const PRODUCTS = {
  tischlerei: {
    two: 'fuss',
    html: (opened) =>
      `<section data-section="anfrage" data-name="Anfrage"><h1>Tisch nach Maß</h1><button id="mass" type="button" (click)="offen.set(true)">Maße</button>${opened}</section><section data-section="fuss" data-name="Fuß"><p>{{ ort() }}</p></section>`,
    opened: '@if (offen()) {<p>Länge und Breite</p>}',
    source: "export class Seite { protected offen = signal(false); protected ort = signal('Werkstatt'); }",
    drawings: `<page data-drawing="Maße offen" [offen]="true" [ort]="'Hof'"></page>\n`,
    values: { offen: true, ort: 'Hof' },
  },
  lagerleitstand: {
    two: 'schicht',
    html: (opened) =>
      `<main data-section="tore" data-name="Tore"><h1>Tore</h1><button id="tor" type="button" (click)="tor.set(4)">Tor 4</button>${opened}</main><section data-section="schicht" data-name="Schicht"><button id="wechsel" type="button">{{ stand() }}</button></section>`,
    opened: '@if (tor()) {<p>Tor {{ tor() }} wird entladen</p>}',
    source: "export class Seite { protected tor = signal(0); protected stand = signal('Früh'); }",
    drawings: `<page data-drawing="Tor gewählt" data-press="wechsel" [tor]="4" />\n<page data-drawing="Spät" [stand]="'Spät'"><p></p></page>\n`,
    values: { tor: 4 },
    press: ['wechsel'],
  },
};

const settledOf = ({ condition: { members, parts } }) =>
  Object.assign({}, members, ...parts.map(({ members: own }) => own));

for (const [name, { two, html, opened, source, drawings, values, press }] of Object.entries(PRODUCTS)) {
  const productOf = async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-drawings-pick-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const folder = join(root, name);
    await cp(join(checkedInCase, '.ethlete/design/tomflix/start'), join(folder, 'start'), { recursive: true });
    await rm(join(folder, 'start/adopted.json'), { force: true });
    const write = async (files) => {
      for (const [path, text] of Object.entries(files)) {
        await mkdir(dirname(join(folder, path)), { recursive: true });
        await writeFile(join(folder, path), text);
      }
    };
    await write({
      'product.json': JSON.stringify({ name }),
      [`${ROUND}/a.json`]: JSON.stringify({ name: 'A', why: 'Ein Satz.', recommended: true }),
      [`${ROUND}/a.html`]: html(opened),
      [`${ROUND}/a.component.ts`]: source,
      [`${ROUND}/a.drawings.html`]: drawings,
    });

    return {
      root,
      folder,
      write,
      read: (path) => readFile(join(folder, path), 'utf8').catch(() => null),
      pick: (more = {}) => adoptOption(folder, { step: 'startseite', round: 1, id: 'a', ...more }),
      state: () => startStateOf(folder, { pageId: 'start' }),
    };
  };

  test(`${name}: a variant shows its first drawing, and its states stand under the page it becomes`, async (t) => {
    const { pick, read, state } = await productOf(t);
    const { component } = (await state()).layoutRounds[0].variants[0].page;
    assert.deepEqual([component.condition.members, component.condition.press], [values, press]);
    assert.equal(component.error, undefined);

    await pick();
    const { page, errors } = await state();
    assert.deepEqual(errors, []);
    assert.deepEqual(settledOf(page.drawings[0]), values, await read(FILE));
    assert.ok(page.drawings.every(({ error }) => !error));
    assert.deepEqual(page.drawings[0].condition.press, press);
    for (const { condition } of page.drawings) {
      const own = await read('pages/start/page.component.ts');
      for (const member of Object.keys(condition.members)) assert.match(own ?? '', new RegExp(`\\b${member} =`, 'u'));
      for (const { attribute, members } of condition.parts) {
        const id = attribute.replace('studio-element-', '');
        const text = await read(`elements/${id}/${id}.component.ts`);
        for (const member of Object.keys(members)) assert.match(text, new RegExp(`\\b${member} =`, 'u'));
      }
    }
  });

  test(`${name}: a drawing Studio cannot read leaves the variant, and the frame shows the first readable one`, async (t) => {
    const { state, write } = await productOf(t);
    const [first] = drawings.split('\n');
    const variantOf = async (text) => {
      await write({ [`${ROUND}/a.drawings.html`]: text });

      return (await state()).layoutRounds[0].variants[0].page.component;
    };
    for (const part of ['<p studio-element-fort></p>', '<p [a]="fort"></p>', '<p [a]="1 +"></p>']) {
      const wrong = `<page data-drawing="X">${part}</page>`;
      for (const text of [`${first}\n${wrong}\n`, `${wrong}\n${first}\n`, wrong]) {
        const component = await variantOf(text);
        assert.deepEqual([component.error, component.refusals], [undefined, undefined], text);
        assert.deepEqual(component.condition?.members, text === wrong ? undefined : values);
      }
    }
  });

  test(`${name}: the pick of a later page round leaves a drawing Studio cannot read behind`, async (t) => {
    const { pick, read, state, write } = await productOf(t);
    await pick();
    const wrong = ['<p studio-element-fort></p>', '<p [a]="fort"></p>', '<p [a]="1 +"></p>'].map(
      (part, index) => `<page data-drawing="Falsch ${index}">${part}</page>`,
    );
    const picks = async (round, text) => {
      const later = `pages/start/layouts-round-${round}`;
      await write({
        [`${later}/a.json`]: JSON.stringify({ name: 'A', why: 'Ein Satz.', recommended: true }),
        [`${later}/a.html`]: html(opened),
        [`${later}/a.component.ts`]: source,
        [`${later}/a.drawings.html`]: text,
      });
      await pick({ round });
    };
    await picks(2, `${wrong[0]}\n${drawings}${wrong.slice(1).join('\n')}\n`);
    const { page, errors } = await state();
    assert.deepEqual(errors, []);
    assert.deepEqual(settledOf(page.drawings[0]), values);
    assert.doesNotMatch(await read(FILE), /Falsch/u);

    await picks(3, wrong[1]);
    assert.equal(await read(FILE), null);
  });

  test(`${name}: the pick of a section adds its drawings to those of the page; undo and the shown copy carry them`, async (t) => {
    const { root, folder, pick, read, state, write } = await productOf(t);
    await pick();
    const before = await read(FILE);
    const first = (await state()).page.drawings.map((drawing) => drawing.name);
    const states = join(root, 'states');
    await keepState(states, folder);
    const roundOf = (dir, more, text) => ({
      [`${dir}/a.json`]: JSON.stringify({ name: 'A', why: 'Ein Satz.', recommended: true, ...more }),
      [`${dir}/a.html`]: '<h2>Neu</h2>@if (auf()) {<p>Offen</p>}',
      [`${dir}/a.component.ts`]: 'export class Teil { protected auf = signal(false); }',
      [`${dir}/a.drawings.html`]: text,
    });
    const drawn = (id, label) =>
      `<page data-drawing="${label}"><section studio-element-${id} [auf]="true"></section></page>\n`;
    await write(roundOf(`pages/start/${two}-round-1`, {}, `${drawn(two, first[0])}${drawn(two, 'Unten offen')}`));
    const round = (await state()).sectionRounds.find(({ section }) => section === two);
    assert.equal(round.alternatives[0].component.error, undefined);
    assert.deepEqual(round.alternatives[0].component.condition.parts, [
      { attribute: `studio-element-${two}`, members: { auf: true } },
    ]);
    await pick({ section: two });

    const { page } = await state();
    assert.deepEqual(
      page.drawings.map((drawing) => drawing.name),
      [...first, 'Unten offen'],
    );
    assert.deepEqual(settledOf(page.drawings[0]), { auf: true });
    const after = await read(FILE);
    await keepState(states, folder);
    const { next } = await changeTo(states, folder, (await historyOf(states)).undo);
    assert.equal(next[FILE], before);
    const shown = join(root, 'shown', name);
    await syncShown(folder, shown);
    assert.equal(await readFile(join(shown, FILE), 'utf8'), after);
  });

  test(`${name}: a drawing whose member a pick takes away leaves with it; undo, redo and a stored state carry the file`, async (t) => {
    const { root, folder, pick, read, state, write } = await productOf(t);
    await pick();
    const names = async () => (await state()).page.drawings.map((drawing) => drawing.name);
    const first = await names();
    const roundOf = (number, member, more = {}) => {
      const base = `pages/start/${two}-round-${number}/a`;

      return {
        [`${base}.json`]: JSON.stringify({ name: 'A', why: 'Ein Satz.', recommended: true }),
        [`${base}.html`]: `<h2 id="wechsel">Neu</h2>@if (${member}()) {<p>Offen</p>}`,
        [`${base}.component.ts`]: `export class Teil { protected ${member} = signal(false); }`,
        ...Object.fromEntries(Object.entries(more).map(([ending, text]) => [`${base}.${ending}`, text])),
      };
    };
    const drawn = (label, member) =>
      `<page data-drawing="${label}"><section studio-element-${two} [${member}]="true"></section></page>\n`;
    await write(roundOf(1, 'auf', { 'drawings.html': drawn('Unten offen', 'auf') }));
    await pick({ section: two });
    const before = await read(FILE);
    assert.ok((await names()).includes('Unten offen'));
    const states = join(root, 'states');
    await keepState(states, folder);
    const old = (await historyOf(states)).states.at(-1).id;

    await write(roundOf(2, 'breit', { 'drawings.html': drawn('Unten breit', 'breit') }));
    await keepState(states, folder);
    await pick({ section: two, round: 2 });
    const after = await read(FILE);
    const left = await names();
    assert.ok(left.includes('Unten breit') && !left.includes('Unten offen'), left.join(', '));
    assert.ok(left.includes(first[0]), 'a drawing of another section stays');
    await keepState(states, folder);

    const go = async (id) => {
      const { next, remove = [] } = await changeTo(states, folder, id);
      await replaceFiles(folder, { next, remove });
      await enterState(states, id);
    };
    await go((await historyOf(states)).undo);
    assert.equal(await read(FILE), before);
    await go((await historyOf(states)).redo);
    assert.equal(await read(FILE), after);
    await go(old);
    assert.equal(await read(FILE), before);
  });
}

for (const one of PICKS) {
  const { name, piece } = one;
  const opened = async (t) => {
    const folder = join(await mkdtemp(join(tmpdir(), 'studio-drawings-kinds-')), '.ethlete', 'design', 'produkt-a');
    t.after(() => rm(join(folder, '../../..'), { recursive: true, force: true }));

    return folder;
  };
  const OPENS = { html: '<p class="neu">Neu</p>@if (auf()) {<p>Offen</p>}', drawn: '[auf]="true"' };

  test(`${name}: the pick of a component brings its drawings to the page`, async (t) => {
    const folder = await opened(t);
    const { dir } = await writeComponentPick(folder, one);
    const source = await readFile(join(folder, dir, 'nested.component.ts'), 'utf8');
    const html = await readFile(join(folder, dir, 'nested.html'), 'utf8');
    await writeFiles(folder, {
      [`${dir}/nested.html`]: `${html}@if (auf()) {<p>Offen</p>}`,
      [`${dir}/nested.component.ts`]: source.replace(/\}\s*$/u, '  protected readonly auf = signal(false);\n}\n'),
      [`${dir}/nested.drawings.html`]: `<page data-drawing="Offen"><p studio-component-${piece} [auf]="true"></p></page>\n`,
    });
    const condition = { members: {}, parts: [{ attribute: `studio-component-${piece}`, members: { auf: true } }] };
    const shown = (await startStateOf(folder)).sectionRounds[0].alternatives.find(({ id }) => id === 'nested');
    assert.deepEqual([shown.component.error, shown.component.condition], [undefined, condition]);
    await adoptOption(folder, { step: 'startseite', section: piece, component: true, round: 1, id: 'nested' });
    const { page, errors } = await startStateOf(folder);
    assert.deepEqual([errors, page.drawings], [[], [{ id: 'offen', name: 'Offen', condition }]]);
  });

  test(`${name}: the pick of a new section brings its drawings to the page`, async (t) => {
    const folder = await opened(t);
    const { id, dir } = await writeSectionPick(folder, one);
    await writeFiles(folder, {
      [`${dir}/fresh.html`]: OPENS.html,
      [`${dir}/fresh.component.ts`]: 'export class Teil { protected auf = signal(false); }',
      [`${dir}/fresh.drawings.html`]: `<page data-drawing="Offen"><section studio-element-${id} ${OPENS.drawn}></section></page>\n`,
    });
    const condition = { members: {}, parts: [{ attribute: `studio-element-${id}`, members: { auf: true } }] };
    const shown = (await startStateOf(folder)).sectionRounds[0].alternatives.find((other) => other.id === 'fresh');
    assert.deepEqual([shown.component.error, shown.component.condition], [undefined, condition]);
    await adoptOption(folder, { step: 'startseite', section: 'new-sections', after: true, round: 1, id: 'fresh' });
    const { page, errors } = await startStateOf(folder);
    assert.deepEqual([errors, page.drawings], [[], [{ id: 'offen', name: 'Offen', condition }]]);
  });

  test(`${name}: the pick of a further page brings its drawings beside its content; a later one without drawings takes them away`, async (t) => {
    const folder = await opened(t);
    const { dir } = await writeSectionPick(folder, one);
    await rm(join(folder, dir), { recursive: true });
    const roundOf = (number, more) => {
      const base = `pages/zweite/layouts-round-${number}/a`;

      return {
        [`${base}.json`]: JSON.stringify({ name: 'A', why: 'Weil.', page: { name: 'Zweite' } }),
        [`${base}.html`]: `<main><section data-section="unten" data-name="Unten"><h1>Zwei</h1>${number === 1 ? OPENS.html : ''}</section></main>`,
        ...Object.fromEntries(Object.entries(more).map(([ending, text]) => [`${base}.${ending}`, text])),
      };
    };
    const pick = (round) => adoptOption(folder, { step: 'startseite', round, id: 'a', pageId: 'zweite' });
    await writeFiles(
      folder,
      roundOf(1, {
        'component.ts': 'export class Zweite { protected auf = signal(false); }',
        'drawings.html': `<page data-drawing="Offen" ${OPENS.drawn}></page>\n`,
      }),
    );
    await pick(1);
    const { page, errors } = await startStateOf(folder, { pageId: 'zweite' });
    assert.deepEqual(errors, []);
    assert.deepEqual(
      page.drawings.map((drawing) => [drawing.name, drawing.error, settledOf(drawing)]),
      [['Offen', undefined, { auf: true }]],
    );
    await writeFiles(folder, roundOf(2, {}));
    await pick(2);
    const later = await startStateOf(folder, { pageId: 'zweite' });
    assert.deepEqual([later.errors, later.page.drawings ?? []], [[], []]);
  });
}
