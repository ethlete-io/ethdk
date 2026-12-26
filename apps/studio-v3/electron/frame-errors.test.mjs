import '@angular/compiler';
import {
  ApplicationRef,
  Component,
  createComponent,
  Injector,
  NgZone,
  provideZonelessChangeDetection,
  ɵɵreplaceMetadata as replaceMetadata,
} from '@angular/core';
import * as core from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { provideFrameErrors } from '../src/canvas/frame-errors.ts';

const { window } = new JSDOM('<!doctype html><body></body>');
Object.assign(globalThis, { window, document: window.document, Node: window.Node });

after(() => window.close());

const componentOf = (options, type) => Component({ encapsulation: 2, ...options })(type) ?? type;

const partOf = (template) => componentOf({ selector: 'x-part', template, inputs: ['nr'] }, class Part {});

const framesOf = async (t, values) => {
  const app = await createApplication({ providers: [provideZonelessChangeDetection()] });
  t.after(() => app.destroy());
  const part = partOf('Teil {{ nr }}');
  const failed = [];
  const frames = values.map((value, index) => {
    const type = componentOf(
      { selector: `x-frame-${index}`, template: `<x-part [nr]="${value}" />`, imports: [part] },
      class {},
    );
    const zone = app.injector.get(NgZone);
    const ref = createComponent(type, {
      environmentInjector: app.injector,
      elementInjector: Injector.create({
        providers: provideFrameErrors(zone, (error) => failed.push([index, error.message])),
        parent: app.injector,
      }),
    });
    ref.changeDetectorRef.detectChanges();
    app.injector.get(ApplicationRef).attachView(ref.hostView);

    return ref;
  });
  const update = (template) => {
    const next = partOf(template);
    replaceMetadata(
      part,
      (type) => Object.defineProperty(type, 'ɵcmp', { value: next.ɵcmp, configurable: true, writable: true }),
      [core],
      [],
      null,
      null,
    );
  };

  return { failed, update, textsOf: () => frames.map(({ location }) => location.nativeElement.textContent) };
};

test('an update that throws in one of the frames that place a component fails that frame only', async (t) => {
  const { failed, update, textsOf } = await framesOf(t, ['1', 'null', '3']);
  assert.deepEqual(textsOf(), ['Teil 1', 'Teil ', 'Teil 3']);
  update('Neu {{ nr.toFixed(0) }}');
  assert.deepEqual(
    failed.map(([index]) => index),
    [1],
  );
  assert.match(failed[0][1], /toFixed/u);
  assert.equal(textsOf()[0], 'Neu 1');
  assert.equal(textsOf()[2], 'Neu 3');
});

test('an error in every frame reaches every frame', async (t) => {
  const { failed, update } = await framesOf(t, ['null', 'null']);
  update('{{ nr.toFixed(0) }}');
  assert.deepEqual(
    failed.map(([index]) => index),
    [0, 1],
  );
});
