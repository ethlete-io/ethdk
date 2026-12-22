import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sectionContractOf, withDeclarationsOf } from './section-contract.mjs';

const CASES = [
  {
    name: 'shop',
    sectionId: 'suche',
    page: {
      className: 'Seite',
      html: `<section studio-element-suche #feld data-section="suche" [titel]="titel()" platz="Suchen" [(begriff)]="begriff" [hidden]="false" (gewaehlt)="los()" (click)="los()"></section>
<section studio-element-regal data-section="regal">{{ feld.treffer().length }}</section>`,
      source: `export class Seite { titel = signal('Neu'); begriff = signal(''); private readonly suche = viewChild(Suche);
  protected los() { const suche = this.suche(); suche?.leeren(); this.suche()!.fokus(); } }`,
    },
    current: {
      className: 'Suche',
      source: `export class Suche { public titel = input.required<string>(); public platz = input('Suche'); public begriff = model(''); public gewaehlt = output<string>();
  treffer = signal([]); leeren() {} get fokus() { return () => 0; } }`,
      htmls: ['<input id="suchfeld"><b id="nur-hier"></b>'],
    },
    others: { htmls: ['<label for="suchfeld">Suche</label>'], css: ['.regal { color: red; }'] },
    ids: ['suchfeld'],
    inputs: [
      'public titel = input.required<string>();',
      "public begriff = model('');",
      "public platz = input('Suche');",
    ],
    reads: ['treffer', 'leeren', 'fokus'],
    output: 'gewaehlt',
  },
  {
    name: 'club',
    sectionId: 'termine',
    page: {
      className: 'Seite',
      html: `@if (offen()) {<section studio-element-termine #plan data-section="termine" [mannschaft]="wahl()" (abgesagt)="los()"></section>}
<nav data-section="leiste">{{ plan()?.naechster }}</nav>`,
      source: `export class Seite { offen = signal(true); wahl = signal('Damen'); plan = viewChild.required('plan');
  protected los() { const { anzahl: zahl } = this.plan(); return zahl; } }`,
    },
    current: {
      className: 'Termine',
      source: `export class Termine { public auswahl = input('', { alias: 'mannschaft' }); public abgesagt = output(); naechster = 'Sa'; anzahl = 3; }`,
      htmls: ['<ul id="spielplan"></ul>', '<i id="wappen"></i>'],
    },
    others: { htmls: ['<a href="#spielplan">Plan</a>'], css: ['.x { clip-path: url(#wappen); }'] },
    ids: ['spielplan', 'wappen'],
    inputs: ["public auswahl = input('', { alias: 'mannschaft' });"],
    reads: ['naechster', 'anzahl'],
    output: 'abgesagt',
  },
];

const alternativeOf = (html, source) => ({ id: 'a', className: 'A', html, source, htmls: [html] });

for (const { name, inputs, ids, reads, output, ...contract } of CASES) {
  test(`${name}: a copy of the current section keeps the contract`, () => {
    const { className, source, htmls } = contract.current;
    const alternative = { id: 'a', className, source, htmls, html: htmls.join('') };
    assert.deepEqual(sectionContractOf({ ...contract, alternative }), { errors: [], declarations: [] });
  });

  test(`${name}: an empty class gets the bound inputs, every other missing name is one error line`, () => {
    const alternative = alternativeOf('<p (click)="weg($event)">{{ fehlt }}</p>', 'export class A {}');
    const { errors, declarations } = sectionContractOf({ ...contract, alternative });
    assert.deepEqual(declarations, inputs);
    assert.deepEqual(
      errors.map((line) => /"([^"]+)"/u.exec(line)[1]).sort(),
      [...ids, ...reads, output, 'weg', 'fehlt'].sort(),
    );
    assert.ok(errors.every((line) => /^a\.(?:html|component\.ts): /u.test(line)));

    const source = withDeclarationsOf('const eins = 1;\nexport class A { zwei = 2; }', 'A', declarations);
    const again = sectionContractOf({ ...contract, alternative: { ...alternative, source } });
    assert.deepEqual(again.declarations, []);
    assert.match(source, /zwei = 2; \}$/u);
  });
}

test('names the template declares itself are known', () => {
  const html = `@for (zeile of zeilen; track zeile.id; let i = $index) { @let doppelt = i * 2; <input #feld (input)="setze(feld.value, $event)"> {{ zeile.name }} {{ doppelt }} {{ $count }} }
@if (zeilen[0]; as erste) { {{ erste }} } <ng-template let-wert>{{ wert }}{{ this.wert }}</ng-template>`;
  const alternative = alternativeOf(html, 'export class A { constructor(protected zeilen = []) {} setze() {} }');
  const { errors } = sectionContractOf({ page: null, sectionId: 'neu', current: null, alternative, others: null });
  assert.deepEqual(errors, ['a.html: "wert" gibt es weder in der Klasse noch in der Vorlage']);
});

test('a bound name that is no input, an input that needs another file and a required input nobody sets are error lines', () => {
  const [{ page, sectionId, others }] = CASES;
  const current = {
    className: 'Suche',
    htmls: [''],
    source:
      "const LEER = ''; export class Suche { titel = input(LEER); platz = input('', { transform: (wert) => wert.trim() }); begriff = model(''); }",
  };
  const alternative = alternativeOf('', "export class A { begriff = ''; public farbe = input.required<string>(); }");
  const { errors, declarations } = sectionContractOf({ page, sectionId, others, current, alternative });
  assert.deepEqual(declarations, ["platz = input('', { transform: (wert) => wert.trim() });"]);
  assert.equal(errors.length, 3, errors.join('\n'));
  assert.match(
    errors.join('\n'),
    /"titel", der Klasse fehlt dieser input[\s\S]*"begriff" aber kein input[\s\S]*"farbe" ist/u,
  );
});
