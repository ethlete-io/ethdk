import { acme, output, resetSketchMocks, run, sentenceNewPart, write, PERSON } from './sketch-command.fixtures';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR } from './design-config';
import { identicalRenderLines, variantChangesShown } from './ready-shots';
import { renderIssuesOf } from './system/render-check';
import { findSketch, readSketchReport, Sketch, variantContentHashOf } from './system/sketch/sketch';
import { recordShotViewed, shotFileOf, unviewedShotLinesOf, viewedShotFileOf } from './system/sketch/viewed-shots';

describe('designSketch', { timeout: 120_000 }, () => {
  afterEach(resetSketchMocks);

  it('checks on ready only the variants of the running round', async () => {
    const target = acme();

    output();
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--note',
      'n',
      '--product',
      'acme',
    );
    await write(
      target,
      'variant',
      'components/button',
      'c,d',
      '--from',
      'a',
      '--round',
      'Second',
      '--note',
      'a and b lost',
      '--round-note',
      'c and d',
      '--product',
      'acme',
    );
    vi.mocked(identicalRenderLines).mockClear();
    vi.mocked(variantChangesShown).mockClear();
    await write(target, 'ready', 'components/button', '--product', 'acme');

    expect(vi.mocked(identicalRenderLines).mock.calls[0]?.[0].sketch.variants).toEqual(['c', 'd']);
    expect(vi.mocked(variantChangesShown).mock.calls[0]?.[0].sketch.variants).toEqual(['c', 'd']);
  });

  it('refuses ready while a variant adds nothing visible, and check warns of it', async () => {
    const target = acme();
    const lines = output();
    const same =
      'components/button variant b draws the same pixels as variant a in every state (default, long) - it adds nothing visible: redraw it';

    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--note',
      'n',
      '--product',
      'acme',
    );
    vi.mocked(identicalRenderLines).mockResolvedValueOnce([same]);

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.at(-1)).toBe(`${same}\ncomponents/button draws variants alike - fix them before ready`);

    vi.mocked(identicalRenderLines).mockResolvedValueOnce([same]);
    lines.length = 0;

    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).toContain(`ready will refuse: ${same}`);
    expect(lines.at(-1)).toBe('check ok - ready will refuse 1 (see above)');
    expect(
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      }),
    ).toMatchObject({ status: 'in progress' });
  });

  it('refuses ready and warns in check while a lone variant draws no changed state, unless --no-visible-change', async () => {
    const target = acme();
    const lines = output();
    const line =
      'NO-CHANGED-STATE variant a of components/button draws no state that differs from the design - draw the state the sketch is about (for a marker sketch: draw the missing state), or pass --no-visible-change to sketch ready when the sketch must change no pixel';

    vi.spyOn(console, 'warn').mockImplementation((entry: unknown) => void lines.push(String(entry)));
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a',
      '--note',
      'n',
      '--product',
      'acme',
    );
    vi.mocked(variantChangesShown).mockImplementation(async ({ sketch }) =>
      sketch.variants.map((variant) => ({ variant, changed: 0, change: null })),
    );

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.at(-1)).toBe(
      `${line}\ncomponents/button draws a variant with no changed state - draw it before ready`,
    );

    lines.length = 0;

    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).toContain(`ready will refuse: ${line}`);
    expect(lines).toContain('CHANGED STATES variant a of components/button: 0');
    expect(
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      }),
    ).toMatchObject({ status: 'in progress' });

    expect(await write(target, 'ready', 'components/button', '--no-visible-change', '--product', 'acme')).toBe(0);
    expect(lines).toContain('components/button is ready');
    expect(
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      }),
    ).toMatchObject({ status: 'ready' });
  });

  it('refuses ready on the unchanged variant of a sketch whose other variant changes, also with --no-visible-change', async () => {
    const target = acme();
    const lines = output();

    vi.spyOn(console, 'warn').mockImplementation((entry: unknown) => void lines.push(String(entry)));
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--note',
      'n',
      '--product',
      'acme',
    );
    vi.mocked(variantChangesShown).mockResolvedValue([
      { variant: 'a', changed: 1, change: 'variant a changes default' },
      { variant: 'b', changed: 0, change: null },
    ]);

    expect(await write(target, 'ready', 'components/button', '--no-visible-change', '--product', 'acme')).toBe(1);
    expect(lines.at(-1)).toBe(
      'NO-CHANGED-STATE variant b of components/button draws no state that differs from the design - draw the state the sketch is about (for a marker sketch: draw the missing state)\ncomponents/button draws a variant with no changed state - draw it before ready',
    );
  });

  it('readies one sketch covering several targets when no state changes', async () => {
    const target = acme();
    const lines = output();
    const product = join(target, DESIGN_DIR, 'acme');

    vi.mocked(variantChangesShown).mockImplementationOnce(async ({ sketch }) =>
      sketch.variants.map((variant) => ({ variant, changed: 0, change: null })),
    );

    expect(
      await write(
        target,
        'new',
        'components/button',
        '--override',
        '--reason',
        'own look',
        'elements/hero',
        '--variants',
        'a',
        '--round',
        'Same',
        '--note',
        'no change',
        '--product',
        'acme',
      ),
    ).toBe(0);
    expect(lines).toContain(
      `  a: ${join(DESIGN_DIR, 'acme/sketches/components-button/a/components/button/button.ts')}, ${join(DESIGN_DIR, 'acme/sketches/components-button/a/elements/hero/hero.ts')}  assets: ${join(DESIGN_DIR, 'acme/sketches/components-button/a/assets')}/`,
    );
    expect(await write(target, 'ready', 'elements/hero', '--no-visible-change', '--product', 'acme')).toBe(0);
    expect(lines).toContain('components/button is ready');
    expect(
      findSketch({ productDir: product, product: 'acme', sketch: { layer: 'components', name: 'button' } }),
    ).toMatchObject({ status: 'ready', targets: ['components/button', 'elements/hero'] });
    expect(existsSync(join(product, 'merged.json'))).toBe(false);
  });

  it('names in preview and ready each part a shared/ edit reaches', async () => {
    const target = acme();
    const lines = output();
    const product = join(target, DESIGN_DIR, 'acme');
    const hero = join(product, 'elements/hero/hero.ts');

    mkdirSync(join(product, 'shared'));
    writeFileSync(join(product, 'shared/tone.ts'), 'export const tone = 1;\n');
    writeFileSync(
      hero,
      `import { tone } from '@shared/tone';\n${readFileSync(hero, 'utf8')}\nexport const t = tone;\n`,
    );
    await write(
      target,
      'new',
      'foundations/palette',
      '--variants',
      'a',
      '--round',
      'Tone',
      '--note',
      'n',
      '--product',
      'acme',
    );
    mkdirSync(join(product, 'sketches/foundations-palette/shared'));
    writeFileSync(join(product, 'sketches/foundations-palette/shared/tone.ts'), 'export const tone = 2;\n');

    expect(await run(target, 'preview', 'foundations/palette', 'a', '--product', 'acme')).toBe(0);
    expect(lines).toContain('a shared/ edit reaches: elements/hero');
    expect(await write(target, 'ready', 'foundations/palette', '--product', 'acme')).toBe(0);
    expect(lines).toContain('variant a: a shared/ edit reaches elements/hero');
  });

  it('runs the checks again and keeps a no-visible-change sketch ready', async () => {
    const target = acme();
    const lines = output();
    const product = join(target, DESIGN_DIR, 'acme');

    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a',
      '--round',
      'Same',
      '--note',
      'no change',
      '--product',
      'acme',
    );

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(existsSync(join(product, 'sketches/components-button'))).toBe(true);
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines.pop()).toBe('components/button is still ready');

    vi.mocked(variantChangesShown).mockImplementationOnce(async ({ sketch }) =>
      sketch.variants.map((variant) => ({ variant, changed: 0, change: null })),
    );

    expect(await write(target, 'ready', 'components/button', '--no-visible-change', '--product', 'acme')).toBe(0);
    expect(existsSync(join(product, 'sketches/components-button'))).toBe(true);
    expect(lines.at(-1)).toBe('components/button is still ready');
  }, 30_000);

  it('marks a sketch ready when a state shows a change', async () => {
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
      'a',
      '--round',
      'Diff',
      '--note',
      'changes',
      '--product',
      'acme',
    );

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(existsSync(join(target, DESIGN_DIR, 'acme/sketches/components-button'))).toBe(true);
    expect(lines.pop()).toBe('components/button is ready');
  });

  it.each(['check', 'ready'])(
    'refuses %s when a changed rest state falls back to the SDK on hover',
    async (command) => {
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
        'a',
        '--note',
        'new shape',
        '--product',
        'acme',
      );
      if (command === 'check') {
        expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
      }

      const changes = {
        variant: 'a',
        changed: 1,
        change: 'variant a changes default',
        interactionFallbacks: [{ part: 'components/button', state: 'default-hover', rest: 'default' }],
      };

      vi.mocked(variantChangesShown).mockResolvedValueOnce([changes]);

      expect(await (command === 'check' ? run : write)(target, command, 'components/button', '--product', 'acme')).toBe(
        1,
      );
      expect(lines.join('\n')).toContain(
        'VARIANT-INTERACTION-FALLBACK variant a of components/button: default-hover falls back to the SDK after changing default - draw default-hover with the variant’s rest look',
      );
    },
  );

  it('refuses ready while a variant with a pixel diff has no shot viewed since its last edit', async () => {
    const target = acme();
    const lines = output();
    const actual = await vi.importActual<typeof import('./system/sketch/viewed-shots')>('./system/sketch/viewed-shots');

    vi.mocked(unviewedShotLinesOf).mockImplementation(actual.unviewedShotLinesOf);
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--round',
      'Diff',
      '--note',
      'changes',
      '--product',
      'acme',
    );
    vi.mocked(variantChangesShown).mockResolvedValue([
      { variant: 'a', changed: 1, change: 'variant a changes default' },
    ]);

    const sketch = () => {
      const found = findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      });

      if (!found || typeof found === 'string') throw new Error('no sketch');

      return found;
    };

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.pop()?.split('\n')).toEqual([
      `SHOT-NOT-VIEWED variant a changes default - variant a: no shot of it was viewed since its last edit: view ${join(target, 'node_modules/.design-explore/shots/acme-components-button-a.png')} after ` +
        '`et design shot components/button --states --variants --variant a --product acme`, or GET /__design/shot?product=acme&part=components/button&sketch=components/button&variant=a&state=<state>',
      'components/button draws a pixel diff - view its shot before ready',
    ]);
    expect(sketch().status).toBe('in progress');
    expect(
      new Set(
        ['a', 'b', 'c', undefined].map((variant) =>
          shotFileOf({ target, product: 'acme', part: 'components/button', variants: variant ? [variant] : [] }),
        ),
      ).size,
    ).toBe(4);

    const shot = shotFileOf({ target, product: 'acme', part: 'components/button', variants: ['a'] });

    mkdirSync(dirname(shot), { recursive: true });
    writeFileSync(shot, 'drawn');
    recordShotViewed({ target, sketch: sketch(), variant: 'a', shot });
    writeFileSync(join(sketch().dir, 'a/components/button/button.css'), '.et-button { color: red; }\n');

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);

    recordShotViewed({ target, sketch: sketch(), variant: 'a', shot });

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(sketch().status).toBe('ready');
    expect(lines.pop()).toBe('components/button is ready');
  });

  it('refuses ready on a viewed record without a shot the CLI drew of the current content', async () => {
    const target = acme();
    const lines = output();
    const actual = await vi.importActual<typeof import('./system/sketch/viewed-shots')>('./system/sketch/viewed-shots');

    vi.mocked(unviewedShotLinesOf).mockImplementation(actual.unviewedShotLinesOf);
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a',
      '--round',
      'Diff',
      '--note',
      'changes',
      '--product',
      'acme',
    );
    vi.mocked(variantChangesShown).mockResolvedValue([
      { variant: 'a', changed: 1, change: 'variant a changes default' },
    ]);

    const sketch = () => {
      const found = findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      });

      if (!found || typeof found === 'string') throw new Error('no sketch');

      return found;
    };
    const ready = async () => {
      const code = await write(target, 'ready', 'components/button', '--product', 'acme');

      return { code, reason: code === 0 ? null : (lines.pop()?.split('\n')[0]?.split(': view ')[0] ?? null) };
    };
    const shot = shotFileOf({ target, product: 'acme', part: 'components/button', variants: ['a'] });
    const viewedFile = join(target, 'node_modules/.design-explore/viewed-shots');
    const unviewed = {
      code: 1,
      reason: 'SHOT-NOT-VIEWED variant a changes default - variant a: no shot of it was viewed since its last edit',
    };

    expect(await ready()).toEqual(unviewed);

    recordShotViewed({ target, sketch: sketch(), variant: 'a', shot });

    expect(await ready()).toEqual(unviewed);

    mkdirSync(dirname(shot), { recursive: true });
    writeFileSync(shot, 'drawn');
    recordShotViewed({ target, sketch: sketch(), variant: 'a', shot });
    writeFileSync(viewedShotFileOf({ target, sketch: sketch(), variant: 'a' }), 'drawn over');

    expect(await ready()).toEqual({
      code: 1,
      reason:
        'SHOT-NOT-VIEWED variant a changes default - variant a: the shot it was viewed in is gone or was drawn over, so view the shot again',
    });

    for (const file of readdirSync(viewedFile).filter((name) => name.endsWith('.json')))
      writeFileSync(join(viewedFile, file), JSON.stringify({ a: variantContentHashOf(sketch(), 'a') }));

    expect(await ready()).toEqual({
      code: 1,
      reason:
        'SHOT-NOT-VIEWED variant a changes default - variant a: its viewed record predates shot hashes, so view the shot again',
    });

    recordShotViewed({ target, sketch: sketch(), variant: 'a', shot });

    expect(await ready()).toEqual({ code: 0, reason: null });

    mkdirSync(join(sketch().dir, 'shared'), { recursive: true });
    writeFileSync(join(sketch().dir, 'shared', 'posters.ts'), 'export const posters = [];\n');

    expect(await ready()).toEqual(unviewed);
  });

  it('keeps a variant viewed after a later shot of another variant rewrites the same sheet file', async () => {
    const target = acme();
    const actual = await vi.importActual<typeof import('./system/sketch/viewed-shots')>('./system/sketch/viewed-shots');

    vi.mocked(unviewedShotLinesOf).mockImplementation(actual.unviewedShotLinesOf);
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--round',
      'Diff',
      '--note',
      'changes',
      '--product',
      'acme',
    );
    vi.mocked(variantChangesShown).mockResolvedValue([
      { variant: 'a', changed: 1, change: 'variant a changes default' },
      { variant: 'b', changed: 1, change: 'variant b changes default' },
    ]);

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);

    const found = findSketch({
      productDir: join(target, DESIGN_DIR, 'acme'),
      product: 'acme',
      sketch: { layer: 'components', name: 'button' },
    });

    if (!found || typeof found === 'string') throw new Error('no sketch');

    const sheet = shotFileOf({ target, product: 'acme', part: 'components/button' });

    mkdirSync(dirname(sheet), { recursive: true });
    writeFileSync(sheet, 'sheet of a');
    recordShotViewed({ target, sketch: found, variant: 'a', shot: sheet });
    writeFileSync(sheet, 'sheet of b');
    recordShotViewed({ target, sketch: found, variant: 'b', shot: sheet });

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
  });

  it('readies a sketch whose variants draw no pixel diff without a viewed shot', async () => {
    const target = acme();
    const actual = await vi.importActual<typeof import('./system/sketch/viewed-shots')>('./system/sketch/viewed-shots');

    vi.mocked(unviewedShotLinesOf).mockImplementation(actual.unviewedShotLinesOf);
    vi.mocked(variantChangesShown).mockResolvedValueOnce([
      { variant: 'a', changed: 0, change: null },
      { variant: 'b', changed: 0, change: null },
    ]);
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--round',
      'Same',
      '--note',
      'none',
      '--product',
      'acme',
    );

    expect(await write(target, 'ready', 'components/button', '--no-visible-change', '--product', 'acme')).toBe(0);
  });

  it('readies a new part for the user to pick without comparing it to the merged design', async () => {
    const target = acme();
    const lines = output();
    await write(
      target,
      'new',
      'components/new-part',
      '--product-only',
      '--reason',
      'own look',
      '--variants',
      'a,b,c',
      '--round',
      'New',
      '--note',
      'new',
      '--product',
      'acme',
    );
    sentenceNewPart(target);
    vi.mocked(variantChangesShown).mockClear();

    expect(await write(target, 'ready', 'components/new-part', '--no-visible-change', '--product', 'acme')).toBe(0);
    expect(lines.at(-1)).toBe('components/new-part is ready');
    expect(variantChangesShown).not.toHaveBeenCalled();
  });

  it('names an unknown command and prints the usage', async () => {
    const lines = output();

    expect(await run(acme(), 'nope')).toBe(2);
    expect(lines[0]).toBe('unknown sketch command "nope"');
    expect(lines[1]).toContain('usage: et design sketch new <layer>/<name> [<layer>/<name>…] --variants a,b');
  });

  it("refuses a flag of another sketch command and lists only the command's own flags", async () => {
    const lines = output();

    expect(await run(acme(), 'ready', 'components/button', '--fix', '--by', 'x', '--product', 'acme')).toBe(2);
    expect(lines[0]).toBe('unknown flag --fix (flags: --by, --product, --no-visible-change, --reopen)');
  });

  it('edits the title and note of a round and lists the rounds', async () => {
    const target = acme();
    const lines = output();
    const round = (...argv: string[]) => write(target, 'round', 'components/button', ...argv, '--product', 'acme');

    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--round',
      'Pill',
      '--note',
      'pill',
      '--product',
      'acme',
    );

    expect(round('r1')).toBe(1);
    expect(lines.pop()).toBe('pass --title <text>, --note <text>, --drops <state,state> or --asks <state,state>');
    expect(round('r9', '--title', 'x')).toBe(1);
    expect(lines.pop()).toBe('components/button has no round "r9" - it has r1');
    expect(round('r1', '--title', 'Pill or square', '--note', 'a won')).toBe(0);
    expect(round('r1', '--note', 'a clearly won')).toBe(0);
    expect(await run(target, 'list', '--product', 'acme')).toBe(0);
    expect(lines.pop()).toBe('  r1  Pill or square  a, b  - a clearly won');
    expect(round('r1', '--drops', 'empty, long')).toBe(0);
    expect(lines.pop()).toBe('components/button round r1: Pill or square - a clearly won - drops empty, long');
    expect(round('r1', '--drops', '')).toBe(0);
    expect(lines.pop()).toBe('components/button round r1: Pill or square - a clearly won');
  });

  it('says --product when report finds more than one product', async () => {
    const lines = output();

    expect(await write(acme(), 'report', 'components/button', '--variant', 'a', 'phone')).toBe(1);
    expect(lines.pop()).toContain('--product');
  });

  it('refuses every write without --by', async () => {
    const target = acme();
    const lines = output();

    for (const argv of [
      ['new', 'components/button', '--override', '--reason', 'own look', '--variants', 'a,b'],
      ['variant', 'components/button', 'c', '--from', 'a'],
      ['report', 'components/button', '--variant', 'a', 'phone'],
      ['ready', 'components/button'],
      ['rebase', 'components/button'],
      ['merge', 'components/button', '--note', 'x'],
      ['discard', 'components/button'],
      ['reject', 'components/button', '--variant', 'a'],
      ['reopen', 'components/button', '--variant', 'a'],
    ]) {
      expect(await run(target, ...argv, '--product', 'acme')).toBe(2);
      expect(lines).toContain(
        `sketch ${argv[0]} needs --by <model id>: the exact model id the coordinator gave you, e.g. claude-opus-5-5. Never guess it.`,
      );
    }

    expect(existsSync(join(target, DESIGN_DIR, 'acme/sketches/components-button'))).toBe(false);
  });

  it('sets the note of each variant without touching the others, and refuses an unknown sketch or variant', async () => {
    const target = acme();
    const lines = output();
    const note = (...argv: string[]) => write(target, 'note', ...argv, '--product', 'acme');

    const notes = () => {
      const { variantInfo } = findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'elements', name: 'hero' },
      }) as Sketch;

      return ['a', 'b', 'c'].map((variant) => variantInfo[variant]?.note);
    };

    await write(target, 'new', 'elements/hero', '--variants', 'a,b,c', '--product', 'acme');

    expect(note('elements/hero', 'a', 'wide')).toBe(0);
    expect(note('elements/hero', 'b', 'tighter', 'header')).toBe(0);
    expect(lines.pop()).toBe('elements/hero variant b: tighter header');
    expect(note('elements/hero', 'c', 'no', 'image')).toBe(0);
    expect(notes()).toEqual(['wide', 'tighter header', 'no image']);
    expect(note('elements/hero', 'b', 'roomy')).toBe(0);
    expect(notes()).toEqual(['wide', 'roomy', 'no image']);
    expect(note('elements/hero', 'z', 'x')).toBe(1);
    expect(lines.pop()).toBe('elements/hero has no variant "z" - it has a, b, c');
    expect(note('elements/nope', 'a', 'x')).toBe(1);
    expect(note('elements/hero', 'a')).toBe(1);
    expect(lines.pop()).toContain('usage: sketch note <layer>/<name> [<variant>] <text>');
  });

  it('rejects and reopens a variant, keeps the history and prints the stored state', async () => {
    const target = acme();
    const lines = output();
    const sketchOf = () =>
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      }) as Sketch;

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

    expect(await write(target, 'reject', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toContain('usage: sketch reject <layer>/<name> --variant <key>');
    expect(
      await run(target, 'reject', 'components/button', '--variant', 'a', '--product', 'acme', '--by', 'designer'),
    ).toBe(0);
    expect(lines.splice(-2)).toEqual([
      'components/button variant a: rejected',
      `  rejected by the designer at ${sketchOf().rejections?.['a']?.[0]?.decidedAt}`,
    ]);
    expect(
      await run(
        target,
        'reject',
        'components/button',
        '--variant',
        'a',
        '--reason',
        'too loud',
        '--by',
        'designer',
        '--product',
        'acme',
      ),
    ).toBe(0);
    expect(lines.pop()).toContain(': too loud');
    expect(await run(target, 'list')).toBe(0);
    expect(lines.slice(-2)[0]).toBe('acme  components/button  in progress  a, b, rejected a');
    expect(
      await run(
        target,
        'reopen',
        'components/button',
        '--variant',
        'a',
        '--reason',
        'worth a look',
        '--by',
        'designer',
        '--product',
        'acme',
      ),
    ).toBe(0);
    expect(lines.splice(-3).map((line) => line.replace(/ at \d\S+?Z/u, ''))).toEqual([
      'components/button variant a: live',
      '  rejected by the designer: too loud',
      '  reopened by the designer: worth a look',
    ]);
    expect(await write(target, 'reopen', 'components/button', '--variant', 'a', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe('components/button variant a is not rejected');
    expect(sketchOf().rejections?.['a']).toEqual([
      {
        by: 'designer',
        decidedAt: expect.any(String),
        reason: 'too loud',
        reasonBy: 'designer',
        reopened: { by: 'designer', decidedAt: expect.any(String), reason: 'worth a look' },
      },
    ]);
  });

  describe('variant decisions', () => {
    const opened = async () => {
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
        '--note',
        'n',
        '--product',
        'acme',
      );

      return { target, lines };
    };
    const withdraw = (target: string, ...rest: string[]) =>
      run(target, 'withdraw', 'components/button', '--variant', 'b', '--product', 'acme', ...rest);
    const sketchOf = (target: string) =>
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      }) as Sketch;

    const markLegacyWithdrawal = (target: string) => {
      const file = join(target, DESIGN_DIR, 'acme/sketches/components-button/sketch.json');
      const written = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;

      writeFileSync(
        file,
        JSON.stringify({
          ...written,
          rejections: {
            b: [
              {
                by: 'agent',
                decidedAt: '2026-12-06T00:00:00.000Z',
                status: 'withdrawn',
                withdrawnBy: 'claude-opus-5-5',
                reason: 'zurückgezogen',
                reasonBy: 'agent',
              },
            ],
          },
        }),
      );
    };

    // Agents redraw look-alikes so the designer can compare every requested variant.
    it('does not expose a withdraw command to the agent who drew the variant', async () => {
      const { target, lines } = await opened();

      expect(await withdraw(target, '--by', 'claude-opus-5-5')).toBe(2);
      expect(lines).toContain('unknown sketch command "withdraw"');
      expect(lines.join('\n')).not.toContain('sketch withdraw <layer>');
      expect(sketchOf(target).rejections).toBeUndefined();
    });

    it('reserves rejection for the designer', async () => {
      const { target, lines } = await opened();

      expect(
        await run(
          target,
          'reject',
          'components/button',
          '--variant',
          'b',
          '--product',
          'acme',
          '--by',
          'claude-opus-5-5',
        ),
      ).toBe(1);
      expect(lines.at(-1)).toContain('only the designer can reject');
      expect(sketchOf(target).rejections).toBeUndefined();
    });

    it('lists an old withdrawn variant as live', async () => {
      const { target, lines } = await opened();

      markLegacyWithdrawal(target);
      expect(await run(target, 'list')).toBe(0);
      expect(lines.join('\n')).not.toContain('withdrawn');
      expect(await write(target, 'variant', 'components/button', 'b', '--from', 'a', '--product', 'acme')).toBe(0);
    });

    it('checks the renders of an old withdrawn variant', async () => {
      const { target, lines } = await opened();

      await write(target, 'hold', 'components/button', '--until', 'the round is picked', '--product', 'acme');
      markLegacyWithdrawal(target);
      vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
      vi.mocked(renderIssuesOf).mockImplementationOnce(async ({ jobs }) => ({
        issues: jobs
          .filter((job) => job.sketch?.variant === 'b')
          .map((job) => ({
            rule: 'CLIPPED',
            product: job.product,
            part: 'components/button',
            state: 'default',
            size: 'fitted',
            path: 'button',
            detail: 'clipped',
            sketch: job.sketch,
          })),
        warnings: [],
        grids: [],
        drawn: [],
      }));

      expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
      expect(lines.some((line) => line.startsWith('WARNING') && line.includes('CLIPPED'))).toBe(true);
      expect(lines.some((line) => line.startsWith('NOTE components/button b: withdrawn'))).toBe(false);
    });
  });

  it('checks no rejected variant either: it gets the same NOTE line', async () => {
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
      '--note',
      'n',
      '--product',
      'acme',
    );
    await write(target, 'hold', 'components/button', '--until', 'the round is picked', '--product', 'acme');
    expect(
      await run(target, 'reject', 'components/button', '--variant', 'b', '--by', 'designer', '--product', 'acme'),
    ).toBe(0);
    vi.mocked(renderIssuesOf).mockImplementationOnce(async ({ jobs }) => ({
      issues: jobs
        .filter((job) => job.sketch?.variant === 'b')
        .map((job) => ({
          rule: 'CLIPPED',
          product: job.product,
          part: 'components/button',
          state: 'default',
          size: 'fitted',
          path: 'button',
          detail: 'clipped',
          sketch: job.sketch,
        })),
      warnings: [],
      grids: [],
      drawn: [],
    }));

    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines.some((line) => line.includes('CLIPPED'))).toBe(false);
    expect(lines).toContain('NOTE components/button b: rejected, not checked');
  });

  it('refuses a reject with a personal name as the author', async () => {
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
      await run(target, 'reject', 'components/button', '--variant', 'a', '--by', PERSON, '--product', 'acme'),
    ).toBe(1);
    expect(lines.at(-1)).toContain('only the designer can reject');
    expect(
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      })?.['rejections' as never],
    ).toBeUndefined();
  });

  it('refuses to merge a rejected variant', async () => {
    const target = acme();
    const lines = output();
    const dir = join(target, DESIGN_DIR, 'acme/sketches/components-button');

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

    const file = JSON.parse(readFileSync(join(dir, 'sketch.json'), 'utf8')) as Record<string, unknown>;

    writeFileSync(
      join(dir, 'sketch.json'),
      JSON.stringify({
        ...file,
        status: 'ready',
        decision: { kind: 'pick', variant: 'a', decidedAt: 'now' },
        rejections: { a: [{ by: 'designer', decidedAt: 'now', reason: 'too loud' }] },
      }),
    );

    expect(await write(target, 'merge', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe('components/button variant a is rejected by the designer: too loud - reopen it first');
    expect(existsSync(dir)).toBe(true);
  });

  it('reports on the variant --variant names and records the author', async () => {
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

    expect(await write(target, 'report', 'components/button', 'variant', 'b', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toContain(
      'usage: sketch report <layer>/<name> --variant <key> --by <model id> (<text> | --done)',
    );
    expect(await write(target, 'report', 'components/button', '--variant', 'c', 'phone', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe('components/button has no variant "c" - it has a, b');
    expect(
      await run(
        target,
        'report',
        'components/button',
        '--variant',
        'b',
        '--by',
        'gpt-5.6-sol',
        'phone',
        '--product',
        'acme',
      ),
    ).toBe(0);
    expect(await write(target, 'report', 'components/button', '--variant', 'b', 'desktop', '--product', 'acme')).toBe(
      0,
    );
    expect(await run(target, 'list', '--json')).toBe(0);
    expect(JSON.parse(lines.pop() ?? '')[0].variantInfo).toEqual({
      a: { authors: ['claude-opus-5-5'], round: 'r1', session: expect.any(String) },
      b: { authors: ['claude-opus-5-5', 'gpt-5.6-sol'], round: 'r1', session: expect.any(String) },
    });
  });

  it('ends the live report of a variant with --done', async () => {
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
    await write(target, 'report', 'components/button', '--variant', 'b', 'phone', '--product', 'acme');

    const sketch = findSketch({
      productDir: join(target, DESIGN_DIR, 'acme'),
      product: 'acme',
      sketch: { layer: 'components', name: 'button' },
    }) as Sketch;

    expect(await write(target, 'report', 'components/button', '--variant', 'a', '--done', '--product', 'acme')).toBe(0);
    expect(lines.pop()).toBe('components/button variant a marked done');
    expect(readSketchReport({ checkout: target, sketch })?.variant).toBe('b');

    expect(await write(target, 'report', 'components/button', '--variant', 'b', '--done', '--product', 'acme')).toBe(0);
    expect(lines.pop()).toBe('components/button variant b marked done');
    expect(readSketchReport({ checkout: target, sketch })).toBeNull();
  });
});
