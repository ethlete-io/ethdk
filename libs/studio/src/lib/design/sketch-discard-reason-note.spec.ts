import { cpSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR } from './design-config';
import { designSketch } from './sketch-command';
import { discardLinesOf } from './status';
import { listComments } from './system/comments/comment';
import { discardSketch } from './system/sketch/discard-sketch';
import {
  chooseDirection,
  findSketch,
  markSketchReady,
  parseTarget,
  Sketch,
  SketchTarget,
} from './system/sketch/sketch';
import { subSketchProblemOf } from './system/sketch/sub-sketches';
import { originOf } from './system/write-origin';

const withSubSketch = async (sub = 'elements/hero') => {
  const target = mkdtempSync(join(tmpdir(), 'cli-discard-note-'));

  cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });
  writeFileSync(join(target, '.prettierignore'), '*\n');

  const productDir = join(target, DESIGN_DIR, 'acme');
  const open = (key: string) =>
    findSketch({ productDir, product: 'acme', sketch: parseTarget(key) as SketchTarget }) as Sketch;
  const cli = (...argv: string[]) =>
    designSketch({ target, argv: [...argv, '--product', 'acme', '--by', 'claude-opus-5-5'], invocation: 'et design' });

  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await cli('new', 'pages/home', '--variants', 'a,b');
  markSketchReady({ checkout: target, sketch: open('pages/home') });
  chooseDirection({ sketch: open('pages/home'), variant: 'a', origin: originOf('designer') });
  if (sub !== 'elements/hero') {
    const name = sub.split('/')[1] ?? '';
    const drawn = join(open('pages/home').dir, 'a', 'elements', name);

    cpSync(join(productDir, 'elements', 'hero'), drawn, { recursive: true });
    renameSync(join(drawn, 'hero.ts'), join(drawn, `${name}.ts`));
    renameSync(join(drawn, 'hero.css'), join(drawn, `${name}.css`));
    writeFileSync(
      join(drawn, `${name}.ts`),
      readFileSync(join(drawn, `${name}.ts`), 'utf8').replace('hero.css', `${name}.css`),
    );
  }

  await cli(
    'new',
    sub,
    '--variants',
    'a',
    '--for',
    'pages/home',
    ...(sub === 'elements/hero' ? [] : ['--product-only', '--reason', 'a hero look']),
  );

  return { target, productDir, open };
};

describe('the reason of a discarded sub-sketch', () => {
  afterEach(() => vi.restoreAllMocks());

  // flow-spec Discard: "The reason stays as a note on the parent; the parent stops waiting and is redrawn without it."
  it('the discard reason is a note on the parent and the parent no longer waits', async () => {
    const { target, productDir, open } = await withSubSketch();

    expect(subSketchProblemOf(open('pages/home'))).toContain('waits on its open sub-sketch elements/hero');

    discardSketch({ target, sketch: open('elements/hero'), reason: 'the hero belongs in the shell' });

    const parent = open('pages/home');
    const notes = listComments({ productDir, product: 'acme' }).comments;

    expect(subSketchProblemOf(parent)).toBeNull();
    expect(parent.subSketches ?? []).toEqual([]);
    expect(parent.status).toBe('in progress');
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      discarded: 'elements/hero',
      sketch: { target: 'pages/home', variant: 'a', whole: true },
    });
    expect(notes[0]?.text).toContain('the hero belongs in the shell');
  });

  // flow-spec Discard: "Every later agent sees the reason."
  it('status shows the discard reason to a later agent', async () => {
    const { target, open } = await withSubSketch();

    discardSketch({ target, sketch: open('elements/hero'), reason: 'the hero belongs in the shell' });

    expect(discardLinesOf(target).join('\n')).toContain(
      'DISCARDED acme pages/home: sub-sketch elements/hero - elements/hero was discarded: the hero belongs in the shell',
    );
  });

  // flow-spec Discard, bullet 3: the agent proposes the SDK part or "Ohne ... weiter" as the next step.
  it('the discard output carries the SDK proposal', async () => {
    const matched = await withSubSketch('elements/hero-button');

    discardSketch({ target: matched.target, sketch: matched.open('elements/hero-button'), reason: 'use the SDK one' });

    expect(discardLinesOf(matched.target).join('\n')).toContain('embed components/button instead');

    const bare = await withSubSketch();

    discardSketch({ target: bare.target, sketch: bare.open('elements/hero'), reason: 'not needed' });

    expect(discardLinesOf(bare.target).join('\n')).toContain('"Ohne elements/hero weiter"');
  });
});
