import assert from 'node:assert/strict';
import { test } from 'node:test';
import { galleryBoardsOf } from './gallery-board.mts';

const PIECE = `@Component({ selector: 'et-blog-tag', template: '<a>#tag</a>' })
export class Tag {}
`;

const boardOf = (template: string) => `${PIECE}
@Component({ selector: 'et-blog-tag-board', template: \`${template}\`, imports: [Tag] })
export default class DirectionComponent {}
export const switches = { state: ['default', 'hover'], selected: [false, true] } as const;
`;

test('a board that draws the piece beside a row of all its states is a gallery', () => {
  const source = boardOf(`
    <div class="main"><et-blog-tag [state]="state()" [selected]="selected()" /></div>
    <div class="grid">
      @for (s of states; track s) {
        <et-blog-tag [state]="s" [selected]="selected()" />
      }
    </div>`);

  assert.deepEqual(galleryBoardsOf(source, ['state', 'selected']), [
    { tag: 'et-blog-tag', count: 2, inputs: ['state'] },
  ]);
});

test('a lone copy in a loop over states counts, copies that differ only in content do not', () => {
  const loop = boardOf('@for (s of states; track s) { <et-blog-tag [state]="s" /> }');
  const content = boardOf('<et-blog-tag /><et-blog-tag title="Zweiter Text" [state]="state()" />');

  assert.deepEqual(galleryBoardsOf(loop, ['state']), [{ tag: 'et-blog-tag', count: 1, inputs: ['state'] }]);
  assert.deepEqual(galleryBoardsOf(content, ['state']), []);
});
