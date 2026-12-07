import { cpSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR } from './design-config';
import { designSketch } from './sketch-command';
import { designStatus, discardLinesOf } from './status';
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
  const iconButton = join(target, DESIGN_DIR, 'acme-base', 'components', 'icon-button');

  cpSync(join(target, DESIGN_DIR, 'acme-base', 'components', 'button'), iconButton, { recursive: true });
  renameSync(join(iconButton, 'button.ts'), join(iconButton, 'icon-button.ts'));
  renameSync(join(iconButton, 'button.css'), join(iconButton, 'icon-button.css'));
  writeFileSync(
    join(iconButton, 'icon-button.ts'),
    readFileSync(join(iconButton, 'icon-button.ts'), 'utf8').replace('button.css', 'icon-button.css'),
  );
  await cli('new', 'pages/home', '--variants', 'a,b');
  markSketchReady({ checkout: target, sketch: open('pages/home') });
  chooseDirection({ sketch: open('pages/home'), variant: 'a', origin: originOf('designer') });
  if (sub !== 'elements/hero') {
    const name = sub.split('/')[1] ?? '';
    const layer = sub.split('/')[0] ?? '';
    const drawn = join(open('pages/home').dir, 'a', layer, name);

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

  // flow-spec Discard: the note the user reads is German and holds only the reason.
  it('the discard note on the parent is German', async () => {
    const { target, productDir, open } = await withSubSketch('components/capsule');

    discardSketch({ target, sketch: open('components/capsule'), reason: 'use the SDK one' });

    expect(listComments({ productDir, product: 'acme' }).comments.map((note) => note.text)).toEqual([
      'components/capsule wurde verworfen: use the SDK one',
    ]);
  });

  // flow-spec Discard: the parent comment holds only the German reason, without the agent proposal.
  it('the parent comment holds only the German reason, without the agent proposal', async () => {
    const { target, productDir, open } = await withSubSketch('components/capsule');

    discardSketch({ target, sketch: open('components/capsule'), reason: 'use the SDK one' });

    const [note] = listComments({ productDir, product: 'acme' }).comments;

    expect(note?.text).not.toMatch(/Propose|Ohne|Redraw|- components\//u);
  });

  // flow-spec Discard: "Every later agent sees the reason."
  it('a later sketch new on the part shows the earlier discard reason', async () => {
    const { target, open } = await withSubSketch();

    discardSketch({ target, sketch: open('pages/home'), reason: 'the page is not needed' });
    vi.mocked(console.log).mockClear();
    await designSketch({
      target,
      argv: ['new', 'pages/home', '--variants', 'a', '--product', 'acme', '--by', 'claude-opus-5-5'],
      invocation: 'et design',
    });

    expect(vi.mocked(console.log).mock.calls.map(([line]) => String(line))).toContain(
      'earlier discard of pages/home: the page is not needed',
    );
  });

  // flow-spec Discard: "Every later agent sees the reason."
  it('status shows the discard reason to a later agent', async () => {
    const { target, open } = await withSubSketch();

    discardSketch({ target, sketch: open('elements/hero'), reason: 'the hero belongs in the shell' });

    expect(discardLinesOf(target).join('\n')).toContain(
      'DISCARDED acme pages/home: sub-sketch elements/hero - elements/hero was discarded: the hero belongs in the shell',
    );
  });

  it('design status shows the discard reason in a checkout without a git range', async () => {
    const { target, open } = await withSubSketch();

    discardSketch({ target, sketch: open('elements/hero'), reason: 'the hero belongs in the shell' });
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    designStatus({ target, argv: [], invocation: 'et design' });

    expect(log.mock.calls.flat().join('\n')).toContain(
      'DISCARDED acme pages/home: sub-sketch elements/hero - elements/hero was discarded: the hero belongs in the shell',
    );
  });

  // flow-spec Discard, bullet 3: the discard proposal lists the SDK parts so the agent can pick by role.
  it('the discard proposal lists the SDK parts so the agent can pick by role', async () => {
    const capsule = await withSubSketch('components/capsule');

    discardSketch({ target: capsule.target, sketch: capsule.open('components/capsule'), reason: 'use the SDK one' });

    const lines = discardLinesOf(capsule.target).join('\n');

    expect(lines).toContain('Ohne components/capsule weiter');
    expect(lines).toContain('- components/icon-button');
    expect(lines).toContain('- components/button');

    const bare = await withSubSketch();

    discardSketch({ target: bare.target, sketch: bare.open('elements/hero'), reason: 'not needed' });

    expect(discardLinesOf(bare.target).join('\n')).toContain('"Ohne elements/hero weiter"');
  });
});
