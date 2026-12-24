import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { splitPixelsOf } from './fixtures/split-pixels.mjs';
import { splitComponentFilesOf } from './split-components.mjs';
import { renamedSplitOf } from './split-rename.mjs';

const PAGES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'split-pages');
/** A whole and good answer per page: the name of a Baustein first, then those of its inputs. */
const NAMES = {
  'kaffee-shop': {
    'elements/auftakt': ['Begrüßung'],
    'components/karte': [
      'Kaffeesorte',
      {
        bezeichnung: 'Alternativtext',
        bezeichnung2: 'Sorte',
        titel: 'Preis',
        text: 'Mahlgrad',
        beiclick: 'in den Korb',
      },
    ],
    'components/fuss': ['Ladeninfo', { wert: 'Überschrift', text: 'Angabe', mitzusatz: 'mit Öffnungszeiten' }],
    'components/flex': ['Hauptmenü'],
    'components/flex-2': [
      'Suche und Korb',
      { beiclick: 'Suche öffnen', wert: 'Korb gefüllt', zaehler: 'Anzahl', mdhidden: 'Summe' },
    ],
    'components/mehr': [
      'Preis und Mahlgrad',
      {
        text: 'Höchstpreis',
        valuewert: 'Höchstpreis in Cent',
        beiinput: 'Höchstpreis merken',
        beichange: 'ganze Bohne wählen',
        beichange2: 'gemahlen wählen',
      },
    ],
  },
  lagerleitstand: {
    'components/tbody': [
      'Auftragszeile',
      {
        beiclick: 'Auftrag öffnen',
        nr: 'Nummer',
        zustand: 'Lage',
        'zustand.spaet': 'verspätet',
        'zustand.arbeit': 'in Arbeit',
      },
    ],
    'components/nav': ['Menüpunkt', { bedingung: 'hat Hinweis', marker: 'Hinweis' }],
    'components/kennzahl': ['Tageswert', { text: 'Bezeichnung', titel: 'Zahl' }],
    'components/table': ['Spaltentitel'],
  },
  sportverein: {
    'components/tbody': ['Tabellenplatz', { wert: 'Platz', titel: 'Punkte' }],
    'components/spiel': ['Spieltermin'],
    'components/gruppe': ['Trainingsgruppe', { bezeichnung: 'Gruppe' }],
    'components/anzeige': ['Nächstes Spiel', { gegner: 'Heim', wert: 'Gast' }],
    'components/platz-kachel': ['Eigener Platz', { titel: 'Platz', wert: 'Punkte' }],
  },
  tischlerei: {
    'components/werk': ['Gebautes Stück', { titel: 'Alternativtext', titel2: 'Titel' }],
    'components/angebot': [
      'Leistung',
      { bezeichnung: 'Leistung', ab: 'Preis ab', wert: 'gewählt', beiclick: 'anfragen' },
    ],
    'components/frage': ['Häufige Frage', { text: 'Frage', text2: 'Antwort' }],
    'components/flex': ['Menüpunkt'],
    'components/flex-2': [
      'Hauptmenü',
      {
        nullwert: 'Arbeiten aktiv',
        beiclick: 'zu den Arbeiten',
        nullwert2: 'Leistungen aktiv',
        beiclick2: 'zu den Leistungen',
        nullwert3: 'Fragen aktiv',
        beiclick3: 'zu den Fragen',
        beiclick4: 'zur Anfrage',
      },
    ],
    'components/flex-2-2': ['Art der Arbeit'],
    'components/werkraster': ['Werkauswahl'],
  },
};
/** The areas of each page that the agent marks as components: how the tag starts and the name it gives. */
const AREAS = {
  'kaffee-shop': [
    ['<nav', 'Flex'],
    ['<div class="flex items-center gap-3', 'Flex 2'],
    ['<details', 'Mehr'],
  ],
  lagerleitstand: [['<thead', 'Table']],
  sportverein: [
    ['<div class="anzeige', 'Anzeige'],
    ['<div class="platz-kachel', 'Platz Kachel'],
  ],
  tischlerei: [
    ['<nav', 'Flex'],
    ['<div class="flex flex-wrap items-end', 'Flex 2'],
    ['<div class="werkraster', 'Werkraster'],
  ],
};
const markedOf = (id, html) =>
  AREAS[id].reduce((out, [start, name]) => {
    assert.ok(out.includes(start), `${id}: ${start}`);

    return out.replace(start, start.replace(/^<[\w-]+/u, `$& data-component="${name}"`));
  }, html);
const fullOf = (id) =>
  Object.fromEntries(
    Object.entries(NAMES[id]).flatMap(([key, [name, inputs = {}]]) => [
      [key, name],
      ...Object.entries(inputs).map(([input, next]) => [`${key}.${input}`, next]),
    ]),
  );
const WRONG = ['Button', '', 7, null, '???', 'class', { name: 'Name' }, 'x'.repeat(200)];
/** Every second name of the whole answer, with something wrong in place of the others and two keys that name nothing. */
const halfOf = (id) => ({
  ...Object.fromEntries(
    Object.entries(fullOf(id)).map(([key, name], index) => [
      key,
      index % 2 ? WRONG[(index >> 1) % WRONG.length] : name,
    ]),
  ),
  'elements/gibt-es-nicht': 'Name',
  'components/gibt-es-nicht.wert': 'Name',
});
const ANSWERS = { full: fullOf, none: () => ({}), half: halfOf };

test('a split with the names of an agent draws the same page', { timeout: 600_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-split-names-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const base = join(checkedInCase, '.ethlete/design/tomflix');
  const pages = [];
  for (const id of Object.keys(NAMES)) {
    const product = join(dir, id);
    await cp(join(PAGES, id), product, { recursive: true });
    await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
    await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
    const html = join(product, 'pages/start/layouts-round-1/seite.html');
    const read = (type) => readFile(html.replace(/html$/u, type), 'utf8');
    const { files } = splitComponentFilesOf({
      html: markedOf(id, await read('html')),
      css: await read('css'),
      source: await read('component.ts'),
    });
    for (const [kind, answerOf] of Object.entries(ANSWERS)) {
      const names = answerOf(id);
      const result = renamedSplitOf(files, { names });
      if (kind === 'none') assert.equal(result.files, files);
      else assert.notDeepEqual(result.files, files);
      if (kind === 'full') {
        assert.deepEqual(result.skipped, [], id);
        assert.deepEqual(Object.keys(result.renamed).sort(), Object.keys(names).sort(), id);
      }
      if (kind === 'half') assert.ok(result.skipped.length > 2 && Object.keys(result.renamed).length > 1, id);
      pages.push({ id: `${id}-${kind}`, html, product, files: result.files });
    }
  }
  const done = [];
  for await (const { id, error, devices } of splitPixelsOf(pages, { change: (_, page) => page.files })) {
    assert.equal(error, undefined, id);
    for (const device of ['desktop', 'phone']) {
      const { pixels, height, pictures, parts } = devices[device];
      t.diagnostic(`${id} ${device}: ${pixels} px at a height of ${height}`);
      assert.equal(pixels, 0, `${id} ${device}`);
      assert.deepEqual(pictures[1], pictures[0], id);
      assert.equal(parts[1], parts[0], id);
    }
    done.push(id);
  }
  assert.deepEqual(
    done,
    pages.map(({ id }) => id),
  );
});
