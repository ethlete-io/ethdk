import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  designClassOf,
  designSourceOf,
  freeDesignFilesOf,
  scaffoldDesignComponent,
  templateImportsOf,
  writeIfUnchanged,
} from './design-component.mjs';
import { roundFileIdOf } from './page.mjs';

const NAMES = ['produkt-a', 'start', 'layouts-round-1', 'variante-a'];
const PAGE_FILES = freeDesignFilesOf('page');

const variantDir = (t, html) => {
  const dir = mkdtempSync(join(tmpdir(), 'design-component-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'page.html'), html);
  writeFileSync(join(dir, 'page.css'), ':host { display: block; }\n');

  return dir;
};

test('a variant gets a class name and selector of its own', () => {
  assert.deepEqual(designClassOf(NAMES), {
    className: 'DesignProduktAStartLayoutsRound1VarianteA',
    selector: 'studio-design-produkt-a-start-layouts-round-1-variante-a',
  });
  assert.notEqual(designClassOf(NAMES).className, designClassOf([...NAMES.slice(0, 3), 'variante-b']).className);
});

test('SDK imports come from element and attribute selectors, also inside control flow blocks', () => {
  const read = templateImportsOf(`
    <section data-section="kopf">
      @if (open) {
        <button et-button type="button">A</button>
      }
      @for (item of items; track item) {
        <span>{{ item }}</span>
      } @empty {
        <et-unknown-thing />
      }
      <eigenes-element></eigenes-element>
      <ng-container></ng-container>
    </section>
  `);
  assert.ok(read.imports.includes('BUTTON_IMPORTS'), JSON.stringify(read));
  assert.deepEqual(read.unknownElements, ['eigenes-element', 'et-unknown-thing']);
  assert.equal(read.error, undefined);
});

test('a template that does not parse is an error, not a throw', () => {
  const read = templateImportsOf('<div>{{ </div');
  assert.match(read.error, /Unexpected character/u);
});

test('the scaffold writes the head, keeps the agent body on re-scaffold and renames the class', (t) => {
  const dir = variantDir(t, '<p data-section="a">{{ count() }}</p>');
  const first = scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES });
  assert.equal(first.written, true);
  const file = join(dir, 'page.component.ts');
  const created = readFileSync(file, 'utf8');
  assert.match(created, /^import \{ Component \} from '@angular\/core';/u);
  assert.match(created, /export class DesignProduktAStartLayoutsRound1VarianteA \{\}\n$/u);
  assert.doesNotMatch(created, /schemas|CUSTOM_ELEMENTS_SCHEMA/u);

  const body = `{
  protected readonly count = signal(0);
  private readonly host = inject(ElementRef);
  private readonly page = inject(DOCUMENT);
}
`;
  writeFileSync(file, `import { Component } from '@angular/core';\n\nexport class OldName ${body}`);
  writeFileSync(join(dir, 'page.html'), '<button et-button data-section="a">{{ count() }}</button>');
  const second = scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES });
  assert.equal(second.written, true);
  const next = readFileSync(file, 'utf8');
  assert.ok(next.endsWith(`export class DesignProduktAStartLayoutsRound1VarianteA ${body}`), next);
  assert.match(next, /^import \{ Component, signal, inject, ElementRef, DOCUMENT \} from '@angular\/core';/u);
  assert.match(next, /import \{ BUTTON_IMPORTS \} from '@ethlete\/components';/u);
  assert.match(next, /imports: \[BUTTON_IMPORTS\],/u);

  const before = statSync(file).mtimeMs;
  const third = scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES });
  assert.equal(third.written, false, 'an unchanged head is not written again');
  assert.equal(statSync(file).mtimeMs, before);
});

test('a template parse error leaves the source untouched', (t) => {
  const dir = variantDir(t, '<div>{{ </div');
  const read = scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES });
  assert.ok(read.error);
  assert.equal(read.written, false);
});

const classBodyOf = '{\n  protected readonly count = signal(0);\n}\n';

test('the class body survives every valid class declaration form', (t) => {
  const forms = [
    `export\nclass Old ${classBodyOf}`,
    `export   class   Old ${classBodyOf}`,
    `@Component({ selector: 'x', template: '' })\nexport class Old ${classBodyOf}`,
    `export default class Old ${classBodyOf}`,
    `export abstract class Old ${classBodyOf}`,
    `class Old ${classBodyOf}`,
    `/** a class comment */\nexport class Old extends Base<string> ${classBodyOf}`,
  ];
  for (const form of forms) {
    const dir = variantDir(t, '<p data-section="a">{{ count() }}</p>');
    const file = join(dir, 'page.component.ts');
    writeFileSync(file, form);
    const read = scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES });
    assert.equal(read.error, undefined, form);
    const next = readFileSync(file, 'utf8');
    assert.ok(next.includes('protected readonly count = signal(0);'), `${form}\n---\n${next}`);
    assert.match(next, /import \{ Component, signal \} from '@angular\/core';/u);
  }
});

test('a source without a class is a broken variant and stays untouched', (t) => {
  const dir = variantDir(t, '<p data-section="a">x</p>');
  const file = join(dir, 'page.component.ts');
  const broken = 'const nothing = 1;\n';
  writeFileSync(file, broken);
  const read = scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES });
  assert.match(read.error, /keine Klasse/u);
  assert.equal(read.written, false);
  assert.equal(readFileSync(file, 'utf8'), broken);
});

test('a source that is empty while it is being written stays untouched, and the class that follows is kept', (t) => {
  const dir = variantDir(t, '<p data-section="a">x</p>');
  const file = join(dir, 'page.component.ts');
  for (const emptied of ['', '\n']) {
    writeFileSync(file, emptied);
    const read = scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES });
    assert.deepEqual([read.error, read.written, read.isBeingWritten], [undefined, false, true]);
    assert.equal(readFileSync(file, 'utf8'), emptied);
  }
  writeFileSync(file, 'export class Seite {\n  a = 1;\n}\n');
  assert.equal(scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES }).error, undefined);
  assert.match(readFileSync(file, 'utf8'), /a = 1;/u);
});

test('a symlinked variant folder or TS file is never followed or written', (t) => {
  const outside = mkdtempSync(join(tmpdir(), 'design-outside-'));
  const root = mkdtempSync(join(tmpdir(), 'design-root-'));
  t.after(() => {
    rmSync(outside, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  });
  writeFileSync(join(outside, 'page.html'), '<p data-section="a">x</p>');
  writeFileSync(join(outside, 'secret.ts'), 'untouched');
  symlinkSync(outside, join(root, 'linked'));
  const linked = scaffoldDesignComponent(join(root, 'linked'), NAMES, { root, files: PAGE_FILES });
  assert.ok(linked.error);
  assert.equal(readdirSync(outside).includes('page.component.ts'), false);

  const real = join(root, 'real');
  mkdirSync(real);
  writeFileSync(join(real, 'page.html'), '<p data-section="a">x</p>');
  symlinkSync(join(outside, 'secret.ts'), join(real, 'page.component.ts'));
  const file = scaffoldDesignComponent(real, NAMES, { root, files: PAGE_FILES });
  assert.match(file.error, /Symlink/u);
  assert.equal(readFileSync(join(outside, 'secret.ts'), 'utf8'), 'untouched');
});

test('a template that vanished after the existence check is an error, not a throw', (t) => {
  const dir = variantDir(t, '<p>x</p>');
  rmSync(join(dir, 'page.html'));
  const read = scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES });
  assert.match(read.error, /fehlt/u);
  assert.equal(read.written, false);
});

test('the decorated component class is kept, not the first class of the file', (t) => {
  const dir = variantDir(t, '<p data-section="a">x</p>');
  const file = join(dir, 'page.component.ts');
  writeFileSync(
    file,
    `class Helper { marker = 1; }\n\n@Component({ selector: 'x', template: '' })\nexport class Page {\n  protected readonly count = signal(0);\n}\n`,
  );
  const read = scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES });
  assert.equal(read.error, undefined);
  const next = readFileSync(file, 'utf8');
  assert.ok(next.includes('protected readonly count = signal(0);'), next);
  assert.match(next, /export class DesignProduktAStartLayoutsRound1VarianteA \{\n {2}protected readonly count/u);
});

test('an anonymous default class is a valid component class', (t) => {
  const dir = variantDir(t, '<p data-section="a">x</p>');
  const file = join(dir, 'page.component.ts');
  writeFileSync(file, `export default class { count = 1; }\n`);
  const read = scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES });
  assert.equal(read.error, undefined);
  assert.match(readFileSync(file, 'utf8'), /export class DesignProduktAStartLayoutsRound1VarianteA \{ count = 1; \}/u);
});

test('a symlinked template is never followed', (t) => {
  const outside = mkdtempSync(join(tmpdir(), 'design-outside-'));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  const dir = variantDir(t, '<p>x</p>');
  writeFileSync(join(outside, 'page.html'), '<p data-section="a">outside</p>');
  rmSync(join(dir, 'page.html'));
  symlinkSync(join(outside, 'page.html'), join(dir, 'page.html'));
  const read = scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES });
  assert.match(read.error, /Symlink/u);
  assert.equal(readdirSync(dir).includes('page.component.ts'), false);
});

test('a file that changed since it was read is never overwritten', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'design-write-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'page.component.ts');
  writeFileSync(file, 'newer');
  assert.equal(writeIfUnchanged(file, 'older', 'next'), false);
  assert.equal(readFileSync(file, 'utf8'), 'newer');
  assert.equal(writeIfUnchanged(file, 'newer', 'next'), true);
  assert.equal(readFileSync(file, 'utf8'), 'next');
});

test('the scaffold retries on the newer body when the file changes under it', (t) => {
  const dir = variantDir(t, '<p data-section="a">x</p>');
  const file = join(dir, 'page.component.ts');
  writeFileSync(file, `export class Old {\n  a = 1;\n}\n`);
  let raced = false;
  const read = scaffoldDesignComponent(dir, NAMES, {
    files: PAGE_FILES,
    beforeWrite: () => {
      if (raced) return;
      raced = true;
      writeFileSync(file, `export class Old {\n  b = 2;\n}\n`);
    },
  });
  assert.equal(read.error, undefined);
  const next = readFileSync(file, 'utf8');
  assert.ok(next.includes('b = 2;') && !next.includes('a = 1;'), next);
});

test('a free round variant scaffolds <id>.component.ts on its own html and css, which the round never reads as a variant', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'design-component-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'variante-c.html'), '<section data-section="kopf"><button et-button>A</button></section>');
  writeFileSync(join(dir, 'variante-c.css'), '.kopf { padding: 24px; }\n');
  const read = scaffoldDesignComponent(dir, NAMES, { files: freeDesignFilesOf('variante-c') });
  assert.equal(read.written, true, JSON.stringify(read));
  const source = readFileSync(join(dir, 'variante-c.component.ts'), 'utf8');
  assert.match(source, /templateUrl: '\.\/variante-c\.html',\n {2}styleUrl: '\.\/variante-c\.css',/u);
  assert.match(source, /host: \{ 'data-free-body': '' \},\n {2}imports: \[BUTTON_IMPORTS\],/u);
  assert.equal(readdirSync(dir).filter((file) => roundFileIdOf(file) !== null).length, 0);
  assert.equal(roundFileIdOf('variante-c.json'), 'variante-c');
});

test('a free page folder with page.html and no page.css scaffolds no styleUrl, and gets one once page.css appears', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'design-component-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'page.html'), '<section data-section="kopf"><h1>Start</h1></section>');
  const files = PAGE_FILES;
  assert.equal(scaffoldDesignComponent(dir, NAMES, { files }).written, true);
  assert.doesNotMatch(readFileSync(join(dir, 'page.component.ts'), 'utf8'), /styleUrl/u);
  writeFileSync(join(dir, 'page.css'), '.kopf { padding: 24px; }\n');
  assert.equal(scaffoldDesignComponent(dir, NAMES, { files }).written, true);
  assert.match(readFileSync(join(dir, 'page.component.ts'), 'utf8'), /styleUrl: '\.\/page\.css',/u);
});

test('only a Baustein whose page holds state that is no signal is checked with the page around it', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'design-component-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'cart.html'), '<p>{{ 1 }}</p>');
  const files = { template: 'cart.html', style: 'cart.css', source: 'cart.component.ts', free: false };
  const sourceOf = (options) => {
    assert.equal(scaffoldDesignComponent(dir, NAMES, { files, ...options }).error, undefined);

    return readFileSync(join(dir, 'cart.component.ts'), 'utf8');
  };
  assert.doesNotMatch(sourceOf({}), /ChangeDetection/u);
  const selector = 'section[studio-element-cart]';
  assert.doesNotMatch(sourceOf({ selector }), /ChangeDetection/u);
  const source = sourceOf({ selector, isCheckedWithPage: true });
  assert.match(source, /^import \{ ChangeDetectionStrategy, Component \} from '@angular\/core';/u);
  assert.match(source, /changeDetection: ChangeDetectionStrategy\.Eager,/u);
});

test('an import the class body reads stays, one nothing reads goes', () => {
  const options = { className: 'DesignPStart', selector: 'studio-design-p-start', files: freeDesignFilesOf('page') };
  const hand = [
    "import { Component, viewChild, numberAttribute, booleanAttribute } from '@angular/core';",
    "import type { Signal } from '@angular/core';",
    "import { CAROUSEL_IMPORTS, CarouselComponent as Stage, CardComponent } from '@ethlete/components';",
    '',
    'export class DesignPStart {',
    '  stage: Signal<Stage | undefined> = viewChild(Stage);',
    "  count = numberAttribute('3');",
    '}',
    '',
  ].join('\n');
  const next = designSourceOf({ ...options, imports: ['CAROUSEL_IMPORTS'], source: hand });

  assert.match(next, /^import \{ Component, viewChild, numberAttribute, type Signal \} from '@angular\/core';$/mu);
  assert.match(next, /^import \{ CAROUSEL_IMPORTS, CarouselComponent as Stage \} from '@ethlete\/components';$/mu);
  assert.match(next, /imports: \[CAROUSEL_IMPORTS\]/u);
  assert.equal(designSourceOf({ ...options, imports: ['CAROUSEL_IMPORTS'], source: next }), next);
  assert.match(
    designSourceOf({ ...options, imports: [], source: next }),
    /^import \{ CarouselComponent as Stage \} from '@ethlete\/components';$/mu,
  );
});

test('a dialog component beside the page class stays, above it or below it, and the page class stays the page', (t) => {
  const dialog = "@Component({ selector: 'app-frage', template: '<p>Wirklich?</p>' })\nclass Frage {}";
  const page = 'export class Seite { private frage = createOverlayOpener(defineOverlay({ component: Frage })); }';
  const imports =
    "import { Component } from '@angular/core';\nimport { createOverlayOpener, defineOverlay } from '@ethlete/components';";
  for (const parts of [
    [imports, dialog, page],
    [imports, page, dialog],
  ]) {
    const dir = variantDir(t, '<button [etSheetTrigger]="blatt">x</button><ng-template #blatt>y</ng-template>');
    const file = join(dir, 'page.component.ts');
    writeFileSync(file, parts.join('\n'));
    assert.equal(scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES }).error, undefined);
    const next = readFileSync(file, 'utf8');
    assert.ok(next.includes(dialog), next);
    assert.match(next, /export class Design\w+ \{ private frage/u);
    assert.match(next, /import \{ createOverlayOpener, defineOverlay \} from '@ethlete\/components'/u);
    assert.match(next, /imports: \[SheetTriggerDirective\]/u);
    assert.equal(scaffoldDesignComponent(dir, NAMES, { files: PAGE_FILES }).written, false);
  }
});

test('the Studio icon and logo are imported from studio:design, beside a hand import of it that stays', () => {
  const read = templateImportsOf('<header><studio-logo></studio-logo><studio-icon name="home"></studio-icon></header>');
  assert.deepEqual(read.unknownElements, []);
  assert.deepEqual(read.studioImports, ['StudioIconComponent', 'StudioLogoComponent']);

  const names = designClassOf(['p', 'start', 'page']);
  const hand = `import { injectStudioData } from 'studio:design';\n\nexport class ${names.className} {\n  data = injectStudioData();\n}\n`;
  const source = designSourceOf({ files: PAGE_FILES, ...names, ...read, source: hand });
  assert.match(source, /^import \{ StudioIconComponent, StudioLogoComponent \} from 'studio:design';$/mu);
  assert.match(source, /^import \{ injectStudioData \} from 'studio:design';$/mu);

  const again = designSourceOf({ files: PAGE_FILES, ...names, imports: [], source });
  assert.doesNotMatch(again, /StudioIconComponent|StudioLogoComponent/u);
  assert.match(again, /^import \{ injectStudioData \} from 'studio:design';$/mu);
});

const parts = ['angebote', 'korb', 'kasse'];

test('the source holds the parts in one order, wherever the template places them', (t) => {
  const placed = (ids) => ids.map((id) => `<section studio-element-${id}></section>`).join('\n');
  const dir = variantDir(t, placed(parts.slice(0, 2)));
  const bausteine = parts.map((id) => ({
    id,
    attribute: `studio-element-${id}`,
    className: `DesignElement${id}`,
    dir: join(dir, 'elements', id),
  }));
  const draw = (ids) => {
    writeFileSync(join(dir, 'page.html'), placed(ids));
    const { written } = scaffoldDesignComponent(dir, ['laden', 'start'], { files: PAGE_FILES, bausteine });

    return { written, source: readFileSync(join(dir, PAGE_FILES.source), 'utf8') };
  };
  const [one, two, three] = parts;
  const first = draw([one, two]);
  assert.deepEqual(draw([two, one]), { written: false, source: first.source });

  const added = draw([three, two, one]);
  assert.equal(added.written, true);
  assert.equal(draw([one, three, two]).written, false);
  const names = [...parts].sort().map((id) => `DesignElement${id}`);
  assert.ok(added.source.includes(`imports: [${names.join(', ')}]`));

  assert.equal(draw([two, one]).written, true);
  assert.equal(draw([one, two]).source, first.source);
});
