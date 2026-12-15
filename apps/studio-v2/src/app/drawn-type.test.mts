import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawnTypeOf } from './drawn-type.mts';

const component = () =>
  class {
    static ɵcmp = {};
  };
const ENTRY = '/p/.ethlete/design/tomflix/sketches/foundations-farben-zweit/c/direction.component.ts';

test('a direction that exports its board only by name names the missing default export, not NG0919', () => {
  const module = { colorThemes: [], surfaceThemes: [], ColorsBoard: component() };

  assert.throws(
    () => drawnTypeOf(module, ENTRY),
    /^Error: direction\.component\.ts hat keinen export default einer Komponente.*exportierte Komponenten: ColorsBoard/u,
  );
});

test('a default export that is no component is refused like a missing one', () => {
  assert.throws(() => drawnTypeOf({ default: { rows: [] } }, ENTRY), /hat keinen export default einer Komponente/u);
});

test('the default component is drawn, a named piece wins when it is a component', () => {
  const board = component();
  const piece = component();

  assert.equal(drawnTypeOf({ default: board, Piece: piece }, ENTRY), board);
  assert.equal(drawnTypeOf({ default: board, Piece: piece }, ENTRY, 'Piece'), piece);
  assert.equal(drawnTypeOf({ default: board, themes: {} }, ENTRY, 'themes'), board);
});
