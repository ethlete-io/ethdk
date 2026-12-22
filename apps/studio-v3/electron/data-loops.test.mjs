import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { designTemplateTransform } from '../design-source-fence.mts';
import { dataSetOf, dataSetsOf } from './data-sets.mjs';
import { freeDesignFilesOf, scaffoldDesignComponent } from './design-component.mjs';
import { imagesOf } from './images.mjs';
import { freePageErrorsOf } from './page.mjs';
import { usedByOf } from './parts.mjs';
import { sdkRowTemplates } from './sdk-hosts.mjs';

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

const TWO_ROWS = { 'offene-auftraege': [...SET.rows, { titel: 'Zaun', bild: 'zaun' }] };
const PICTURE =
  '<section data-section="liste"><ul>@for (one of offeneAuftraege(); track $index) {<li><et-card>{{ one.titel }}</et-card><studio-media kind="image" [asset]="one.bild" [label]="one.titel" purpose="Foto" aspect="4:3" /></li>} @empty {<li>Keine</li>}</ul></section>';

test('a picture bound to the row is allowed and listed once per row with its label', () => {
  assert.deepEqual(freePageErrorsOf(PICTURE), []);
  const found = imagesOf([{ id: 'start', name: 'Start', page: { free: { html: PICTURE } } }], {}, TWO_ROWS);
  assert.deepEqual(
    found.map(({ id, label, aspect }) => [id, label, aspect]),
    [
      ['dach', 'Dach', '4:3'],
      ['zaun', 'Zaun', '4:3'],
    ],
  );
});

test('a part inside a loop counts once per row', () => {
  const html = PICTURE.replace(
    '<et-card>{{ one.titel }}</et-card>',
    '<studio-part ref="karte">{{ one.titel }}</studio-part>',
  );
  assert.equal(usedByOf({ free: { html } }, 'karte', TWO_ROWS).length, 2);
});

const SLIDES =
  '<section data-section="liste"><et-carousel><ng-template [etCarouselSlide]="offeneAuftraege()" let-one let-nr="index"><article>{{ nr }} {{ one.titel }}<et-card>x</et-card><studio-media kind="image" [asset]="one.bild" [label]="one.titel" purpose="Foto" aspect="4:3" /></article></ng-template></et-carousel></section>';

test('the SDK templates that take rows come from the SDK, with every name a row has', () => {
  assert.deepEqual(
    sdkRowTemplates().map(({ name, input, items }) => [name, input, [...items]]),
    [
      ['CarouselSlideDirective', 'etCarouselSlide', ['', '$implicit', 'slide']],
      ['SelectOptionTemplateDirective', 'options', ['', '$implicit']],
    ],
  );
});

test('the rows an SDK template gives out by let- are a loop over the set', (t) => {
  const sets = { 'offene-auftraege': dataSetOf(JSON.stringify(SET), 'offene-auftraege') };
  const errorsOf = (html) => {
    const errors = [];
    const [{ uses }] = dataSetsOf([{ id: 'start', name: 'Start', page: { free: { html } } }], sets, errors);
    assert.equal(uses.length, 1);

    return errors;
  };
  for (const html of [
    SLIDES,
    SLIDES.replace('let-one', 'let-one="slide"'),
    SLIDES.replace(
      '<ng-template [etCarouselSlide]="offeneAuftraege()" let-one let-nr="index"><article>',
      '<article *etCarouselSlide="offeneAuftraege(); let one; let nr = index">',
    ).replace('</ng-template>', ''),
  ]) {
    assert.deepEqual(errorsOf(html), []);
    assert.match(errorsOf(html.replace('{{ one.titel }}', '{{ one.preis }}'))[0] ?? '', /"preis"/u);
    const { file } = productWith(t, html);
    assert.match(designTemplateTransform(html, file), /<article[^>]* data-set="offene-auftraege"/u);
    const pages = [{ id: 'start', name: 'Start', page: { free: { html } } }];
    assert.deepEqual(
      imagesOf(pages, {}, TWO_ROWS).map(({ id, label }) => [id, label]),
      [
        ['dach', 'Dach'],
        ['zaun', 'Zaun'],
      ],
    );
    const withPart = html.replace('<et-card>x</et-card>', '<studio-part ref="karte">x</studio-part>');
    assert.equal(usedByOf({ free: { html: withPart } }, 'karte', TWO_ROWS).length, 2);
  }
});

test('a page that only hands its set on to a section keeps the member', (t) => {
  const { scaffold } = productWith(t, LOOP);
  const member = /offeneAuftraege = injectStudioRows\('offene-auftraege'\)/u;
  assert.match(scaffold(LOOP), member);
  assert.match(scaffold('<section studio-element-liste [offeneAuftraegeIn]="offeneAuftraege"></section>'), member);
  assert.doesNotMatch(scaffold('@let offeneAuftraege = 3;<p [title]="offeneAuftraege">x</p>'), member);
  assert.doesNotMatch(scaffold('<input #offeneAuftraege /><p [title]="offeneAuftraege.value">x</p>'), member);
});

test('a loop over a member without a data set is refused unless the class or the template declares it', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'data-loops-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const files = freeDesignFilesOf('page');
  const errorOf = (html, source = null) => {
    writeFileSync(join(root, files.template), html);
    if (source) writeFileSync(join(root, files.source), source);

    return scaffoldDesignComponent(root, ['werkstatt', 'start'], { root, files }).error;
  };
  const html = '@for (one of alteTermine(); track $index) {<p>{{ one.titel }}</p>}';
  assert.match(errorOf(html), /"alteTermine\(\)".*data\/alte-termine\.json/u);
  assert.match(
    errorOf('<et-carousel><ng-template [etCarouselSlide]="alteTermine()" let-one>x</ng-template></et-carousel>'),
    /"alteTermine\(\)"/u,
  );
  assert.equal(errorOf(`@let alteTermine = quelle;${html}`), undefined);
  assert.equal(errorOf(html, 'export class DesignWerkstattStartPage {\n  alteTermine = signal([]);\n}\n'), undefined);
});
