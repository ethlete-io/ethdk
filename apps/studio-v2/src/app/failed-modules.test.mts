import assert from 'node:assert/strict';
import { test } from 'node:test';
import { designModuleOf, missingModuleNoteOf, missingModulesAfter } from './failed-modules.mts';

const capsule =
  'http://localhost:4570/home/tom/run/hoerbar/.ethlete/design/hoerbar/elements/search-capsule/direction.component.ts';

test('a 404 for a part entry names its @design import', () => {
  const missing = missingModulesAfter(new Set(), [
    { name: capsule, responseStatus: 404 },
    { name: 'http://localhost:4570/@fs/home/tom/run/node_modules/x.js', responseStatus: 404 },
    {
      name: 'http://localhost:4570/home/tom/run/hoerbar/.ethlete/design/hoerbar/pages/home/direction.component.ts',
      responseStatus: 500,
    },
  ]);

  assert.deepEqual([...missing], ['@design/elements/search-capsule']);
  assert.equal(missingModuleNoteOf([...missing]), 'Lädt nicht, fehlt: @design/elements/search-capsule');
});

test('a later load of the module drops it', () => {
  const missing = missingModulesAfter(new Set(['@design/elements/search-capsule']), [
    { name: `${capsule}?t=2`, responseStatus: 200 },
  ]);

  assert.deepEqual([...missing], []);
  assert.equal(missingModuleNoteOf([]), null);
});

test('a design file outside a part entry keeps its path', () => {
  assert.equal(
    designModuleOf('/@fs/p/.ethlete/design/hoerbar/sketches/pages-home/a/header.ts'),
    'hoerbar/sketches/pages-home/a/header.ts',
  );
});
