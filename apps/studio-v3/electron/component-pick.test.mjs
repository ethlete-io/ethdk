import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { filledTemplateOf } from './baustein-inputs.mjs';
import { LOOKS, newLookOf, oldLookOf, writeLater, writeLook } from './fixtures/picked-look.mjs';
import { PICKS, writeComponentPick, writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { roundFindingsOf } from './round-check.mjs';
import { roundOfPath } from './round-starts.mjs';
import { knownIn } from './split-known.mjs';

for (const one of PICKS) {
  const { name, section, piece } = one;
  const opened = async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-component-pick-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    const { dir } = await writeComponentPick(product, one);

    return { product, dir, read: (path) => readFile(join(product, path), 'utf8') };
  };
  const pick = (product, id, shown) =>
    adoptOption(product, { step: 'startseite', section: piece, component: true, round: 1, id, pageId: 'start', shown });

  test(`${name}: a component round shows its alternative at every place of the page`, async (t) => {
    const { product, dir, read } = await opened(t);
    const { sectionRounds, page } = await startStateOf(product);
    assert.deepEqual(
      sectionRounds.map((round) => [round.section, round.component, round.number]),
      [[piece, true, 1]],
    );
    assert.deepEqual(page.components.find(({ id }) => id === piece).elements.sort(), ['einzeln', section].sort());
    const byId = Object.fromEntries(sectionRounds[0].alternatives.map((one) => [one.id, one.component]));
    assert.equal(byId.nested.error, undefined);
    const shown = await read(`${dir}/nested.start.page.component.ts`);
    const around = await read(`${dir}/nested.element.${section}.page.component.ts`);
    for (const text of [shown, around]) assert.match(text, /from '\.\/nested\.component'/u);
    assert.match(shown, new RegExp(`from '\\./nested\\.element\\.${section}\\.page\\.component'`, 'u'));
    assert.match(around, new RegExp(`templateUrl: '\\.\\./\\.\\./\\.\\./elements/${section}/${section}\\.html'`, 'u'));
    assert.match(byId.silent.error, /die Seite übergibt "text"/u);
    assert.match(byId.itself.error, /enthält sich selbst/u);
  });

  test(`${name}: the pick changes the component alone, and a nested component stays one`, async (t) => {
    const { product, read } = await opened(t);
    const [page, element] = await Promise.all(
      ['pages/start/page.html', `elements/${section}/${section}.html`].map((path) => read(path)),
    );
    await assert.rejects(pick(product, 'silent'), /lässt sich nicht übernehmen/u);
    await pick(product, 'nested');
    assert.equal(await read('pages/start/page.html'), page);
    assert.equal(await read(`elements/${section}/${section}.html`), element);
    assert.match(await read(`components/${piece}/${piece}.html`), /<span studio-component-marke><\/span>/u);
    assert.match(await read(`components/${piece}/${piece}.component.ts`), /\.\.\/marke\/marke\.component/u);
    assert.match(await read(`components/${piece}/${piece}.css`), new RegExp(`:host\\(\\.${piece}\\)`, 'u'));
    assert.ok(knownIn(product).some(({ id, html }) => id === piece && html.includes('studio-component-marke')));
    const state = await startStateOf(product);
    assert.deepEqual([state.errors, state.sectionRounds, state.page.component.error], [[], [], undefined]);
    assert.deepEqual(state.settled, [{ kind: 'component', targetId: piece, number: 1 }]);
    assert.deepEqual(JSON.parse(await read(`components/${piece}/changes.json`)), { settledAt: { [piece]: 1 } });
  });

  test(`${name}: an alternative shown with its measured places is picked, one that changed since is not`, async (t) => {
    const { product, dir, read } = await opened(t);
    const { sectionRounds } = await startStateOf(product);
    const nested = sectionRounds[0].alternatives.find(({ id }) => id === 'nested');
    const shown = { ...nested, places: { desktop: { top: 40, bottom: 90 } } };
    const drawn = await read(`${dir}/nested.html`);

    await writeFiles(product, { [`${dir}/nested.html`]: `${drawn}<i>Neu</i>` });
    await assert.rejects(pick(product, 'nested', shown), /hat sich seit der Anzeige geändert/u);

    await writeFiles(product, { [`${dir}/nested.html`]: drawn });
    const { picked } = await pick(product, 'nested', shown);
    assert.match(await read(`components/${piece}/${piece}.html`), /<span studio-component-marke><\/span>/u);
    const stored = await Promise.all(picked.written.map((path) => read(path)));
    assert.ok(stored.every((text) => !text.includes('"places"')));
    const settled = await startStateOf(product);
    assert.deepEqual([settled.errors, settled.sectionRounds], [[], []]);
  });

  test(`${name}: a look that a later split cannot read leaves no record, not the old one`, async (t) => {
    const { product, dir, read } = await opened(t);
    const source = await read(`${dir}/nested.component.ts`);
    await writeFiles(product, {
      [`${dir}/nested.component.ts`]: source.replace(/\}\s*$/u, '  public readonly laenge = computed(() => 1);\n}\n'),
    });
    await pick(product, 'nested');
    assert.equal(existsSync(join(product, `components/${piece}/${piece}.split.json`)), false);
  });

  test(`${name}: a round stands for a component the person did not mark`, async (t) => {
    const { product, dir } = await opened(t);
    await writeFiles(product, { [`components/${piece}/changes.json`]: '{}' });
    const state = await startStateOf(product);
    assert.deepEqual(state.errors, []);
    assert.equal(state.sectionRounds.length, 1);
    assert.ok(roundFindingsOf({ state }).every(({ round }) => round === `component:${piece}:1`));
    assert.deepEqual(roundOfPath(`${dir}/nested.html`), {
      kind: 'section',
      pageId: null,
      number: 1,
      variantId: 'nested',
      target: piece,
      after: false,
      component: true,
    });
  });
}

for (const look of LOOKS) {
  const { name, piece, sections } = look;
  const [first] = Object.keys(sections);
  const openedIn = async (t, id) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-picked-look-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    await writeLook(product, look);
    const own = async () =>
      Object.fromEntries(
        await Promise.all(
          ['html', 'css', 'component.ts', 'split.json'].map(async (ending) => [
            ending,
            await readFile(join(product, `components/${piece}/${piece}.${ending}`), 'utf8'),
          ]),
        ),
      );
    const old = await own();
    await adoptOption(product, { step: 'startseite', section: piece, component: true, round: 1, id, pageId: 'start' });
    const later = async (drawn) => {
      await writeLater(product, first, drawn);
      await adoptOption(product, {
        step: 'startseite',
        section: 'new-sections',
        after: true,
        round: 1,
        id: 'a',
        pageId: 'start',
      });
      const { errors, page } = await startStateOf(product);
      assert.deepEqual([errors, page.component.error], [[], undefined]);

      return readFile(join(product, 'elements/dazu/dazu.html'), 'utf8');
    };

    return { product, old, own, later };
  };
  const placesIn = (html) => [...html.matchAll(/ studio-component-([\w-]+)/gu)].map(([, id]) => id);

  test(`${name}: after the pick Studio knows the component in its new look, and a later section takes it`, async (t) => {
    const { product, old, own, later } = await openedIn(t, 'neu');
    const picked = await own();
    const [known] = knownIn(product);
    assert.equal(known.id, piece);
    assert.equal(known.html, picked.html);
    const before = JSON.parse(old['split.json']);
    assert.deepEqual([known.key, known.slots, known.classes], [before.key, before.slots, before.classes]);
    assert.notDeepEqual(known.elementClasses, before.elementClasses);
    const html = await later(newLookOf(look));
    assert.deepEqual(placesIn(html), [piece, piece], html);
    assert.deepEqual(await own(), picked);
  });

  test(`${name}: a later section in the old look stays apart from a component with a new build`, async (t) => {
    const { own, later } = await openedIn(t, 'neu');
    const picked = await own();
    const html = await later(oldLookOf(look));
    assert.ok(!placesIn(html).includes(piece), html);
    assert.deepEqual(await own(), picked);
  });

  test(`${name}: a later section in the old look keeps its colour where the pick changed the colour alone`, async (t) => {
    const { product, later } = await openedIn(t, 'farbe');
    const html = await later(oldLookOf(look));
    const [id] = placesIn(html);
    const read = (ending) => readFile(join(product, `components/${id}/${id}.${ending}`), 'utf8');
    const [component, source] = await Promise.all([read('html'), read('component.ts')]);
    const places = html.match(new RegExp(`<\\w+ studio-component-${id}[^>]*>`, 'gu'));
    for (const place of places) {
      const inputs = [...place.matchAll(/ (\[?[\w-]+\]?)="([^"]*)"/gu)].map(([, name, value]) => [name, value]);
      const shown = `${place}${filledTemplateOf(component, inputs, source)}`;
      assert.match(shown, /rgb\(20_90_160\)/u);
      assert.doesNotMatch(shown, /rgb\(160_40_20\)/u);
    }
  });
}

const ROWS = [
  {
    product: PICKS[0],
    built: 'no class and no word of its own',
    row: '<span class="{{ reihe.wort }}">@if (reihe.wort) {<studio-icon name="mail" class="shrink-0" />} @else {<studio-icon name="phone" class="shrink-0" />}<span>{{ reihe.wort }}</span></span>',
    made: [['baustein-5', 'Baustein 5']],
  },
  {
    product: PICKS[1],
    built: 'a word of its own',
    row: '<span class="{{ reihe.wort }}"><em class="shrink-0">Anrufen</em><b>{{ reihe.wort }}</b><i>heute</i></span>',
    made: [['baustein-7', 'Baustein 7']],
  },
];

for (const { product: one, built, row, made } of ROWS) {
  test(`${one.name}: the pick lifts a repeated piece with ${built} and leaves its name to the names turn`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-component-row-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    const { dir } = await writeComponentPick(product, one);
    const { piece } = one;
    await writeFiles(product, {
      [`${dir}/nested.html`]: `<p>{{ text() }}</p>@for (reihe of reihen(); track $index) {${row}}`,
      [`${dir}/nested.component.ts`]: `export class Reihen {\n  public readonly text = input('');\n  public readonly reihen = input<{ wort: string }[]>([]);\n}\n`,
      [`${dir}/nested.css`]: '',
    });
    const folders = async () => (await readdir(join(product, 'components'))).sort();
    const before = await folders();
    await adoptOption(product, {
      step: 'startseite',
      section: piece,
      component: true,
      round: 1,
      id: 'nested',
      pageId: 'start',
    });
    const added = (await folders()).filter((id) => !before.includes(id));
    const named = await Promise.all(
      added.map(async (id) => [
        id,
        JSON.parse(await readFile(join(product, `components/${id}/${id}.json`), 'utf8')).name,
      ]),
    );
    assert.deepEqual(named, made);
    const { errors, page } = await startStateOf(product);
    assert.deepEqual([errors, page.component.error], [[], undefined]);
  });
}
