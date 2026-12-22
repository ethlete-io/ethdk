import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { designTemplateTransform } from '../design-source-fence.mts';
import { dataSetOf, dataSetsOf } from './data-sets.mjs';
import { freeDesignFilesOf, scaffoldDesignComponent } from './design-component.mjs';

const SET = {
  name: 'Offene Aufträge',
  fields: { titel: 'Titel', bild: 'Bild' },
  images: ['bild'],
  rows: [{ titel: 'Dach', bild: 'dach' }],
};
const LOOP =
  '<section data-section="liste"><ul>@for (one of offeneAuftraege(); track one.titel) {<li>{{ one.titel }}<studio-media kind="image" [asset]="one.bild" /></li>}</ul></section>';

const productWith = (t, html) => {
  const root = mkdtempSync(join(tmpdir(), 'data-loops-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const product = join(root, '.ethlete/design/werkstatt');
  const dir = join(product, 'pages/start');
  mkdirSync(join(product, 'data'), { recursive: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(product, 'data/offene-auftraege.json'), JSON.stringify(SET));
  const scaffold = (next) => {
    writeFileSync(join(dir, 'page.html'), next);
    const files = freeDesignFilesOf('page');
    const result = scaffoldDesignComponent(dir, ['werkstatt', 'start'], { root: product, files });
    assert.equal(result.error, undefined);

    return readFileSync(join(dir, files.source), 'utf8');
  };

  return { file: join(dir, 'page.html'), scaffold, source: scaffold(html) };
};

test('a loop over a data set gets its class member, once, and loses it with the loop', (t) => {
  const { scaffold, source } = productWith(t, LOOP);
  assert.match(source, /import \{[^}]*\binjectStudioRows\b[^}]*\} from 'studio:design';/u);
  assert.match(
    source,
    /class \w+ \{\n {2}protected readonly offeneAuftraege = injectStudioRows\('offene-auftraege'\);\n\}/u,
  );
  assert.doesNotMatch(source, /imports: \[[^\]]*injectStudioRows/u);
  assert.equal(scaffold(LOOP), source);
  assert.doesNotMatch(scaffold('<p>leer</p>'), /injectStudioRows/u);
});

test('the compiled rows carry their data set, the file does not', (t) => {
  const { file } = productWith(t, LOOP);
  assert.match(designTemplateTransform(LOOP, file), /<li[^>]* data-set="offene-auftraege"/u);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /data-set/u);
});

test('a loop counts as a use of its set, a field the set lacks is reported', () => {
  const sets = { 'offene-auftraege': dataSetOf(JSON.stringify(SET), 'offene-auftraege') };
  const pageOf = (html) => [{ id: 'start', name: 'Start', page: { free: { html } } }];
  const errors = [];
  assert.equal(dataSetsOf(pageOf(LOOP), sets, errors)[0].uses.length, 1);
  assert.deepEqual(errors, []);
  dataSetsOf(pageOf(LOOP.replace('{{ one.titel }}', '{{ one.preis }}')), sets, errors);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /"preis"/u);
});
