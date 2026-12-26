import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { freshStepTurnOf, stepFactsOf } from './agent-session.mjs';
import { dataSetIdsIn } from './data-loops.mjs';
import { splitOf } from './split-start-page.mjs';

test('the start page step names each component of the product with its inputs, a foundation step none', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-v3-component-facts-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const write = async (id, files) => {
    await mkdir(join(folder, 'components', id), { recursive: true });
    for (const [end, text] of Object.entries(files))
      await writeFile(join(folder, 'components', id, `${id}.${end}`), text);
  };
  await write('zeile', {
    json: '{ "name": "Zeile", "tag": "li" }',
    html: '<p>{{ titel() }}</p>',
    'component.ts': `export class Zeile {
  public readonly titel = input<string>('');
  public readonly stand = input<'offen' | 'fertig'>();
  public readonly rest = input<unknown>();
  public readonly gewaehlt = output<void>();
}`,
  });
  await write('leer', { json: '{ "name": "Leer" }', html: '' });
  await write('kaputt', { json: '{', html: '' });

  assert.deepEqual(stepFactsOf(folder, 'startseite'), [
    '- Komponente „Leer“ (components/leer/), Attribut studio-component-leer',
    "- Komponente „Zeile“ (components/zeile/), Tag <li studio-component-zeile>, Eingaben titel: string, stand: 'offen' | 'fertig', rest",
  ]);
  assert.deepEqual(stepFactsOf(folder, 'farben'), []);
});

const PLACES = {
  tischlerei: {
    angebot:
      '<li studio-component-angebot>, Eingaben bezeichnung: string | number, text: string | number, ab: string | number, dauer: string | number, wert: boolean',
    flex: '<a studio-component-flex>, Eingaben text',
    frage: '<details studio-component-frage>, Eingaben text, text2',
    knopf: "<button studio-component-knopf>, Eingaben aussehen: 'aussehen-2', text",
    'knopf-2': "<a studio-component-knopf-2>, Eingaben aussehen: 'aussehen-2', text",
    werk: '<figure studio-component-werk>, Eingaben bild: string, titel: string, titel2: string | number, ort: string | number, holz: string | number',
  },
  lagerleitstand: {
    dichte: '<label studio-component-dichte>, Eingaben zustand, checkedwert: string, text',
    kennzahl: "<div studio-component-kennzahl>, Eingaben aussehen: 'aussehen-2', text, titel: string | number",
    nav: '<button studio-component-nav>, Eingaben bezeichnung: string | number, bedingung: boolean, marker: string | number',
    tbody:
      "<tr studio-component-tbody>, Eingaben nr: string | number, kunde: string | number, positionen: string | number, termin: string | number, zustand: 'spaet' | 'arbeit', status: string | number",
  },
};

for (const [id, places] of Object.entries(PLACES))
  test(`${id}: the first message names each component of the cut product once with tag and inputs, before the cut none`, async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-v3-component-facts-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    await cp(join(import.meta.dirname, 'fixtures/split-pages', id), folder, { recursive: true });
    const linesOf = () =>
      freshStepTurnOf(folder, 'startseite', 'Los')
        .split('\n')
        .filter((line) => line.startsWith('- Komponente'));

    assert.deepEqual(linesOf(), []);

    const draft = join(folder, 'pages/start/layouts-round-1/seite');
    const [html, css, source] = await Promise.all(
      ['html', 'css', 'component.ts'].map((end) => readFile(`${draft}.${end}`, 'utf8')),
    );
    const { files } = splitOf({ html, css, source }, { sets: dataSetIdsIn(folder) });
    for (const [path, text] of Object.entries(files)) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), text);
    }

    assert.deepEqual(
      linesOf().map((line) => line.replace(/„[^“]+“/u, '„…“')),
      Object.entries(places).map(([component, place]) => `- Komponente „…“ (components/${component}/), Tag ${place}`),
    );
  });
