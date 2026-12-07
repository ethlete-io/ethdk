import { acme, output, resetSketchMocks, run, write, PERSON } from './sketch-command.fixtures';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR } from './design-config';
import { renderIssuesOf } from './system/render-check';
import { findSketch, Sketch } from './system/sketch/sketch';

describe('designSketch', { timeout: 120_000 }, () => {
  afterEach(resetSketchMocks);

  describe('merge --variant --allowed-by', { timeout: 120_000 }, () => {
    const PLAN = 'plans/studio/contrast.md Findings decisions';

    const readied = async (variants: string) => {
      const target = acme();
      const lines = output();

      await write(
        target,
        'new',
        'components/button',
        '--override',
        '--reason',
        'own look',
        '--variants',
        variants,
        '--round',
        'R',
        '--note',
        'n',
        '--product',
        'acme',
      );
      expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);

      return { target, lines };
    };

    const sketchDir = (target: string) => join(target, DESIGN_DIR, 'acme/sketches/components-button');

    it("merges the only live variant without a pick and notes the plan in the part's merged.json entry", async () => {
      const { target, lines } = await readied('a');

      expect(
        await write(target, 'merge', 'components/button', '--variant', 'a', '--allowed-by', PLAN, '--product', 'acme'),
      ).toBe(0);
      expect(lines.pop()).toContain('merged components/button variant a into acme');
      expect(existsSync(sketchDir(target))).toBe(false);
      expect(readFileSync(join(target, DESIGN_DIR, 'acme/components/button/button.ts'), 'utf8')).not.toContain(PLAN);
      expect(JSON.parse(readFileSync(join(target, DESIGN_DIR, 'acme/merged.json'), 'utf8'))).toMatchObject({
        'components/button': { decidedBy: `plan: ${PLAN}`, note: `merged without a pick: allowed by ${PLAN}` },
      });
    });

    it('names the parts that embed the merged one and reports only the problem codes the merge brought them', async () => {
      const { target, lines } = await readied('a');
      const issue = (part: string, rule: string) => ({
        rule,
        product: 'acme',
        part,
        state: 'default',
        size: 'm',
        path: 'div',
        detail: 'found',
        sketch: null,
      });

      vi.mocked(renderIssuesOf).mockImplementation(async ({ jobs }) => {
        const parts = jobs.flatMap((job) => job.parts ?? []);
        const merged = !existsSync(sketchDir(target));

        return {
          issues: [
            ...(parts.includes('elements/hero') ? [issue('elements/hero', 'COVERED')] : []),
            ...(merged && parts.includes('pages/home') ? [issue('pages/home', 'CLIPPED')] : []),
          ],
          warnings: [],
          grids: [],
          drawn: [],
        };
      });

      try {
        expect(
          await write(
            target,
            'merge',
            'components/button',
            '--variant',
            'a',
            '--allowed-by',
            PLAN,
            '--product',
            'acme',
          ),
        ).toBe(0);
      } finally {
        vi.mocked(renderIssuesOf).mockImplementation(async () => ({ issues: [], warnings: [], grids: [], drawn: [] }));
      }

      expect(lines).toContain(
        'STALE EMBEDDERS acme: elements/hero, pages/home - they embed a part the merge of components/button changed',
      );
      expect(lines.filter((line) => /^(NEW PROBLEM|EMBEDDER)/u.test(line))).toEqual([
        'NEW PROBLEM pages/home: CLIPPED - since the merge of components/button; design check --part pages/home --product acme shows it',
      ]);
    });

    it("notes the --note reason in merged.json and keeps the part's note", async () => {
      const { target } = await readied('a');
      const buttonFile = join(target, DESIGN_DIR, 'acme/components/button/button.ts');
      const noteLine = /note: .*/u.exec(readFileSync(buttonFile, 'utf8'))?.[0];

      expect(
        await write(
          target,
          'merge',
          'components/button',
          '--variant',
          'a',
          '--allowed-by',
          PLAN,
          '--note',
          'calmer',
          '--product',
          'acme',
        ),
      ).toBe(0);
      expect(/note: .*/u.exec(readFileSync(buttonFile, 'utf8'))?.[0]).toBe(noteLine);
      expect(JSON.parse(readFileSync(join(target, DESIGN_DIR, 'acme/merged.json'), 'utf8'))).toMatchObject({
        'components/button': { note: `merged without a pick: allowed by ${PLAN} - merged: calmer` },
      });
    });

    it('refuses --decided-by on merge and records no role', async () => {
      const { target } = await readied('a,b');
      const file = join(sketchDir(target), 'sketch.json');
      const sketch = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;

      writeFileSync(file, JSON.stringify({ ...sketch, decision: { kind: 'pick', variant: 'a', decidedAt: 'now' } }));
      expect(await write(target, 'merge', 'components/button', '--decided-by', 'human', '--product', 'acme')).toBe(2);
      expect(existsSync(join(target, DESIGN_DIR, 'acme/merged.json'))).toBe(false);
    });

    it('refuses a person name in --mandate on pick before any write', async () => {
      const { target, lines } = await readied('a,b');
      const file = join(sketchDir(target), 'sketch.json');
      const before = readFileSync(file, 'utf8');

      expect(
        await write(
          target,
          'pick',
          'components/button',
          '--variant',
          'b',
          '--mandate',
          `${PERSON} in chat: b`,
          '--product',
          'acme',
        ),
      ).toBe(1);
      expect(lines.pop()).toContain('"human"');
      expect(readFileSync(file, 'utf8')).toBe(before);

      expect(existsSync(join(target, DESIGN_DIR, 'acme/merged.json'))).toBe(false);
    });

    it('writes the --note over the part note with --replace-note', async () => {
      const { target } = await readied('a');
      const args = ['merge', 'components/button', '--variant', 'a', '--allowed-by', PLAN, '--product', 'acme'];

      expect(await write(target, ...args, '--replace-note')).toBe(1);
      expect(await write(target, ...args, '--note', 'Calmer button.', '--replace-note')).toBe(0);
      expect(readFileSync(join(target, DESIGN_DIR, 'acme/components/button/button.ts'), 'utf8')).toContain(
        "note: 'Calmer button.'",
      );
    });

    it('refuses a sketch with two live variants', async () => {
      const { target, lines } = await readied('a,b');

      expect(
        await write(target, 'merge', 'components/button', '--variant', 'a', '--allowed-by', PLAN, '--product', 'acme'),
      ).toBe(1);
      expect(lines.pop()).toContain('the user picks in Studio');
      expect(existsSync(sketchDir(target))).toBe(true);
    });

    it('never merges the stale agent pick of an earlier refused merge', async () => {
      const { target, lines } = await readied('a,b');
      const file = join(sketchDir(target), 'sketch.json');
      const sketch = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      const stale = { kind: 'pick', variant: 'a', decidedAt: 'now', by: 'claude-opus-5-5', cmd: 'x', pid: 1 };

      writeFileSync(file, JSON.stringify({ ...sketch, decision: stale }));

      expect(
        await write(target, 'merge', 'components/button', '--variant', 'b', '--allowed-by', PLAN, '--product', 'acme'),
      ).toBe(1);
      expect(lines.pop()).toContain('the user picks in Studio');
      expect(existsSync(join(target, DESIGN_DIR, 'acme/merged.json'))).toBe(false);
    });

    it('refuses a key that is not the live variant', async () => {
      const { target, lines } = await readied('a');

      expect(
        await write(target, 'merge', 'components/button', '--variant', 'b', '--allowed-by', PLAN, '--product', 'acme'),
      ).toBe(1);
      expect(lines.pop()).toContain('not only "b"');
      expect(existsSync(sketchDir(target))).toBe(true);
    });

    it('refuses one flag without the other', async () => {
      const { target, lines } = await readied('a');

      expect(await write(target, 'merge', 'components/button', '--variant', 'a', '--product', 'acme')).toBe(1);
      expect(lines.pop()).toContain('go together');
      expect(await write(target, 'merge', 'components/button', '--allowed-by', PLAN, '--product', 'acme')).toBe(1);
      expect(lines.pop()).toContain('go together');
      expect(existsSync(sketchDir(target))).toBe(true);
    });

    // Decision: `sketch pick` merges at once as one step; there is no picked-but-unmerged state.
    it('merges the variant the designer picked in chat at once, with no pick left waiting', async () => {
      const { target, lines } = await readied('a,b');
      const said = 'human in chat: nimm b';

      expect(
        await write(target, 'pick', 'components/button', '--variant', 'b', '--mandate', said, '--product', 'acme'),
      ).toBe(0);
      expect(lines.join('\n')).toContain('picked and merged components/button variant b into acme');
      expect(existsSync(sketchDir(target))).toBe(false);
      expect(JSON.parse(readFileSync(join(target, DESIGN_DIR, 'acme/merged.json'), 'utf8'))).toMatchObject({
        'components/button': { variant: 'b', decidedBy: 'claude-opus-5-5' },
      });
    });

    it('waits for a pick at every width, then merges the one variant picked at all of them', async () => {
      const { target, lines } = await readied('a,b');
      const pickAt = (preset: string, variant: string) =>
        write(target, 'pick', 'components/button', '--variant', variant, '--preset', preset, '--product', 'acme');

      expect(await pickAt('phone', 'b')).toBe(0);
      expect(lines.pop()).toBe('picked b at phone for components/button; still without a pick: desktop');
      expect(existsSync(sketchDir(target))).toBe(true);
      expect(JSON.parse(readFileSync(join(sketchDir(target), 'sketch.json'), 'utf8')).widthPicks).toMatchObject({
        phone: { variant: 'b', by: 'claude-opus-5-5' },
      });

      expect(await pickAt('desktop', 'b')).toBe(0);
      expect(lines.join('\n')).toContain('picked and merged components/button variant b into acme');
      expect(existsSync(sketchDir(target))).toBe(false);
    });

    it('refuses to merge picks that differ per width and tells the agent to draw one combined variant', async () => {
      const { target, lines } = await readied('a,b');
      const pickAt = (preset: string, variant: string) =>
        write(target, 'pick', 'components/button', '--variant', variant, '--preset', preset, '--product', 'acme');

      expect(await pickAt('phone', 'a')).toBe(0);
      expect(await pickAt('desktop', 'b')).toBe(1);
      expect(lines.pop()).toBe(
        'components/button: the picks differ per width (a at phone; b at desktop) - nothing merged. Draw one combined variant that takes each pick at its width, then pick it.',
      );
      expect(existsSync(sketchDir(target))).toBe(true);
      expect(existsSync(join(target, DESIGN_DIR, 'acme/merged.json'))).toBe(false);
    });

    it('refuses a pick at a width the product has no preset for', async () => {
      const { target, lines } = await readied('a,b');

      expect(
        await write(target, 'pick', 'components/button', '--variant', 'a', '--preset', 'tablet', '--product', 'acme'),
      ).toBe(1);
      expect(lines.pop()).toBe('components/button: "tablet" is no width of the product - it has phone, desktop');
    });

    it("records an agent pick as the agent's own, never as a person", async () => {
      const { target } = await readied('a,b');
      const mandate = 'chat: nimm b';

      expect(
        await write(target, 'pick', 'components/button', '--variant', 'b', '--mandate', mandate, '--product', 'acme'),
      ).toBe(0);
      const merged = readFileSync(join(target, DESIGN_DIR, 'acme/merged.json'), 'utf8');

      expect(JSON.parse(merged)).toMatchObject({ 'components/button': { variant: 'b', decidedBy: 'claude-opus-5-5' } });
      expect(merged).not.toMatch(/human|"user"/u);
    });

    it('merges a stored agent pick made with sketch pick, which an allowed-by pick is not', async () => {
      const { target } = await readied('a,b');
      const file = join(sketchDir(target), 'sketch.json');
      const sketch = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      const decision = { kind: 'pick', variant: 'b', by: 'claude-opus-5-5', agentPick: true, decidedAt: 'now' };

      writeFileSync(file, JSON.stringify({ ...sketch, decision }));
      expect(await write(target, 'merge', 'components/button', '--product', 'acme')).toBe(0);
      expect(JSON.parse(readFileSync(join(target, DESIGN_DIR, 'acme/merged.json'), 'utf8'))).toMatchObject({
        'components/button': { variant: 'b', decidedBy: 'claude-opus-5-5' },
      });
    });

    it('merges the built variant of a ready sketch the check opened as the builder pick (B776)', async () => {
      const { target, lines } = await readied('built');
      const file = join(sketchDir(target), 'sketch.json');
      const sketch = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;

      writeFileSync(file, JSON.stringify({ ...sketch, undesigned: ['@if (note())'] }));

      expect(await write(target, 'merge', 'components/button', '--product', 'acme')).toBe(0);
      expect(lines.join('\n')).not.toContain('has no pick');
      expect(existsSync(sketchDir(target))).toBe(false);
      expect(JSON.parse(readFileSync(join(target, DESIGN_DIR, 'acme/merged.json'), 'utf8'))).toMatchObject({
        'components/button': { variant: 'built', decidedBy: 'builder: claude-opus-5-5' },
      });
    });

    it('merges the only live variant of a ready sketch with no human pick as a builder merge when --by names a model', async () => {
      const { target, lines } = await readied('a');

      expect(await write(target, 'merge', 'components/button', '--product', 'acme')).toBe(0);
      expect(lines.join('\n')).toContain('BUILDER MERGE of variant a');
      expect(existsSync(sketchDir(target))).toBe(false);
      expect(JSON.parse(readFileSync(join(target, DESIGN_DIR, 'acme/merged.json'), 'utf8'))).toMatchObject({
        'components/button': { variant: 'a', decidedBy: 'builder: claude-opus-5-5' },
      });
    });

    it('still refuses a ready sketch with two live variants and no pick', async () => {
      const { target, lines } = await readied('a,b');

      expect(await write(target, 'merge', 'components/button', '--product', 'acme')).toBe(1);
      expect(lines.pop()).toBe('components/button has no pick - the user picks a variant in Studio before a merge');
      expect(existsSync(sketchDir(target))).toBe(true);
    });

    it('fails a pick whose merge is refused and leaves no pick behind', async () => {
      const { target, lines } = await readied('a,b');
      const file = join(sketchDir(target), 'sketch.json');
      const sketch = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;

      writeFileSync(file, JSON.stringify({ ...sketch, baseline: undefined }));

      expect(
        await write(
          target,
          'pick',
          'components/button',
          '--variant',
          'b',
          '--mandate',
          'human: b',
          '--product',
          'acme',
        ),
      ).toBe(1);
      expect(lines.pop()).toContain('records no baseline of the product');
      expect(JSON.parse(readFileSync(file, 'utf8')).decision).toBeUndefined();
      expect(existsSync(join(target, DESIGN_DIR, 'acme/merged.json'))).toBe(false);
    });

    it('refuses a pick of an unknown variant, and one without a variant', async () => {
      const { target, lines } = await readied('a,b');
      const pick = (...argv: string[]) => write(target, 'pick', 'components/button', ...argv, '--product', 'acme');

      expect(await pick('--variant', 'z', '--mandate', 'human in chat: z')).toBe(1);
      expect(lines.pop()).toContain('has no variant "z"');
      expect(await pick()).toBe(1);
      expect(lines.pop()).toContain('usage: sketch pick');
      expect(JSON.parse(readFileSync(join(sketchDir(target), 'sketch.json'), 'utf8')).decision).toBeUndefined();
    });
  });

  it('refuses a pick on a sketch that is not ready', async () => {
    const target = acme();
    const lines = output();

    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--product',
      'acme',
    );

    expect(
      await write(
        target,
        'pick',
        'components/button',
        '--variant',
        'a',
        '--mandate',
        'human in chat: a',
        '--product',
        'acme',
      ),
    ).toBe(1);
    expect(lines.pop()).toContain('a variant is picked once it is ready');
  });
});

describe('sketch covers', () => {
  const acmeWrite = (target: string, ...argv: string[]) => write(target, ...argv, '--product', 'acme');
  const coversOf = (target: string) =>
    (
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      }) as Sketch
    ).covers;

  it('sets the covered states and regions, keeps them through another write, and clears them', async () => {
    const target = acme();
    const lines = output();

    expect(
      await acmeWrite(target, 'new', 'components/button', '--variants', 'a,b', '--override', '--reason', 'own look'),
      lines.join('\n'),
    ).toBe(0);
    expect(await acmeWrite(target, 'covers', 'components/button', 'default', 'hover@0,0,20,10')).toBe(0);
    expect(lines.pop()).toBe('components/button covers the compare DIFFs of default, hover@0,0,20,10 while it is open');
    expect(await acmeWrite(target, 'note', 'components/button', 'a', 'the built look')).toBe(0);
    expect(coversOf(target)).toEqual(['default', 'hover@0,0,20,10']);
    expect(await acmeWrite(target, 'covers', 'components/button')).toBe(0);
    expect(lines.pop()).toBe('components/button covers no compare DIFF');
    expect(coversOf(target)).toBeUndefined();
  });

  it('refuses a broken region and a call without --by', async () => {
    const target = acme();
    const lines = output();

    expect(
      await acmeWrite(target, 'new', 'components/button', '--variants', 'a', '--override', '--reason', 'own look'),
      lines.join('\n'),
    ).toBe(0);
    expect(await acmeWrite(target, 'covers', 'components/button', 'hover@0,0,20')).toBe(1);
    expect(lines.pop()).toContain('has no region');
    expect(await run(target, 'covers', 'components/button', 'default', '--product', 'acme')).toBe(2);
    expect(coversOf(target)).toBeUndefined();
  });
});

describe('sketch covers with several targets', () => {
  const acmeWrite = (target: string, ...argv: string[]) => write(target, ...argv, '--product', 'acme');
  const coversOf = (target: string) =>
    (
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      }) as Sketch
    ).covers;

  it('refuses a bare state with exit 2, takes the qualified form, and a one-target sketch takes both', async () => {
    const target = acme();
    const lines = output();

    expect(
      await acmeWrite(target, 'new', 'components/button', '--variants', 'a', '--override', '--reason', 'own look'),
      lines.join('\n'),
    ).toBe(0);
    expect(await acmeWrite(target, 'covers', 'components/button', 'default', 'components/button:hover')).toBe(0);
    expect(coversOf(target)).toEqual(['default', 'components/button:hover']);
    expect(
      await acmeWrite(
        target,
        'target',
        'add',
        'components/button',
        'components/card',
        '--override',
        '--reason',
        'own look',
      ),
    ).toBe(0);
    expect(await acmeWrite(target, 'covers', 'components/button', 'default')).toBe(2);
    expect(lines.pop()).toContain('names no part');
    expect(await acmeWrite(target, 'covers', 'components/button', 'components/other:default')).toBe(2);
    expect(lines.pop()).toContain('does not target');
    expect(await acmeWrite(target, 'covers', 'components/button', 'components/card:default@0,0,2,2')).toBe(0);
    expect(coversOf(target)).toEqual(['components/card:default@0,0,2,2']);
  });
});

describe('sketch target add', () => {
  const acmeWrite = (target: string, ...argv: string[]) => write(target, ...argv, '--product', 'acme');

  const start = async () => {
    const target = acme();
    const lines = output();

    expect(
      await acmeWrite(target, 'new', 'components/button', '--variants', 'a,b', '--override', '--reason', 'own look'),
      lines.join('\n'),
    ).toBe(0);
    lines.length = 0;

    return { target, lines };
  };

  it('adds a part to targets, seeds it into each variant, and list shows it', async () => {
    const { target, lines } = await start();

    expect(
      await acmeWrite(
        target,
        'target',
        'add',
        'components/button',
        'components/card',
        '--override',
        '--reason',
        'own look',
      ),
    ).toBe(0);
    expect(
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'card' },
      }),
    ).toMatchObject({
      targets: ['components/button', 'components/card'],
    });
    expect(existsSync(join(target, DESIGN_DIR, 'acme/sketches/components-button/b/components/card/card.ts'))).toBe(
      true,
    );
    lines.length = 0;
    expect(await run(target, 'list', '--product', 'acme')).toBe(0);
    expect(lines[0]).toContain('components/button (+ components/card)');
  });

  it('refuses a duplicate, a part another sketch holds, and a bad path', async () => {
    const { target, lines } = await start();

    expect(await acmeWrite(target, 'target', 'add', 'components/button', 'components/button')).toBe(1);
    expect(lines.pop()).toContain('targets components/button already');
    expect(
      await acmeWrite(target, 'new', 'components/card', '--override', '--reason', 'own look', '--variants', 'a'),
    ).toBe(0);
    expect(await acmeWrite(target, 'target', 'add', 'components/button', 'components/card')).toBe(1);
    expect(lines.pop()).toContain('components/card already has an open sketch');
    expect(await acmeWrite(target, 'target', 'add', 'components/button', 'nonsense')).toBe(1);
    expect(await acmeWrite(target, 'target', 'add', 'components/nothing', 'components/x')).toBe(1);
  });
});

describe('sketch target remove', () => {
  const acmeWrite = (target: string, ...argv: string[]) => write(target, ...argv, '--product', 'acme');
  const jsonOf = (target: string, folder: string) =>
    readFileSync(join(target, DESIGN_DIR, 'acme/sketches', folder, 'sketch.json'), 'utf8');

  it('leaves the sketch.json as it was before the add', async () => {
    const target = acme();
    const lines = output();

    expect(
      await acmeWrite(target, 'new', 'components/button', '--variants', 'a,b', '--override', '--reason', 'own look'),
      lines.join('\n'),
    ).toBe(0);

    const before = jsonOf(target, 'components-button');

    expect(
      await acmeWrite(
        target,
        'target',
        'add',
        'components/button',
        'components/card',
        '--override',
        '--reason',
        'own look',
      ),
    ).toBe(0);
    expect(jsonOf(target, 'components-button')).not.toBe(before);
    expect(await acmeWrite(target, 'target', 'remove', 'components/button', 'components/card')).toBe(0);
    expect(jsonOf(target, 'components-button')).toBe(before);
    expect(existsSync(join(target, DESIGN_DIR, 'acme/sketches/components-button/a/components/card'))).toBe(false);
  });

  it('refuses the main target and a part that is no target', async () => {
    const target = acme();
    const lines = output();

    expect(
      await acmeWrite(target, 'new', 'components/button', '--variants', 'a', '--override', '--reason', 'own look'),
      lines.join('\n'),
    ).toBe(0);
    expect(await acmeWrite(target, 'target', 'remove', 'components/button', 'components/button')).toBe(1);
    expect(await acmeWrite(target, 'target', 'remove', 'components/button', 'components/card')).toBe(1);
    expect(lines.pop()).toContain('does not target components/card');
  });

  it('makes target add refuse a part the layer rule forbids, and writes nothing', async () => {
    const target = acme();
    const lines = output();

    expect(
      await acmeWrite(target, 'new', 'elements/hero', '--variants', 'a', '--override', '--reason', 'own look'),
      lines.join('\n'),
    ).toBe(0);

    const before = jsonOf(target, 'elements-hero');

    expect(await acmeWrite(target, 'target', 'add', 'elements/hero', 'elements/other')).toBe(1);
    expect(lines.pop()).toContain('UPWARD-DEPENDENCY');
    expect(jsonOf(target, 'elements-hero')).toBe(before);
    expect(existsSync(join(target, DESIGN_DIR, 'acme/sketches/elements-hero/a/elements/other'))).toBe(false);
  });

  it('makes target add refuse a foundation in a sketch of another layer, and writes nothing', async () => {
    const target = acme();
    const lines = output();

    expect(
      await acmeWrite(target, 'new', 'components/button', '--variants', 'a', '--override', '--reason', 'own look'),
      lines.join('\n'),
    ).toBe(0);

    const before = jsonOf(target, 'components-button');

    expect(await acmeWrite(target, 'target', 'add', 'components/button', 'foundations/palette')).toBe(1);
    expect(lines.pop()).toContain('SKETCH-SCOPE');
    expect(jsonOf(target, 'components-button')).toBe(before);
  });
});

describe('sketch new --name', () => {
  afterEach(() => vi.restoreAllMocks());

  it('opens a second sketch on a part and addresses each by its own id', async () => {
    const target = acme();
    const lines = output();
    const sketches = join(target, DESIGN_DIR, 'acme/sketches');
    const open = (...argv: string[]) =>
      write(target, 'new', 'components/card', '--override', '--reason', 'own look', ...argv, '--product', 'acme');

    expect(await open('--variants', 'a')).toBe(0);
    expect(await open('--variants', 'x', '--name', 'alt')).toBe(0);
    expect(lines.some((line) => line.includes('sketch ready components/card@alt --product acme'))).toBe(true);
    expect(JSON.parse(readFileSync(join(sketches, 'components-card/sketch.json'), 'utf8')).target).toBe(
      'components/card',
    );
    expect(JSON.parse(readFileSync(join(sketches, 'components-card.alt/sketch.json'), 'utf8')).target).toBe(
      'components/card@alt',
    );
    expect(await open('--variants', 'y', '--name', 'alt')).toBe(1);
    expect(await write(target, 'report', 'components/card@alt', '--variant', 'x', '--done', '--product', 'acme')).toBe(
      0,
    );
    expect(await write(target, 'report', 'components/card@nope', '--variant', 'x', '--done', '--product', 'acme')).toBe(
      1,
    );
  });
});

describe('a sketches folder that holds only generated tsconfigs', { timeout: 120_000 }, () => {
  it('stays out of sketch list and is removed by the check sweep, next to a real sketch folder', async () => {
    const target = acme();
    const leftover = join(target, DESIGN_DIR, 'acme/sketches/pages-sketches.change-crop');
    const real = join(target, DESIGN_DIR, 'acme/sketches/components-card');

    expect(
      await write(
        target,
        'new',
        'components/card',
        '--override',
        '--reason',
        'own look',
        '--variants',
        'a',
        '--product',
        'acme',
      ),
    ).toBe(0);

    mkdirSync(join(leftover, 'a'), { recursive: true });
    writeFileSync(join(leftover, 'tsconfig.json'), '{}');
    writeFileSync(join(leftover, 'a/tsconfig.json'), '{}');

    const lines = output();

    expect(await run(target, 'list', '--product', 'acme')).toBe(0);
    expect(lines.some((line) => line.includes('change-crop'))).toBe(false);
    await run(target, 'check', '--product', 'acme');
    expect(lines).toContain(
      `NOTE ${DESIGN_DIR}/acme/sketches/pages-sketches.change-crop: holds only tsconfig files, removed`,
    );
    expect(lines.filter((line) => line.includes('change-crop'))).toHaveLength(1);
    expect(existsSync(leftover)).toBe(false);
    expect(existsSync(join(real, 'sketch.json'))).toBe(true);
  });
});

describe('designSketch new under noteLanguage', { timeout: 120_000 }, () => {
  afterEach(() => vi.restoreAllMocks());

  const german = () => {
    const target = acme();
    const file = join(target, DESIGN_DIR, 'config.json');
    const config = JSON.parse(readFileSync(file, 'utf8'));

    config.products.acme.noteLanguage = 'de';
    writeFileSync(file, JSON.stringify(config));

    return target;
  };

  const openWith = (target: string, note: string) =>
    write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a',
      '--round',
      'Look',
      '--note',
      note,
      '--product',
      'acme',
    );

  // A round note is written in the product language.
  it('refuses a round note in another language than the product notes', async () => {
    const target = german();
    const lines = output();

    expect(await openWith(target, 'The button shows the saved state with no icon')).toBe(1);
    expect(lines.join('\n')).toContain("--note reads as English, but this product's notes are German");
    expect(existsSync(join(target, DESIGN_DIR, 'acme/sketches/components-button'))).toBe(false);
  });

  it('opens the sketch with a note in the product language', async () => {
    const target = german();

    output();
    expect(await openWith(target, 'Der Button zeigt den Zustand mit einem Icon und nicht ohne')).toBe(0);
  });
});
