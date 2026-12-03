import { describe, expect, it, vi } from 'vitest';
import { loadTypeScript } from '../lazy-typescript';
import { stateNamesOf } from './sketch/part-definition';
import { calledNamesOf, textsOf } from './ts-source';

vi.mock('../lazy-typescript', async () => {
  const { default: ts } = await import('typescript');
  const compiler = { ...ts, createSourceFile: vi.fn(ts.createSourceFile) };

  return { loadTypeScript: () => compiler };
});

describe('sourceFileOf', () => {
  it('parses a part source once for every rule that reads it', () => {
    const source = `
      import { definePart } from '@design-system';
      export default definePart({ note: 'a', states: { rest: () => '<p class="x">y</p>' } });
    `;
    const parses = vi.mocked(loadTypeScript().createSourceFile);

    parses.mockClear();
    textsOf(source);
    calledNamesOf(source);
    stateNamesOf(source);
    stateNamesOf(source);

    expect(parses).toHaveBeenCalledTimes(1);
  });
});
