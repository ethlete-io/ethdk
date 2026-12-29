import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { fileURLToPath } from 'node:url';

test('a trial reaches the input signals of a component in a production build and gives the values of the page back', async (t) => {
  const source = `
    import '@angular/compiler';
    import { Component, createComponent, Directive, Input, input, isDevMode, provideZonelessChangeDetection, signal } from '@angular/core';
    import { createApplication } from '@angular/platform-browser';
    import { componentTrial } from './component-trial';
    class Inner {
      text = input('');
      size = input(1, { transform: Number });
      rows = input([]);
      must = input.required();
      static propDecorators = Object.fromEntries(
        ['text', 'size', 'rows', 'must'].map((alias) => [
          alias,
          [{ type: Input, args: [{ alias, isSignal: true, required: alias === 'must' }] }],
        ]),
      );
    }
    Component({
      selector: '[inner]',
      template: '{{ text() }}|{{ size() }}|{{ rows().length }}',
    })(Inner);
    class Shade {
      tone = input('leise', { transform: (value) => value });
      static propDecorators = { tone: [{ type: Input, args: [{ alias: 'tone', isSignal: true }] }] };
    }
    Directive({ selector: '[shade]', host: { '[title]': 'tone()' } })(Shade);
    class Part {
      size = input(1, { transform: Number });
      static propDecorators = { size: [{ type: Input, args: [{ alias: 'size', isSignal: true }] }] };
    }
    Component({
      selector: '[part]',
      template: '{{ size() }}',
      hostDirectives: [{ directive: Shade, inputs: ['tone: color'] }],
    })(Part);
    class Outer {
      word = 'Seite';
      list = signal([1, 2]);
    }
    Component({ selector: 'outer-page', template: '<p inner [text]="word" [rows]="list()" [must]="word"></p><i></i><b part color="laut"></b>', imports: [Inner, Part] })(Outer);
    export const run = async (host) => {
      const app = await createApplication({ providers: [provideZonelessChangeDetection()] });
      const ref = createComponent(Outer, { environmentInjector: app.injector, hostElement: host });
      const trial = componentTrial();
      const place = host.querySelector('p');
      const undrawn = trial.show(place);
      app.attachView(ref.hostView);
      app.tick();
      const show = (values, element = place) => {
        const shown = trial.show(element, { values });
        app.tick();
        return { shown, text: place.textContent };
      };
      const results = {
        isDev: isDevMode(),
        undrawn,
        start: show({}),
        tried: show({ text: 'Probe', size: 5, unknown: 'x' }),
        again: show({ text: 'Zweite' }),
        reset: show({}),
        left: (show({ text: 'Probe' }), show({}, null)),
        plain: show({ text: 'Probe' }, host.querySelector('i')).shown,
      };
      const part = host.querySelector('b');
      const showPart = (values) => {
        const shown = trial.show(part, { values, sdk: true });
        app.tick();
        return { shown, text: part.title + part.textContent, isTried: trial.isTriedOn(part) };
      };
      results.sdk = [showPart({}), showPart({ color: 'neu', size: 5 }), showPart({})];
      const withLists = (lists) => {
        trial.show(place, { lists });
        app.tick();
        return place.textContent;
      };
      const kept = withLists({ rows: [0] });
      ref.instance.list.set([]);
      results.lists = [kept, withLists({}), withLists({ rows: [0] }), withLists({ rows: [0] }), withLists({})];
      app.destroy();
      return results;
    };`;
  const { outputFiles } = await build({
    stdin: { contents: source, loader: 'ts', resolveDir: fileURLToPath(new URL('../src/canvas', import.meta.url)) },
    bundle: true,
    minify: true,
    write: false,
    format: 'iife',
    globalName: 'probe',
    define: { ngDevMode: 'false' },
  });
  const { window } = new JSDOM('<outer-page></outer-page>', { runScripts: 'outside-only', pretendToBeVisual: true });
  t.after(() => window.close());
  window.eval(`${outputFiles[0].text};window.probe = probe;`);
  const results = JSON.parse(JSON.stringify(await window.probe.run(window.document.querySelector('outer-page'))));
  const shown = { text: { value: 'Seite' }, must: { value: 'Seite' } };
  const sdk = { size: { value: 1 }, color: { value: 'laut' } };
  assert.deepEqual(results, {
    isDev: false,
    undrawn: null,
    start: { shown, text: 'Seite|1|2' },
    tried: { shown, text: 'Probe|1|2' },
    again: { shown, text: 'Zweite|1|2' },
    reset: { shown, text: 'Seite|1|2' },
    left: { shown: null, text: 'Seite|1|2' },
    plain: null,
    sdk: [
      { shown: sdk, text: 'laut1', isTried: false },
      { shown: sdk, text: 'neu5', isTried: true },
      { shown: sdk, text: 'laut1', isTried: false },
    ],
    lists: ['Seite|1|2', 'Seite|1|0', 'Seite|1|1', 'Seite|1|1', 'Seite|1|0'],
  });
});
