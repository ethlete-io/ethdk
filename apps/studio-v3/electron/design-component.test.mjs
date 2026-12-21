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
import { designClassOf, scaffoldDesignComponent, templateImportsOf } from './design-component.mjs';

const NAMES = ['produkt-a', 'start', 'layouts-round-1', 'variante-a'];

const variantDir = (t, html) => {
  const dir = mkdtempSync(join(tmpdir(), 'design-component-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'page.component.html'), html);
  writeFileSync(join(dir, 'page.component.css'), ':host { display: block; }\n');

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
  const first = scaffoldDesignComponent(dir, NAMES);
  assert.equal(first.written, true);
  const file = join(dir, 'page.component.ts');
  const created = readFileSync(file, 'utf8');
  assert.match(created, /^import \{ Component \} from '@angular\/core';/u);
  assert.match(created, /export class DesignProduktAStartLayoutsRound1VarianteA \{\}\n$/u);
  assert.doesNotMatch(created, /schemas|CUSTOM_ELEMENTS_SCHEMA/u);

  const body = `{
  protected readonly count = signal(0);
  private readonly host = inject(ElementRef);
}
`;
  writeFileSync(file, `import { Component } from '@angular/core';\n\nexport class OldName ${body}`);
  writeFileSync(join(dir, 'page.component.html'), '<button et-button data-section="a">{{ count() }}</button>');
  const second = scaffoldDesignComponent(dir, NAMES);
  assert.equal(second.written, true);
  const next = readFileSync(file, 'utf8');
  assert.ok(next.endsWith(`export class DesignProduktAStartLayoutsRound1VarianteA ${body}`), next);
  assert.match(next, /^import \{ Component, signal, inject, ElementRef \} from '@angular\/core';/u);
  assert.match(next, /import \{ BUTTON_IMPORTS \} from '@ethlete\/components';/u);
  assert.match(next, /imports: \[BUTTON_IMPORTS\],/u);

  const before = statSync(file).mtimeMs;
  const third = scaffoldDesignComponent(dir, NAMES);
  assert.equal(third.written, false, 'an unchanged head is not written again');
  assert.equal(statSync(file).mtimeMs, before);
});

test('a template parse error leaves the source untouched', (t) => {
  const dir = variantDir(t, '<div>{{ </div');
  const read = scaffoldDesignComponent(dir, NAMES);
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
    const read = scaffoldDesignComponent(dir, NAMES);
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
  const read = scaffoldDesignComponent(dir, NAMES);
  assert.match(read.error, /keine Klasse/u);
  assert.equal(read.written, false);
  assert.equal(readFileSync(file, 'utf8'), broken);
});

test('a symlinked variant folder or TS file is never followed or written', (t) => {
  const outside = mkdtempSync(join(tmpdir(), 'design-outside-'));
  const root = mkdtempSync(join(tmpdir(), 'design-root-'));
  t.after(() => {
    rmSync(outside, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  });
  writeFileSync(join(outside, 'page.component.html'), '<p data-section="a">x</p>');
  writeFileSync(join(outside, 'secret.ts'), 'untouched');
  symlinkSync(outside, join(root, 'linked'));
  const linked = scaffoldDesignComponent(join(root, 'linked'), NAMES, { root });
  assert.ok(linked.error);
  assert.equal(readdirSync(outside).includes('page.component.ts'), false);

  const real = join(root, 'real');
  mkdirSync(real);
  writeFileSync(join(real, 'page.component.html'), '<p data-section="a">x</p>');
  symlinkSync(join(outside, 'secret.ts'), join(real, 'page.component.ts'));
  const file = scaffoldDesignComponent(real, NAMES, { root });
  assert.match(file.error, /Symlink/u);
  assert.equal(readFileSync(join(outside, 'secret.ts'), 'utf8'), 'untouched');
});

test('a template that vanished after the existence check is an error, not a throw', (t) => {
  const dir = variantDir(t, '<p>x</p>');
  rmSync(join(dir, 'page.component.html'));
  const read = scaffoldDesignComponent(dir, NAMES);
  assert.match(read.error, /fehlt/u);
  assert.equal(read.written, false);
});
