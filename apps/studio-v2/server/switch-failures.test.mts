import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_LABELS, sampleLabelOf } from '../src/app/axis-rows.mts';
import { folderChangesEntry } from '../src/app/change-folders.mts';
import { germanRenderErrorOf, partOfSketch, switchLabelOf } from '../src/app/switch-failures.mts';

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
