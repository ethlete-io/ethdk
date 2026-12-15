import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_LABELS, sampleLabelOf } from './axis-rows.mts';
import { folderChangesEntry } from './change-folders.mts';
import { drawnTypeOf } from './drawn-type.mts';
import {
  failureLineOf,
  germanRenderErrorOf,
  hostPartOf,
  loadFailureOf,
  partOfSketch,
  switchLabelOf,
} from './switch-failures.mts';

const title = (name: string) => ({ title: name });

test('a case is named by its label, never by its stringified value', () => {
  const titles = [title('a'), title('b')];
  SAMPLE_LABELS.set(titles, 'alle titles');

  assert.equal(switchLabelOf({ titles }, sampleLabelOf), 'titles=alle titles');
  assert.equal(
    switchLabelOf({ rows: [title('a'), title('b')], size: 'sm' }, sampleLabelOf),
    'rows=2 Einträge, size=sm',
  );
  assert.doesNotMatch(switchLabelOf({ item: title('a') }, sampleLabelOf), /object Object/u);
});

test('a required input without a value is named in German with the part, the input and the remedy', () => {
  const raw = new Error(
    'NG0950: Input "titles" is required but no value is available yet. Find more at https://v22.angular.dev/errors/NG0950',
  );
  const text = germanRenderErrorOf(raw, 'pages/continue-watching');

  assert.match(text, /^pages\/continue-watching: Der Input titles ist Pflicht/u);
  assert.match(text, /sample --part pages\/continue-watching --input titles/u);
  assert.doesNotMatch(text, /NG0950|https?:|Find more/u);
});

test('an input the component does not declare is named in German', () => {
  const raw = new Error(
    "NG0303: Can't set value of the 'titles' input on the 'DirectionComponent' component. Make sure that the 'titles' property is declared as an input.",
  );

  assert.match(germanRenderErrorOf(raw, 'components/card'), /^components\/card: Der Input titles .* kein input\(\)/u);
});

test('another render error keeps its message without the docs link', () => {
  const text = germanRenderErrorOf(
    new Error('NG0100: Expression changed. Find more at https://v22.angular.dev/e'),
    'a/b',
  );

  assert.equal(text, 'a/b: Die Komponente wirft beim Rendern: NG0100: Expression changed.');
});

test('the ready refusal for the Tomflix colours board names the missing default export and how to add it', () => {
  class ColorsBoard {
    static ɵcmp = {};
  }
  const entry = '/.ethlete/design/tomflix/sketches/foundations-farben-zweit/c/direction.component.ts';

  assert.throws(
    () => drawnTypeOf({ ColorsBoard }, entry),
    (error: unknown) => {
      const refusal = loadFailureOf(String(error));

      assert.match(
        refusal,
        /^zeigt statt des Teils einen Fehler: .*direction\.component\.ts hat keinen export default einer Komponente/u,
      );
      assert.match(refusal, /Schreibe export default class … oder export default <Klasse>/u);
      return true;
    },
  );
});

test('a sketch key names its part', () => {
  assert.equal(partOfSketch('pages-continue-watching'), 'pages/continue-watching');
  assert.equal(partOfSketch('components-poster-card'), 'components/poster-card');
});

test('a change outside an inherited SDK view does not re-import it', () => {
  const view = '/p/.ethlete/design/tomflix/.studio-sdk/components/badge.ts';
  const part = '/p/.ethlete/design/tomflix/components/card/direction.component.ts';

  assert.equal(folderChangesEntry('/p/.ethlete/design/tomflix', view), false);
  assert.equal(folderChangesEntry('/p/.ethlete/design/tomflix/.studio-sdk/components', view), true);
  assert.equal(folderChangesEntry('/p/.ethlete/design/tomflix/components/card', part), true);
  assert.equal(folderChangesEntry('/p/.ethlete/design/tomflix', part), true);
});

test('a failed cell names its error in one sentence after the state of the drawing', () => {
  const error = germanRenderErrorOf(
    new Error('NG0950: Input "titles" is required but no value is available yet.\nFind more at https://angular.dev/e'),
    'pages/header',
  );

  assert.equal(
    failureLineOf({ error, renderedRoot: false }),
    'Noch kein guter Stand: pages/header: Der Input titles ist Pflicht, aber kein Fall liefert einen Wert. Verdrahte Beispieldaten (sample --part pages/header --input titles) oder gib ihm einen Standardwert.',
  );
  assert.match(failureLineOf({ error, renderedRoot: true }), /^Zeigt den letzten guten Stand: pages\/header: /u);
});

test('a failed cell without a readable error keeps the generic line, and a long raw error is cut to its first line', () => {
  assert.equal(
    failureLineOf({ error: null, renderedRoot: false }),
    'Noch kein guter Stand, den Fehler bekommt der Designer.',
  );
  assert.equal(
    failureLineOf({
      error: 'TypeError: x is not a function\n    at foo (http://localhost/a.ts:1:2)',
      renderedRoot: true,
    }),
    'Zeigt den letzten guten Stand: TypeError: x is not a function',
  );
});

test('a missing required input of the host names the host part and its direction, a part-own one names the part', () => {
  const failure = new Error('NG0950: Input "titles" is required but no value is available yet.');
  const host = {
    label: 'pages/home b',
    part: 'pages/home',
    ownsInput: (input: string) => input === 'own',
  };

  assert.equal(
    germanRenderErrorOf(failure, 'pages/header', host),
    'pages/home b: Der Input titles ist Pflicht, aber kein Fall liefert einen Wert. Verdrahte Beispieldaten (sample --part pages/home --input titles) oder gib ihm einen Standardwert.',
  );
  assert.match(
    germanRenderErrorOf(new Error('NG0950: Input "own" is required but no value'), 'pages/header', host),
    /^pages\/header: .*sample --part pages\/header --input own\)/u,
  );
});

test('a host entry path names its part and direction', () => {
  assert.deepEqual(hostPartOf('/p/.ethlete/design/tomflix/sketches/pages-home/b/direction.component.ts'), {
    part: 'pages/home',
    direction: 'b',
  });
  assert.deepEqual(hostPartOf('/p/.ethlete/design/tomflix/pages/home/direction.component.ts'), {
    part: 'pages/home',
    direction: null,
  });
});
