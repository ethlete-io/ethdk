import { setFlagsFromString } from 'v8';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sourceStatesOf } from './source-labels';

describe('sourceStatesOf', () => {
  // V8 compiles regexps unoptimized once a long-running process holds much regexp code; the flag forces that state.
  beforeAll(() => setFlagsFromString('--no-regexp-optimization'));
  afterAll(() => setFlagsFromString('--regexp-optimization'));

  it('reads the states of a source with a multi-MB two-byte inline script', () => {
    const text = `<button class="title-card" aria-pressed="true"></button><script>${'x'.repeat(4_000_000)}€</script>`;

    expect(sourceStatesOf({ files: [{ path: 'katalog.html', text }], name: 'title-card' })).toEqual(['pressed']);
  });
});
