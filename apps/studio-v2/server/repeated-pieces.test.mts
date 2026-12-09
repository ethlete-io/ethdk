import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { MergedPart } from './merged-parts.mts';
import { repeatedPiecesOf } from './repeated-pieces.mts';

const componentOf = (template: string, styles: string) =>
  `@Component({ selector: 'et-x', template: \`${template}\`, styles: \`${styles}\` })\nexport class X {}\n`;

const TOPIC = `.topic { font: 400 1.3rem 'Ibm Plex Mono', monospace; color: var(--et-surface-color-subtle-solid); }`;
const CHIP =
  '.chip { padding: 0.2rem 0.8rem; border-radius: 999px; background: var(--et-surface-background-subtle-solid); }';

const withParts = (sources: Record<string, string>, run: (parts: MergedPart[]) => void) => {
  const dir = mkdtempSync(join(tmpdir(), 'repeated-pieces-'));

  try {
    run(
      Object.entries(sources).map(([part, source]) => {
        const file = join(dir, `${part.replace('/', '-')}.ts`);
        writeFileSync(file, source);

        return { part, file, importPath: `@design/${part}`, exports: [] };
      }),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test('a topic chip styled like the one in a merged part is a repeated piece', () => {
  withParts(
    {
      'components/post-card': componentOf(
        '<article><span class="title">{{ t }}</span><span class="topic">{{ topic }}</span></article>',
        `.title { font-weight: 600; } .date, ${TOPIC}`,
      ),
    },
    (parts) => {
      const source = componentOf(
        '<header><h1 class="title">{{ t }}</h1><span class="topic">CSS</span></header>',
        `.title { font-weight: 700; font-size: 4rem; } ${TOPIC}`,
      );

      assert.deepEqual(repeatedPiecesOf(source, parts), [
        { name: 'topic', part: 'components/post-card', partName: 'post-card' },
      ]);
    },
  );
});

test('a renamed copy counts from three equal declarations, a shared generic class with other styles does not', () => {
  withParts(
    {
      'components/post-teaser': componentOf(
        '<a class="chip">x</a><b class="meta">y</b>',
        `${CHIP} .meta { color: red; gap: 1rem; }`,
      ),
    },
    (parts) => {
      const renamed = componentOf('<a class="tag-pill">x</a>', CHIP.replace('.chip', '.tag-pill'));
      const generic = componentOf('<b class="meta">y</b>', '.meta { color: blue; gap: 1rem; }');

      assert.deepEqual(repeatedPiecesOf(renamed, parts), [
        { name: 'tag-pill', part: 'components/post-teaser', partName: 'post-teaser' },
      ]);
      assert.deepEqual(repeatedPiecesOf(generic, parts), []);
    },
  );
});

test('a class named like the merged part, or styled but not used, is no hint', () => {
  withParts({ 'elements/chip': componentOf('<a class="chip">x</a>', CHIP) }, (parts) => {
    assert.deepEqual(repeatedPiecesOf(componentOf('<a class="chip">x</a>', CHIP), parts), []);
    assert.deepEqual(repeatedPiecesOf(componentOf('<a>x</a>', CHIP), parts), []);
  });
});

test("a board's layout classes beside a piece are no hint", () => {
  const board = `@Component({ selector: 'et-x-board', template: '<div class="grid"><span class="cap">a</span></div>', styles: '.grid { display: grid; gap: 1rem; } .cap { font-size: 1rem; color: gray; }' })\nexport default class Board {}\n`;

  withParts({ 'elements/tag': componentOf('<a class="tag">x</a>', CHIP) + board }, (parts) => {
    assert.deepEqual(repeatedPiecesOf(componentOf('<a class="y">x</a>', '.y { color: red; }') + board, parts), []);
  });
});
