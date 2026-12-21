import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
