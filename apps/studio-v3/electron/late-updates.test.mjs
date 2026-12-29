import '@angular/compiler';
import {
  ApplicationRef,
  Component,
  createComponent,
  NgZone,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import * as core from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { LateUpdates } from '../src/canvas/late-updates.ts';

const { window } = new JSDOM('<!doctype html><body></body>');
Object.assign(globalThis, { window, document: window.document, Node: window.Node });
after(() => window.close());

const componentOf = (options, type) => Component({ encapsulation: 2, ...options })(type) ?? type;

const setup = async (t) => {
  const app = await createApplication({ providers: [provideZonelessChangeDetection()] });
  t.after(() => app.destroy());
  const count = signal(1);
  const partOf = (template, styles = []) =>
    componentOf(
      { selector: 'x-part', template, styles },
      class Part {
        count = count;
      },
    );
  const part = partOf('Teil {{ count() }}');
  const pageOf = (template) => componentOf({ selector: 'x-page', template, imports: [part] }, class {});
  const page = pageOf('a<x-part />b');
  const sight = new Set([0]);
  const frames = new Set();
  const refs = [0, 1, 2].map((index) => {
    const ref = createComponent(page, { environmentInjector: app.injector });
    app.injector.get(ApplicationRef).attachView(ref.hostView);
    frames.add({ view: () => ref.hostView, canWait: () => !sight.has(index) });

    return ref;
  });
  const appRef = app.injector.get(ApplicationRef);
  appRef.tick();
  const late = new LateUpdates(frames);
  const update = (type, next) =>
    app.injector
      .get(NgZone)
      .run(() =>
        late.replace(
          type,
          (own) => Object.defineProperty(own, 'ɵcmp', { value: next.ɵcmp, configurable: true, writable: true }),
          [core],
          [],
          null,
          null,
        ),
      );
  const texts = () => {
    appRef.tick();

    return refs.map(({ location }) => location.nativeElement.textContent);
  };

  return { late, frames: [...frames], sight, count, part, page, partOf, pageOf, update, texts };
};

test('only the frames in sight take an update at once, each other one when it catches up', async (t) => {
  const { late, frames, update, page, pageOf, texts, count } = await setup(t);
  update(page, pageOf('b<x-part />a'));
  assert.deepEqual(texts(), ['bTeil 1a', 'aTeil 1b', 'aTeil 1b']);
  assert.deepEqual(late.waiting(), [frames[1], frames[2]]);
  late.catchUp(frames[1]);
  count.set(2);
  assert.deepEqual(texts(), ['bTeil 2a', 'bTeil 2a', 'aTeil 2b']);
  late.catchUp(frames[2]);
  assert.deepEqual(texts(), ['bTeil 2a', 'bTeil 2a', 'bTeil 2a']);
  assert.deepEqual(late.waiting(), []);
});

test('a frame that missed updates of the page and of a part of it takes the newest of both', async (t) => {
  const { late, frames, sight, update, page, pageOf, part, partOf, texts } = await setup(t);
  sight.clear();
  update(page, pageOf('b<x-part />a'));
  update(part, partOf('Neu'));
  update(page, pageOf('c<x-part />'));
  assert.deepEqual(texts(), ['aTeil 1b', 'aTeil 1b', 'aTeil 1b']);
  for (const frame of frames) late.catchUp(frame);
  assert.deepEqual(texts(), ['cNeu', 'cNeu', 'cNeu']);
  for (const index of [0, 1, 2]) sight.add(index);
  update(part, partOf('Neuer'));
  assert.deepEqual(texts(), ['cNeuer', 'cNeuer', 'cNeuer']);
});

test('a frame that came into sight has every update before the next one', async (t) => {
  const { sight, update, page, pageOf, texts } = await setup(t);
  update(page, pageOf('b<x-part />a'));
  sight.add(1);
  update(page, pageOf('c<x-part />'));
  assert.deepEqual(texts(), ['cTeil 1', 'cTeil 1', 'aTeil 1b']);
});

test('no frame waits when the styles of the component changed', async (t) => {
  const { late, update, part, partOf, texts } = await setup(t);
  update(part, partOf('Neu', ['x-part { color: red }']));
  assert.deepEqual(texts(), ['aNeub', 'aNeub', 'aNeub']);
  assert.deepEqual(late.waiting(), []);
});
