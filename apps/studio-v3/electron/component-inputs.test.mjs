import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { splitPartsIn } from './bausteine.mjs';
import { dataSetIdsIn } from './data-loops.mjs';
import { productWatchOf } from './product-watch.mjs';
import { splitOf } from './split-start-page.mjs';

const fixtureOf = (t, id) => {
  const product = mkdtempSync(join(import.meta.dirname, '.component-inputs-'));
  t.after(() => rmSync(product, { force: true, recursive: true }));
  const fixture = join(import.meta.dirname, 'fixtures', 'split-pages', id);
  const base = join(fixture, 'pages/start/layouts-round-1/seite');
  const [html, css, source] = ['html', 'css', 'component.ts'].map((ext) => readFileSync(`${base}.${ext}`, 'utf8'));
  const { files } = splitOf({ html, css, source }, { sets: dataSetIdsIn(fixture) });
  const piece = (attributes = '') => `<div studio-component-probe ${attributes}></div>`;
  for (const [file, text] of Object.entries({
    ...files,
    'components/probe/probe.html': `
      <b>{{ kurzerText() }}</b>
      <img [src]="quelle() | assetUrl" [alt]="kurzerText()" />
      @if (sichtbar()) { <i>{{ zahl() }}</i> }
      @switch (art()) { @case ('ruhig') { <p>Ruhig</p> } @case ('sehr-laut') { <p>Laut</p> } }
      @for (eintrag of eintraege(); track eintrag) { <p>{{ eintrag }}</p> }
      <p>{{ gebunden() }}</p><button (click)="auswahl.emit()">Wählen</button>`,
    'components/probe/probe.component.ts': `type Art = 'ruhig' | 'sehr-laut';
    export class Probe {
      kurzerText = input('');
      sichtbar = input(false);
      art = input<Art>('ruhig');
      quelle = input('');
      zahl = input<number>(3);
      eintraege = input<string[]>([]);
      gebunden = input('');
      auswahl = output<void>();
      objekt = input<{ id: number }>();
    }`,
    'components/probe/probe.split.json': JSON.stringify({
      slots: [
        { name: 'quelle', type: 'text' },
        { name: 'art', type: 'text' },
      ],
    }),
    'components/umschlag/umschlag.html': piece('kurzerText="Innen"'),
  })) {
    const path = join(product, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  const pageOf = (id, markup) => ({
    id,
    name: id,
    page: { sections: [], ...splitPartsIn(product, id, `<section data-section="eins">${markup}</section>`) },
  });
  const pages = [
    pageOf(
      'start',
      piece('kurzerText="A &amp; B" quelle="eins.svg" [sichtbar]="true" [zahl]="-7" [gebunden]="seite()"') +
        piece(`kurzerText="Zweit" [art]="'sehr-laut'" [quelle]="daten.url"`) +
        '<div studio-component-umschlag></div>' +
        files['pages/start/page.html'],
    ),
    pageOf('weiter', piece('kurzerText="Weiter" [sichtbar]="false"')),
  ];

  return { pages, product };
};

const probeOn = (pages, id) =>
  pages.find((page) => page.id === id).page.components.find((component) => component.id === 'probe');

for (const fixture of ['tischlerei', 'lagerleitstand']) {
  test(`${fixture}: split input fields report declared kinds, choices and safe start values`, async (t) => {
    const { pages } = fixtureOf(t, fixture);
    const component = pages[0].page.components.find(({ id }) => id === 'probe');
    assert.ok(component.inputFields?.length);
    const { componentInputsOf } = await import('../src/app/component-inputs.ts');
    const trial = componentInputsOf(probeOn(pages, 'start'));
    const fields = trial.fields.map(({ key, label, kind, choices, editable, startValue }) => [
      key,
      label,
      kind,
      choices,
      editable,
      startValue,
    ]);
    assert.deepEqual(fields, [
      ['kurzerText', 'Kurzer Text', 'text', undefined, true, 'A & B'],
      ['sichtbar', 'Sichtbar', 'flag', undefined, true, true],
      [
        'art',
        'Art',
        'state',
        [
          { value: 'ruhig', label: 'Ruhig' },
          { value: 'sehr-laut', label: 'Sehr laut' },
        ],
        true,
        'ruhig',
      ],
      ['quelle', 'Quelle', 'picture', undefined, true, 'eins.svg'],
      ['zahl', 'Zahl', 'value', undefined, true, -7],
      ['eintraege', 'Eintraege', 'list', undefined, false, undefined],
      ['gebunden', 'Gebunden', 'text', undefined, false, undefined],
      ['auswahl', 'Auswahl', 'event', undefined, false, undefined],
      ['objekt', 'Objekt', 'value', undefined, false, undefined],
    ]);
    const reasonOf = (name) => trial.fields.find(({ key }) => key === name).reason;
    assert.deepEqual([reasonOf('gebunden'), reasonOf('objekt')], ['expression', 'locked']);
    assert.ok(!JSON.stringify(component).includes('seite()'));
    const natural = pages[0].page.components.find(({ id }) => id === (fixture === 'tischlerei' ? 'werk' : 'dichte'));
    assert.ok(natural.inputFields.some(({ kind }) => kind === (fixture === 'tischlerei' ? 'picture' : 'flag')));
  });

  test(`${fixture}: the start event carries the split walk's input data`, async (t) => {
    const { pages, product } = fixtureOf(t, fixture);
    const emitted = [];
    const watch = productWatchOf({
      run: { project: product, generation: 0 },
      emit: (event) => emitted.push(event),
      productFolderOf: () => product,
      stateOf: async () => ({ pageId: 'start', page: pages[0].page, pages }),
    });
    try {
      await watch.watchProduct('chat', 'produkt');
      const message = JSON.parse(JSON.stringify(emitted.find(({ type }) => type === 'start')));
      const { componentInputsOf } = await import('../src/app/component-inputs.ts');
      const trial = componentInputsOf(probeOn(message.pages, 'weiter'));
      assert.equal(trial.fields.find(({ key }) => key === 'kurzerText').startValue, 'Weiter');
    } finally {
      await watch.clear();
    }
  });

  test(`${fixture}: each place keeps its own values, the trial starts with the first sure one`, async (t) => {
    const { pages } = fixtureOf(t, fixture);
    const { componentInputsOf } = await import('../src/app/component-inputs.ts');
    const probe = probeOn(pages, 'start');
    assert.deepEqual(
      probe.inputUses.map(({ component, values }) => [component.at, values.kurzerText.value]),
      [
        [0, 'A & B'],
        [1, 'Zweit'],
        [2, 'Innen'],
      ],
    );
    assert.equal(componentInputsOf(probe).startUse.component.at, 0);
    const [first, ...rest] = probe.inputUses;
    const onPhone = componentInputsOf({ ...probe, inputUses: [{ ...first, only: 'phone' }, ...rest] });
    assert.equal(onPhone.startUse.component.at, 1);
    assert.equal(onPhone.fields.find(({ key }) => key === 'quelle').editable, false);
    assert.deepEqual(componentInputsOf(null), { startUse: null, fields: [] });
  });

  test(`${fixture}: an input bound to an expression starts with the value its place shows`, async (t) => {
    const { pages } = fixtureOf(t, fixture);
    const { componentInputsOf, setInputValue, changedInputValues } = await import('../src/app/component-inputs.ts');
    const probe = probeOn(pages, 'start');
    const shown = { gebunden: { value: 'Von der Seite' }, kurzerText: { value: 'Anders' }, objekt: { value: 'x' } };
    const trial = componentInputsOf(probe, shown);
    const fieldOf = (name) => trial.fields.find(({ key }) => key === name);
    assert.deepEqual([fieldOf('gebunden').editable, fieldOf('gebunden').startValue], [true, 'Von der Seite']);
    assert.equal(fieldOf('kurzerText').startValue, 'Anders');
    assert.equal(fieldOf('objekt').editable, false);
    const changed = setInputValue(trial, { key: 'gebunden', value: 'Probe' });
    assert.deepEqual(changedInputValues(changed), { gebunden: 'Probe' });
    const unfit = componentInputsOf(probe, { gebunden: { value: 7 } });
    assert.equal(unfit.fields.find(({ key }) => key === 'gebunden').editable, false);
  });

  test(`${fixture}: a place behind a block has no sure number`, (t) => {
    const { product } = fixtureOf(t, fixture);
    const probe = '<div studio-component-probe></div>';
    const { components } = splitPartsIn(
      product,
      'start',
      `<section data-section="eins">${probe}@for (one of all; track one) {${probe}}${probe}</section>`,
    );
    const [{ inputUses }] = components;
    assert.deepEqual(
      inputUses.map(({ component }) => component?.at ?? null),
      [0, 1, null],
    );
  });

  test(`${fixture}: a trial sets values without touching its start or accepting invalid values`, async (t) => {
    const { pages } = fixtureOf(t, fixture);
    const { componentInputsOf, setInputValue, inputValuesChanged, changedInputValues } =
      await import('../src/app/component-inputs.ts');
    const start = componentInputsOf(probeOn(pages, 'start'));
    const text = setInputValue(start, { key: 'kurzerText', value: '' });
    const hidden = setInputValue(text, { key: 'sichtbar', value: false });
    const changed = setInputValue(hidden, { key: 'art', value: 'sehr-laut' });
    assert.equal(inputValuesChanged(start), false);
    assert.equal(inputValuesChanged(changed), true);
    assert.deepEqual(changedInputValues(changed), {
      kurzerText: '',
      sichtbar: false,
      art: 'sehr-laut',
    });
    assert.deepEqual(changedInputValues(start), {});
    assert.equal(
      inputValuesChanged(setInputValue(setInputValue(start, { key: 'zahl', value: 0 }), { key: 'zahl', value: -7 })),
      false,
    );
    for (const [key, val] of [
      ['art', 'unbekannt'],
      ['sichtbar', 'false'],
      ['zahl', '7'],
      ['eintraege', 'Code'],
      ['gebunden', 'Code'],
      ['auswahl', 'Code'],
    ]) {
      assert.equal(setInputValue(start, { key, value: val }), start);
    }
  });
}

test('an error of the page that comes during a trial reaches the agent once the trial is over', async () => {
  const { componentInputsOf, errorsBesideTrial, setInputValue } = await import('../src/app/component-inputs.ts');
  const part = {
    inputFields: [{ key: 'name', kind: 'text' }],
    inputUses: [],
  };
  const start = componentInputsOf(part, { name: { value: 'Eins' } });
  const tried = setInputValue(start, { key: 'name', value: 'Zwei' });
  assert.notEqual(tried, start);
  const errors = [{ file: 'components/probe/probe.html', text: 'Riss' }];
  assert.deepEqual(errorsBesideTrial(errors, start), errors);
  assert.deepEqual(errorsBesideTrial(errors, tried), []);
  assert.deepEqual(errorsBesideTrial(errors, setInputValue(tried, { key: 'name', value: 'Eins' })), errors);
  assert.deepEqual(errorsBesideTrial(errors, null), errors);
});

test('the choices of a picture input are written as the page writes its own', async () => {
  const { pictureChoicesOf } = await import('../src/app/component-inputs.ts');
  const images = [
    { id: 'eins', label: 'Eins', file: 'assets/eins.svg' },
    { id: 'zwei', label: 'Zwei', file: 'assets/zwei.svg' },
    { id: 'offen', label: 'Offen', file: null },
  ];
  const valuesOf = (start) => pictureChoicesOf(start, images).map(({ value }) => value);
  assert.deepEqual(valuesOf('assets/eins.svg'), ['assets/eins.svg', 'assets/zwei.svg']);
  assert.deepEqual(valuesOf('eins.svg'), ['eins.svg', 'zwei.svg']);
  assert.deepEqual(valuesOf('zwei'), ['eins', 'zwei', 'offen']);
  assert.deepEqual(valuesOf('fremd.svg'), []);
  assert.deepEqual(valuesOf(undefined), []);
  const labelsOf = (start, file) =>
    pictureChoicesOf(start, [{ id: 'eins', label: '', file }]).map(({ label }) => label);
  assert.deepEqual(labelsOf('eins', null), ['eins']);
  assert.deepEqual(labelsOf('assets/eins.svg', 'assets/eins.svg'), ['eins']);
});
