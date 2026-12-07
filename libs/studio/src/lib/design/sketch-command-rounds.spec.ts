import {
  acme,
  actualRender,
  gitRepo,
  output,
  realTools,
  resetSketchMocks,
  run,
  sameButton,
  write,
} from './sketch-command.fixtures';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aktuellPlaceholderWarnings, variantChangesShown } from './ready-shots';
import { holdTargetEndOf } from './system/sketch/merged-parts';
import { THEMING_TEXT } from './system/theming-text';
import { renderIssuesOf } from './system/render-check';
import { findSketch, requestRound, Sketch } from './system/sketch/sketch';
import { inboxOf, inboxText } from './system/comments/inbox';
import { DESIGN_DIR, readConfig } from './design-config';
import { gitSpawn } from '@ethlete/cli-core/git-test-env.fixtures';

const wideHero = (target: string, attributes: string) => {
  writeFileSync(
    join(target, DESIGN_DIR, 'acme/sketches/elements-hero/a/elements/hero/hero.ts'),
    `import { definePart, drawing, html } from '@design-system';

export default definePart({
  note: 'A hero.',
  describe: { default: 'at rest' },
  states: { default: {} },
  render: () => drawing({ body: html\`<button data-et-control="save" ${attributes} style="width: 60px">Save the draft now</button>\`, styles: '' }),
});
`,
  );
};

describe('designSketch', { timeout: 120_000 }, () => {
  afterEach(resetSketchMocks);
  afterEach(() => vi.unstubAllEnvs());

  it('refuses a new round without a note, and ready until the round has one', async () => {
    const target = acme();
    const lines = output();

    expect(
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
        '--product',
        'acme',
      ),
    ).toBe(1);
    expect(lines.pop()).toBe(
      '--round needs --note "<what the round shows>" - sketch ready refuses a round without a note',
    );
    expect(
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
      ),
    ).toBe(0);
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toContain('round r1 has no note - set it with: sketch round components/button r1 --note');
    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines.pop()).toBe('check ok - ready will refuse 1 (see above)');
    expect(lines).toContainEqual(
      expect.stringMatching(/^ready will refuse: components\/button round r1 has no note - set it with:/u),
    );
    expect(await write(target, 'round', 'components/button', 'r1', '--note', 'pill', '--product', 'acme')).toBe(0);
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
  });

  it('refuses ready while the round note reports a refusal to agents instead of saying what the round shows', async () => {
    const target = acme();
    const lines = output();

    expect(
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
        'Call 3 abgelehnt: Fülltext im Spaltenkopf',
        '--product',
        'acme',
      ),
    ).toBe(0);
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toContain(
      'note names a call or round number: the user reads the round note as the column head',
    );
    expect(await write(target, 'round', 'components/button', 'r1', '--note', 'pill', '--product', 'acme')).toBe(0);
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
  });

  it('refuses ready on a product with a source design until the sketch records its cases', async () => {
    const target = acme();
    const lines = output();
    const configFile = join(target, DESIGN_DIR, 'config.json');
    const config = JSON.parse(readFileSync(configFile, 'utf8')) as { products: Record<string, object> };

    config.products['acme'] = { ...config.products['acme'], source: '~/alter-katalog' };
    writeFileSync(configFile, JSON.stringify(config));

    expect(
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
      ),
    ).toBe(0);
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(
      'components/button records no cases of the source design ~/alter-katalog: run sketch cases components/button <state,state> --product acme --by <model id> with every case it shows of this part (phone and desktop width, hover, focus, the longest text, each badge) - ready refuses until they are recorded',
    );
    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).toContainEqual(
      expect.stringMatching(/^ready will refuse: components\/button records no cases of the source design/u),
    );
    expect(await write(target, 'cases', 'components/button', 'default', '--product', 'acme')).toBe(0);
    expect(
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      }),
    ).toMatchObject({ cases: ['default'] });
    expect(
      await write(target, 'cases', 'components/button', '--not', '3D', '--reason', 'next round', '--product', 'acme'),
    ).toBe(1);
    expect(
      await write(target, 'cases', 'components/button', '--not', '3D', '--reason', 'no 3D titles', '--product', 'acme'),
    ).toBe(0);
    expect(
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      }),
    ).toMatchObject({ cases: ['default'], notCases: [{ value: '3D', reason: 'no 3D titles' }] });
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
  });

  it('readies elements/variant-cell@cut-edge without dismissed cases for its screen control (B1110)', async () => {
    const target = acme();
    const lines = output();
    const part = 'elements/variant-cell';
    const sketch = `${part}@cut-edge`;
    const product = ['--product', 'acme'];
    const baseDir = join(target, DESIGN_DIR, 'acme', part);
    const statesOf = (states: string[]) => `import { definePart, drawing } from '@design-system';
export default definePart({
  note: 'One state of a sketch variant in the sketch matrix.',
  controls: { screen: { kind: 'button', input: ['pointer', 'keyboard'] } },
  states: ${JSON.stringify(Object.fromEntries(states.map((state) => [state, { state }])))},
  describe: ${JSON.stringify(Object.fromEntries(states.map((state) => [state, `The ${state} cell.`])))},
  render: ({ state }) => drawing({
    body: '<div>' + state + '<button data-sk-screen-toggle data-et-control="screen" data-et-action="emit:screenToggle">Show whole screen</button></div>',
    styles: '',
  }),
});`;
    const base = [
      'changed',
      'unchanged',
      'loading',
      'loading-small',
      'cropped',
      'moved',
      'crop-toggle',
      'whole-toggle',
    ];

    mkdirSync(baseDir, { recursive: true });
    writeFileSync(join(baseDir, 'variant-cell.ts'), statesOf(base));
    expect(
      await write(target, 'new', sketch, '--variants', 'a', '--note', 'Show which edges are cut.', ...product),
    ).toBe(0);
    writeFileSync(
      join(target, DESIGN_DIR, 'acme/sketches/elements-variant-cell.cut-edge/a', part, 'variant-cell.ts'),
      statesOf([...base, 'cut-top-left', 'cut-bottom-right']),
    );
    expect(await write(target, 'cases', sketch, 'cut-top-left', ...product)).toBe(0);

    expect(await write(target, 'ready', sketch, ...product)).toBe(1);
    expect(lines.join('\n')).toContain(`${sketch} a: no state draws hover, focus`);

    for (const entry of ['hover', 'Focus']) {
      expect(
        await write(
          target,
          'cases',
          sketch,
          '--not',
          entry,
          '--reason',
          'The crop review covers the cut edges at rest.',
          ...product,
        ),
      ).toBe(0);
    }

    lines.length = 0;
    expect(await write(target, 'ready', sketch, ...product), lines.join('\n')).toBe(0);
    expect(lines.join('\n')).toContain(`${sketch} is ready`);
  });

  it('rewrites the note of a round of a ready sketch with note --round and keeps it ready', async () => {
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
      '--round',
      'Pill',
      '--note',
      'pill',
      '--product',
      'acme',
    );
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(write(target, 'note', 'components/button', '--round', 'r9', 'x', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe('components/button has no round "r9" - it has r1');
    expect(write(target, 'note', 'components/button', '--round', 'r1', 'b Die Marke', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(
      'a round note that starts with variant b reads as its note: write it with sketch note components/button b <text>',
    );
    expect(write(target, 'note', 'components/button', '--round', 'r1', 'Pille', 'rund', '--product', 'acme')).toBe(0);
    expect(lines.pop()).toBe('components/button round r1: Pille rund');
    expect(
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      }),
    ).toMatchObject({ status: 'ready', rounds: [{ key: 'r1', note: 'Pille rund' }] });
  });

  it('names the next steps after sketch new, the cases to draw as states, and says report --done is not needed yet', async () => {
    const target = acme();
    const lines = output();

    expect(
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
      ),
    ).toBe(0);

    const next = lines.slice(lines.indexOf('Next:'));

    expect(next).toEqual([
      'Next:',
      expect.stringContaining('sketch report components/button --product acme --variant a --by <model id> "'),
      expect.stringContaining('sketch round components/button r1 --product acme --note'),
      expect.stringMatching(
        /^ {2}before ready, draw a state per case the old design or the brief shows of this part: .*pressed.*desktop.*phone.*scrolled.*without an image.*longest text/u,
      ),
      '  sketch cases components/button --product acme <state,state> --by <model id>   record those cases first: ready then refuses a variant without a state per case',
      '  sketch check components/button --product acme',
      '  shot components/button --states --variants --product acme   look at it: ready refuses a pixel diff without a viewed shot',
      '  sketch ready components/button --product acme --by <model id>',
      expect.stringMatching(/sketch report .* --done .*none is needed now/u),
      expect.stringContaining('et design commit-hunks <file> --part components/button'),
      THEMING_TEXT,
    ]);
  });

  it('warns of a class two stylesheets of one part define, and still readies', async () => {
    const target = acme();

    output();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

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

    const folder = join(target, DESIGN_DIR, 'acme/sketches/components-button/b/components/button');
    const ts = join(folder, 'button.ts');

    writeFileSync(join(folder, 'extra.css'), '.acme-button { color: red; }');
    writeFileSync(join(folder, 'button.css'), '.acme-button { color: blue; }');
    writeFileSync(
      ts,
      `import extra from './extra.css?inline';\n${readFileSync(ts, 'utf8')}\nexport const extraStyles = extra;\n`,
    );

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('b: WARNING components/button: .acme-button is defined in'),
    );
  });

  it('takes a held sketch out of ready, refuses ready with the until text, and readies it after release', async () => {
    const target = acme();
    const lines = output();
    const productDir = join(target, DESIGN_DIR, 'acme');
    const sketch = { layer: 'components', name: 'button' } as const;
    const statusOf = () => (findSketch({ productDir, product: 'acme', sketch }) as Sketch).status;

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
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(statusOf()).toBe('ready');

    expect(
      await write(target, 'hold', 'components/button', '--until', 'the radius token lands', '--product', 'acme'),
    ).toBe(0);
    expect(lines.pop()).toBe(
      'components/button is held until: the radius token lands - back in progress, out of the merge queue',
    );
    expect(statusOf()).toBe('in progress');

    expect(await run(target, 'list', '--product', 'acme')).toBe(0);
    expect(lines).toContain('acme  components/button  in progress  a, held until: the radius token lands');

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(
      'components/button is held until: the radius token lands - make the change, then run `et design sketch release components/button --by <name>`',
    );
    expect(statusOf()).toBe('in progress');

    expect(await write(target, 'release', 'components/button', '--product', 'acme')).toBe(0);
    expect(findSketch({ productDir, product: 'acme', sketch })).not.toHaveProperty('hold');
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(statusOf()).toBe('ready');
  });

  it('holds a sketch on another sketch and tells when that sketch is discarded', async () => {
    const target = acme();
    const productDir = join(target, DESIGN_DIR, 'acme');
    const held = () =>
      findSketch({ productDir, product: 'acme', sketch: { layer: 'elements', name: 'hero' } }) as Sketch;

    output();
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
    await write(target, 'new', 'elements/hero', '--variants', 'a', '--note', 'n', '--product', 'acme');

    expect(await write(target, 'hold', 'elements/hero', '--until-sketch', 'pages/none', '--product', 'acme')).toBe(1);
    expect(
      await write(target, 'hold', 'elements/hero', '--until-sketch', 'components/button', '--product', 'acme'),
    ).toBe(0);
    expect(held().hold).toMatchObject({
      until: 'the sketch components/button',
      untilSketch: { target: 'components/button' },
    });
    expect(holdTargetEndOf(held())).toBeNull();

    expect(await write(target, 'discard', 'components/button', '--reason', 'dropped', '--product', 'acme')).toBe(0);
    expect(holdTargetEndOf(held())).toBe('discarded');
  });

  // flow-spec "## Discard": Verwerfen needs a reason (required field).
  it('refuses sketch discard without a reason and keeps the sketch', async () => {
    const target = acme();
    const lines = output();
    const dir = join(target, DESIGN_DIR, 'acme/sketches/elements-hero');

    await write(target, 'new', 'elements/hero', '--variants', 'a', '--note', 'n', '--product', 'acme');

    expect(await write(target, 'discard', 'elements/hero', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toContain('--reason');
    expect(await write(target, 'discard', 'elements/hero', '--reason', '  ', '--product', 'acme')).toBe(1);
    expect(existsSync(dir)).toBe(true);
  });

  it('refuses ready while a variant drops a state of the part', async () => {
    const target = acme();
    const lines = output();
    const button = join(target, DESIGN_DIR, 'acme/sketches/components-button/b/components/button/button.ts');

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
    writeFileSync(button, readFileSync(button, 'utf8').replace(/, long: \{[^}]*\}/u, ''));

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(
      'components/button b: STATES .ethlete/design/acme/sketches/components-button/b/components/button/button.ts: drops the state long that components/button has in acme - a variant keeps every state of the part\ncomponents/button has problems - fix them before ready',
    );
  });

  it('refuses ready and fails check while the closure of a variant keeps an unused import', async () => {
    const target = acme();
    const lines = output();
    const button = join(target, DESIGN_DIR, 'acme/sketches/components-button/b/components/button/button.ts');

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
    writeFileSync(button, `import { readFileSync } from 'fs';\n${readFileSync(button, 'utf8')}`);

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(
      'components/button b: UNUSED .ethlete/design/acme/sketches/components-button/b/components/button/button.ts: imports readFileSync but never uses it - remove the import\ncomponents/button has problems - fix them before ready',
    );
    lines.length = 0;
    expect(await run(target, 'check', 'components/button', '--fix', '--product', 'acme')).toBe(1);
    expect(lines).toContain(
      'components/button b: UNUSED .ethlete/design/acme/sketches/components-button/b/components/button/button.ts: imports readFileSync but never uses it - remove the import',
    );
  });

  it('refuses ready and fails check while a variant is not formatted', async () => {
    const target = acme();
    const lines = output();
    const css = join(target, DESIGN_DIR, 'acme/sketches/components-button/b/components/button/button.css');

    rmSync(join(target, '.prettierignore'));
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
    writeFileSync(css, `${readFileSync(css, 'utf8')}\n.acme-button   {   }\n`);

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.join('\n')).toContain('FORMAT');
    expect(lines.join('\n')).toContain('sketch check components/button --fix');
    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(1);
    lines.length = 0;
    await write(target, 'hold', 'components/button', '--until', 'the round is picked', '--product', 'acme');
    expect(await run(target, 'check', 'components/button', '--fix', '--product', 'acme')).toBe(0);
    expect(lines.join('\n')).not.toContain('FORMAT');
  }, 30_000);

  it.each([{ repo: true }, { repo: false }])(
    'leaves the generated tsconfig out of the format check and still flags a tracked file (git repo $repo)',
    async ({ repo }) => {
      realTools.typecheck = true;

      const target = acme();
      const lines = output();
      const variant = join(target, DESIGN_DIR, 'acme/sketches/components-button/b');
      const css = join(variant, 'components/button/button.css');

      rmSync(join(target, '.prettierignore'));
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
      if (repo) gitRepo(target);
      writeFileSync(join(variant, 'tsconfig.json'), '{   "extends":"../../../../tsconfig.json"   }');

      await run(target, 'check', 'components/button', '--product', 'acme');

      expect(lines.join('\n')).not.toContain('FORMAT');

      writeFileSync(css, `${readFileSync(css, 'utf8')}\n.acme-button   {   }\n`);

      expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(1);
      expect(lines.join('\n')).toContain('FORMAT');
      expect(lines.join('\n')).not.toContain('tsconfig.json: is not formatted');
    },
    30_000,
  );

  it('writes new and added variants and sketch.json in the format the checkout holds them to', async () => {
    const target = acme();
    const lines = output();
    const product = join(target, DESIGN_DIR, 'acme');

    rmSync(join(target, '.prettierignore'));
    writeFileSync(join(target, '.prettierrc'), '{ "printWidth": 40 }\n');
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
    await write(target, 'variant', 'components/button', 'c', '--from', 'a', '--product', 'acme');

    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines.join('\n')).not.toContain('FORMAT');
    expect(readFileSync(join(product, 'sketches/components-button/sketch.json'), 'utf8')).toContain(
      '"authors": ["claude-opus-5-5"]',
    );
  }, 30_000);

  it('keeps the note --variant-note names in sketch.json and leaves the merged note in the part file', async () => {
    const target = acme();
    const lines = output();
    const fileOf = (variant: string) =>
      join(target, DESIGN_DIR, `acme/sketches/components-button/${variant}/components/button/button.ts`);

    expect(
      await write(
        target,
        'new',
        'components/button',
        '--override',
        '--reason',
        'own look',
        '--variants',
        'a,b',
        '--variant-note',
        'z=x',
        '--product',
        'acme',
      ),
    ).toBe(1);
    expect(lines.pop()).toContain('--variant-note needs <variant>=<text>');
    expect(
      await write(
        target,
        'new',
        'components/button',
        '--override',
        '--reason',
        'own look',
        '--variants',
        'a,b',
        '--variant-note',
        'a=Pill shape',
        '--variant-note',
        "b=Square, it's flat",
        '--product',
        'acme',
      ),
    ).toBe(0);
    expect(readFileSync(fileOf('a'), 'utf8')).toContain("note: 'Pill shape, because Acme rounds every action.'");
    expect(readFileSync(fileOf('b'), 'utf8')).toContain("note: 'Pill shape, because Acme rounds every action.'");
    const sketch = findSketch({
      productDir: join(target, DESIGN_DIR, 'acme'),
      product: 'acme',
      sketch: { layer: 'components', name: 'button' },
    }) as Sketch;

    expect(sketch.variantInfo).toMatchObject({
      a: { note: 'Pill shape' },
      b: { note: "Square, it's flat" },
    });
  });

  it('lists the shared files a page sketch moves out of the part', async () => {
    const target = acme();
    const lines = output();
    const part = join(target, DESIGN_DIR, 'acme/components/button/shared');
    mkdirSync(part, { recursive: true });
    writeFileSync(join(part, 'data.ts'), 'export const rows = [];\n');
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a',
      '--product',
      'acme',
    );

    expect(lines.slice(lines.indexOf('Next:') - 2, lines.indexOf('Next:'))).toEqual([
      '  shared by every variant, imported as @shared/<path>; edit it here, not in a copy:',
      `    ${DESIGN_DIR}/acme/sketches/components-button/shared/data.ts`,
    ]);
  });

  it('takes the product that holds the sketch when --product is missing', async () => {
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
      'n',
      '--product',
      'acme',
    );
    await write(target, 'hold', 'components/button', '--until', 'the round is picked', '--product', 'acme');

    expect(await write(target, 'variant', 'components/button', 'b', '--from', 'a')).toBe(0);
    expect(lines.pop()).toContain('acme/sketches/components-button/b/');
    expect(await run(target, 'check', 'components/button')).toBe(0);
    expect(await run(target, 'check')).toBe(0);
    expect(await write(target, 'variant', 'components/card', 'b', '--from', 'a')).toBe(1);
    expect(lines.pop()).toContain('more than one product - pass --product');
  }, 30_000);

  it('adds every variant of a comma list, the first one opening the round', async () => {
    const target = acme();
    const lines = output();
    const variant = (...argv: string[]) => write(target, 'variant', 'components/button', ...argv, '--product', 'acme');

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

    expect(variant('d,a', '--from', 'a')).toBe(1);
    expect(lines.pop()).toBe('components/button already has a variant "a"');
    expect(variant('d,E', '--from', 'a')).toBe(1);
    expect(lines.pop()).toContain('"E" is no variant name');
    expect(variant('d,e,f', '--from', 'a', '--round', 'Mixed', '--note', 'a won')).toBe(0);
    expect(await run(target, 'list', '--json')).toBe(0);
    expect(JSON.parse(lines.pop() ?? '')[0]).toMatchObject({
      variants: ['a', 'b', 'd', 'e', 'f'],
      rounds: [
        { key: 'r1', lost: 'a won' },
        { key: 'r2', title: 'Mixed' },
      ],
      variantInfo: { d: { round: 'r2' }, e: { round: 'r2' }, f: { round: 'r2' } },
    });
  });

  it('lists the creator sessions of new rounds and variants even when they share the same model', async () => {
    const target = acme();
    const lines = output();
    const command = (...args: string[]) => write(target, ...args, '--product', 'acme');
    const part = 'components/button';

    vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'client-session');
    vi.stubEnv('CODEX_THREAD_ID', 'maintainer-session');
    expect(
      await command('new', part, '--override', '--reason', 'own look', '--variants', 'a,b', '--note', 'Pill'),
    ).toBe(0);

    vi.stubEnv('CLAUDE_CODE_SESSION_ID', '');
    expect(await command('variant', part, 'c', '--from', 'a')).toBe(0);
    expect(await command('variant', part, 'd,e', '--from', 'c', '--round', 'Square', '--note', 'Pill lost')).toBe(0);

    vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'client-session');
    expect(await command('round', part, 'r2', '--note', 'Square corners')).toBe(0);
    expect(await run(target, 'list', '--json')).toBe(0);
    expect(JSON.parse(lines.pop() ?? '')[0]).toMatchObject({
      rounds: [
        { key: 'r1', session: 'client-session', author: 'claude-opus-5-5' },
        { key: 'r2', session: 'maintainer-session', author: 'claude-opus-5-5', note: 'Square corners' },
      ],
      variantInfo: {
        a: { authors: ['claude-opus-5-5'], round: 'r1', session: 'client-session' },
        b: { authors: ['claude-opus-5-5'], round: 'r1', session: 'client-session' },
        c: { authors: ['claude-opus-5-5'], round: 'r1', session: 'maintainer-session' },
        d: { authors: ['claude-opus-5-5'], round: 'r2', session: 'maintainer-session' },
        e: { authors: ['claude-opus-5-5'], round: 'r2', session: 'maintainer-session' },
      },
    });
  });

  it('records the author of every variant that new, variant and ready write', async () => {
    const target = acme();
    const lines = output();

    await run(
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
      '--by',
      'gpt-5.6-sol',
      '--product',
      'acme',
    );
    await run(
      target,
      'variant',
      'components/button',
      'c',
      '--from',
      'a',
      '--by',
      'claude-opus-5-5',
      '--product',
      'acme',
    );
    await run(
      target,
      'variant',
      'components/button',
      'd',
      '--from',
      'a',
      '--by',
      'claude-opus-5-5',
      '--product',
      'acme',
    );

    const file = join(target, DESIGN_DIR, 'acme/sketches/components-button/sketch.json');
    const stored = JSON.parse(readFileSync(file, 'utf8'));
    writeFileSync(file, JSON.stringify({ ...stored, variantInfo: { ...stored.variantInfo, d: { round: 'r1' } } }));

    expect(await run(target, 'ready', 'components/button', '--by', 'gpt-5.6-terra', '--product', 'acme')).toBe(0);
    expect(await run(target, 'list', '--json')).toBe(0);
    expect(JSON.parse(lines.pop() ?? '')[0].variantInfo).toEqual({
      a: { authors: ['gpt-5.6-sol'], round: 'r1', session: expect.any(String) },
      b: { authors: ['gpt-5.6-sol'], round: 'r1', session: expect.any(String) },
      c: { authors: ['claude-opus-5-5'], round: 'r1', session: expect.any(String) },
      d: { authors: ['gpt-5.6-terra'], round: 'r1' },
    });
  });

  it('names the start command when sketch variant finds no open sketch', async () => {
    const lines = output();

    expect(await write(acme(), 'variant', 'components/button', 'c', '--from', 'a', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(
      'NO SKETCH on components/button in acme - start one with: sketch new components/button --variants a,b,c --round "<title>"',
    );
  });

  it('stores the note sketch new takes as the note of the first round', async () => {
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
      '--round',
      'Pill',
      '--note',
      'pill or square',
      '--product',
      'acme',
    );

    expect(await run(target, 'list', '--json')).toBe(0);
    expect(JSON.parse(lines.pop() ?? '')[0].rounds).toMatchObject([
      { key: 'r1', title: 'Pill', note: 'pill or square' },
    ]);
  });

  it('adds a variant from another, in the running round or a new one', async () => {
    const target = acme();
    const lines = output();
    const variant = (...argv: string[]) => write(target, 'variant', 'components/button', ...argv, '--product', 'acme');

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
      'Pill or square',
      '--note',
      'two shapes',
      '--product',
      'acme',
    );

    expect(variant('c')).toBe(1);
    expect(lines.pop()).toContain('usage: sketch variant <layer>/<name> <variant>[,<variant>…] --from <variant>');
    expect(variant('c', '--from', 'a', '--round', 'Combined')).toBe(1);
    expect(lines.pop()).toContain('usage: sketch variant');
    expect(variant('c', '--from', 'z')).toBe(1);
    expect(lines.pop()).toBe('components/button has no variant "z" - it has a, b');
    expect(
      variant(
        'c',
        '--from',
        'a',
        '--round',
        'Combined',
        '--note',
        'the user wants a with b',
        '--round-note',
        'a with b',
      ),
    ).toBe(0);
    expect(lines.slice(-3)).toEqual([
      'why round r1 Pill or square lost: the user wants a with b',
      'components/button in progress: variant c from a in round r2',
      `  c: ${DESIGN_DIR}/acme/sketches/components-button/c/components/button/button.ts  assets: ${DESIGN_DIR}/acme/sketches/components-button/c/assets/`,
    ]);
    expect(variant('d', '--from', 'c')).toBe(0);
    expect(lines.splice(-2)).toEqual([
      'components/button in progress: variant d from c in round r2',
      `  d: ${DESIGN_DIR}/acme/sketches/components-button/d/components/button/button.ts  assets: ${DESIGN_DIR}/acme/sketches/components-button/d/assets/`,
    ]);
    expect(await run(target, 'list', '--json')).toBe(0);
    expect(JSON.parse(lines.pop() ?? '')[0]).toMatchObject({
      variants: ['a', 'b', 'c', 'd'],
      rounds: [
        { key: 'r1', title: 'Pill or square', lost: 'the user wants a with b' },
        { key: 'r2', title: 'Combined', note: 'a with b' },
      ],
      variantInfo: { a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r2' }, d: { round: 'r2' } },
    });
  });

  it('marks the open comments on the variant a new round starts from addressed in that round', async () => {
    const target = acme();
    const lines = output();
    const comments = join(target, DESIGN_DIR, 'acme/comments');
    const comment = (id: string, sketch?: { target: string; variant: string; createdAt: string }) => {
      const file = join(comments, `${id}.json`);

      writeFileSync(
        file,
        JSON.stringify({
          part: 'components/button',
          state: 'default',
          size: 'phone',
          text: 'Rounder.',
          createdAt: '2026-10-27T10:00:00Z',
          ...(sketch ? { sketch } : {}),
        }),
      );

      return file;
    };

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
    mkdirSync(comments, { recursive: true });

    const { createdAt } = findSketch({
      productDir: join(target, DESIGN_DIR, 'acme'),
      product: 'acme',
      sketch: { layer: 'components', name: 'button' },
    }) as Sketch;
    const onA = comment('on-a', { target: 'components/button', variant: 'a', createdAt });
    const onB = comment('on-b', { target: 'components/button', variant: 'b', createdAt });
    const onPart = comment('on-part');

    expect(await write(target, 'variant', 'components/button', 'c', '--from', 'b', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(
      [
        'components/button has 2 open comment(s) - a variant that answers them starts a new round:',
        '  on-a on a: Rounder.',
        '  on-b on b: Rounder.',
        'sketch variant components/button c --from <variant> --round "<title>" --note "<why the running round lost>" --round-note "<what the new round shows>"',
        'if the variant answers none of them, close each first with: inbox done <id> --note <text>',
      ].join('\n'),
    );
    expect(existsSync(join(target, DESIGN_DIR, 'acme/sketches/components-button/c'))).toBe(false);
    expect(existsSync(onB)).toBe(true);
    expect(
      await write(
        target,
        'variant',
        'components/button',
        'd',
        '--from',
        'a',
        '--round',
        'Rounder',
        '--note',
        'too square',
        '--product',
        'acme',
      ),
    ).toBe(0);
    expect(lines.pop()).toBe('addressed 1 comment(s) on variant a in round r2: on-a');
    expect(JSON.parse(readFileSync(onA, 'utf8'))).toMatchObject({
      addressed: { by: 'agent', author: 'claude-opus-5-5', reason: 'round', round: 'r2', note: 'too square' },
    });
    expect(JSON.parse(readFileSync(onB, 'utf8'))).not.toHaveProperty('addressed');
    expect(JSON.parse(readFileSync(onPart, 'utf8'))).not.toHaveProperty('addressed');
  });

  // Flow spec lifecycle rule 3: "Neue Runde" turns the notes on a round, a variant and a cell into one request in the inbox.
  it('lists a requested new round in the inbox and answers all its notes with one round', async () => {
    const target = acme();
    const lines = output();
    const productDir = join(target, DESIGN_DIR, 'acme');
    const comments = join(productDir, 'comments');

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
    mkdirSync(comments, { recursive: true });

    const sketch = findSketch({
      productDir,
      product: 'acme',
      sketch: { layer: 'components', name: 'button' },
    }) as Sketch;
    const note = (id: string, place: object) => {
      const file = join(comments, `${id}.json`);

      writeFileSync(
        file,
        JSON.stringify({
          part: 'components/button',
          state: 'default',
          size: 'phone',
          text: 'Calmer.',
          createdAt: '2026-10-27T10:00:00Z',
          sketch: { target: 'components/button', createdAt: sketch.createdAt, ...place },
        }),
      );

      return file;
    };
    const files = [
      note('on-round', { variant: 'a', whole: true, round: 'r1' }),
      note('on-direction', { variant: 'b', whole: true }),
      join(comments, 'on-cell.json'),
    ];

    writeFileSync(
      files[2] as string,
      JSON.stringify({
        part: 'components/button',
        state: 'default',
        size: 'phone',
        point: { x: 4, y: 4 },
        text: 'Calmer.',
        createdAt: '2026-10-27T10:00:00Z',
        sketch: { target: 'components/button', variant: 'b', createdAt: sketch.createdAt },
      }),
    );

    const requested = requestRound({ sketch, comments: ['on-cell', 'on-direction', 'on-round'] });

    expect(typeof requested).not.toBe('string');
    expect(inboxText(inboxOf({ target, config: readConfig(target) ?? {}, products: ['acme'] }), 'et design')).toContain(
      'acme  new round on components/button: answer comments on-cell, on-direction, on-round in one new round',
    );
    expect(
      await write(
        target,
        'variant',
        'components/button',
        'c',
        '--from',
        'a',
        '--round',
        'Calmer',
        '--note',
        'too loud',
        '--product',
        'acme',
      ),
    ).toBe(0);
    expect(lines.pop()).toBe(
      'addressed 3 comment(s) of the requested new round in round r2: on-cell, on-direction, on-round',
    );
    for (const file of files)
      expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ addressed: { reason: 'round', round: 'r2' } });

    const answered = findSketch({ productDir, product: 'acme', sketch: { layer: 'components', name: 'button' } });

    expect(answered).not.toHaveProperty('roundRequest');
    expect((answered as Sketch).rounds.map(({ key }) => key)).toEqual(['r1', 'r2']);
  });

  it('opens, lists, previews, readies and discards a sketch', async () => {
    const target = acme();
    const lines = output();

    expect(
      await write(target, 'new', 'components/button', '--override', '--reason', 'own look', '--variants', 'a,b'),
    ).toBe(1);
    expect(lines.pop()).toBe('more than one product - pass --product <name>; config.json declares acme-base, acme.');
    expect(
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
      ),
    ).toBe(0);
    expect(lines.splice(lines.indexOf('Next:')).length).toBe(10);
    expect(lines.splice(-3)).toEqual([
      `components/button in progress: ${DESIGN_DIR}/acme/sketches/components-button with a, b`,
      `  a: ${DESIGN_DIR}/acme/sketches/components-button/a/components/button/button.ts  assets: ${DESIGN_DIR}/acme/sketches/components-button/a/assets/`,
      `  b: ${DESIGN_DIR}/acme/sketches/components-button/b/components/button/button.ts  assets: ${DESIGN_DIR}/acme/sketches/components-button/b/assets/`,
    ]);
    expect(await write(target, 'report', 'components/button', '--variant', 'b', 'phone', '--product', 'acme')).toBe(0);
    expect(await run(target, 'list')).toBe(0);
    expect(lines.slice(-2)).toEqual(['acme  components/button  in progress  a, b', '  r1    a, b  - n']);
    expect(await run(target, 'preview', 'components/button', 'a', '--product', 'acme', '--json')).toBe(0);
    expect(JSON.parse(lines.pop() ?? '')).toEqual({
      changed: ['components/button'],
      shared: [],
      affected: ['elements/hero', 'pages/home'],
    });
    expect(await write(target, 'merge', 'components/button', 'a', '--product', 'acme', '--note', 'x')).toBe(1);
    expect(lines.pop()?.split('\n')).toEqual([
      'sketch merge takes no variant argument ("a"): it merges the variant the user picked in Studio. Nothing merged, so --note "x" was not noted. Instead:',
      '  pick a yourself (pick merges it and takes no --note): sketch pick components/button --variant a --by <model id>',
      '  or merge a as a plan allows, with the note: sketch merge components/button --variant a --allowed-by <plan ref> --note "x" --by <model id>',
    ]);
    expect(await write(target, 'merge', 'components/button', 'a', 'b', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(
      'sketch merge takes one <layer>/<name>, not also "a b" - it merges the variant the user picked',
    );
    expect(await write(target, 'merge', 'components/button', '--product', 'acme', '--note', 'x')).toBe(1);
    expect(lines.pop()).toBe(
      'components/button is in progress - mark it ready before a merge: design sketch ready components/button --by <model id> --product acme',
    );
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines.splice(-2)).toEqual(['components/button is ready', 'auto-merge skipped: variant a changes default']);
    expect(await write(target, 'merge', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe('components/button has no pick - the user picks a variant in Studio before a merge');
    expect(await write(target, 'rebase', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines.pop()).toBe('components/button now compares with the product as it is');
    expect(await write(target, 'discard', 'components/button', '--reason', 'dropped', '--product', 'acme')).toBe(0);
    expect(existsSync(join(target, DESIGN_DIR, 'acme/sketches/components-button'))).toBe(false);
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe('NO SKETCH on components/button in acme');
  });

  it('names an agent pick a merge reuses, and drops it on rebase when no commit holds its merge', async () => {
    const target = acme();
    const lines = output();
    const sketchFile = join(target, DESIGN_DIR, 'acme/sketches/components-button/sketch.json');
    const withPick = () =>
      writeFileSync(
        sketchFile,
        JSON.stringify({
          ...JSON.parse(readFileSync(sketchFile, 'utf8')),
          decision: { kind: 'pick', variant: 'b', decidedAt: '2026-11-01T00:00:00.000Z', by: 'claude-sonnet-5-5' },
        }),
      );

    expect(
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
      ),
    ).toBe(0);
    withPick();
    expect(await write(target, 'merge', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines).toContain(
      'REUSED the pick of variant b by claude-sonnet-5-5 from 2026-11-01T00:00:00.000Z, recorded before this merge',
    );
    expect(await write(target, 'rebase', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).toContain(
      'DROPPED the pick of variant b by claude-sonnet-5-5 from 2026-11-01T00:00:00.000Z: no commit holds its merge',
    );
    expect(JSON.parse(readFileSync(sketchFile, 'utf8')).decision).toBeUndefined();
  });

  describe('rebasing a picked sketch', () => {
    const pickedHero = async (conflicting: 'a' | 'b') => {
      const target = acme();
      const lines = output();
      const product = join(target, DESIGN_DIR, 'acme');
      const sketchDir = join(product, 'sketches/elements-hero');
      const git = (...args: string[]) =>
        gitSpawn(['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: target, encoding: 'utf8' });
      const edit = (file: string, to: string) =>
        writeFileSync(file, readFileSync(file, 'utf8').replace('One featured film', to));

      git('init');
      git('add', '.');
      git('commit', '-m', 'base');
      await write(target, 'new', 'elements/hero', '--variants', 'a,b', '--product', 'acme');
      edit(join(sketchDir, `${conflicting}/elements/hero/hero.ts`), 'Variant film');
      edit(join(product, 'elements/hero/hero.ts'), 'Product film');

      const sketchFile = join(sketchDir, 'sketch.json');

      writeFileSync(
        sketchFile,
        JSON.stringify({
          ...JSON.parse(readFileSync(sketchFile, 'utf8')),
          decision: { kind: 'pick', variant: 'a', decidedAt: '2026-11-04T00:00:00.000Z', by: 'designer' },
        }),
      );

      return { target, lines };
    };

    it('keeps a conflict in a variant that is not the pick and rebases', async () => {
      const { target, lines } = await pickedHero('b');

      expect(await write(target, 'rebase', 'elements/hero', '--product', 'acme')).toBe(0);
      expect(lines.some((line) => /^KEPT b: .* \(not merged\)$/u.test(line))).toBe(true);
      expect(lines).toContain('elements/hero now compares with the product as it is');
    });

    it('still refuses a conflict in the picked variant', async () => {
      const { target, lines } = await pickedHero('a');

      expect(await write(target, 'rebase', 'elements/hero', '--product', 'acme')).toBe(1);
      expect(lines.join('\n')).toContain('elements/hero not rebased - port these by hand');
    });
  });

  it('refuses to discard the old/new sketch of a direct edit', async () => {
    const target = acme();
    const lines = output();

    expect(
      await write(target, 'new', 'elements/hero@edit', '--variants', 'old,new', '--note', 'n', '--product', 'acme'),
    ).toBe(0);
    expect(await write(target, 'discard', 'elements/hero@edit', '--reason', 'dropped', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toMatch(
      /^EDIT-DISCARD-REFUSED: elements\/hero@edit .* pick old to undo the edit or new to keep it$/u,
    );
    expect(existsSync(join(target, DESIGN_DIR, 'acme/sketches/elements-hero.edit'))).toBe(true);
  });

  it('checks each variant of the open sketches', async () => {
    const target = acme();
    const lines = output();

    await write(target, 'new', 'elements/hero', '--variants', 'a,b', '--note', 'n', '--product', 'acme');
    writeFileSync(
      join(target, DESIGN_DIR, 'acme/sketches/elements-hero/b/elements/hero/hero.css'),
      '.acme-hero { color: #fff; }',
    );

    expect(await run(target, 'check', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toContain('draw every variant');
    expect(lines.pop()).toBe(
      `elements/hero b: HARD-CODED-COLOUR ${DESIGN_DIR}/acme/sketches/elements-hero/b/elements/hero/hero.css: #fff outside foundations - use a foundations token`,
    );
  }, 120_000);

  it('reports a ready sketch whose variant changed since ready and leaves its sketch.json byte-equal', async () => {
    const target = acme();
    const warnings: string[] = [];

    output();
    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void warnings.push(String(line)));
    await write(target, 'new', 'elements/hero', '--variants', 'a', '--note', 'n', '--product', 'acme');

    const file = join(target, DESIGN_DIR, 'acme/sketches/elements-hero/sketch.json');
    const ready = {
      ...JSON.parse(readFileSync(file, 'utf8')),
      status: 'ready',
      readyContent: { a: 'judged-before' },
      mergeHold: { reason: 'r', at: '2026-11-11T00:00:00.000Z' },
    };

    writeFileSync(file, `${JSON.stringify(ready, null, 2)}\n`);

    const before = readFileSync(file, 'utf8');

    await run(target, 'check', 'elements/hero', '--product', 'acme');

    expect(readFileSync(file, 'utf8')).toBe(before);
    expect(warnings).toContain(
      'READY-STALE elements/hero: a changed since sketch ready judged it - run `et design sketch ready elements/hero --product acme` to judge it again',
    );
  }, 120_000);

  it('refuses sketch ready on a picked sketch whose variant changed, and with --reopen reports it back to in progress', async () => {
    const target = acme();
    const lines = output();

    await write(target, 'new', 'elements/hero', '--variants', 'a', '--note', 'n', '--product', 'acme');

    const file = join(target, DESIGN_DIR, 'acme/sketches/elements-hero/sketch.json');
    const picked = {
      ...JSON.parse(readFileSync(file, 'utf8')),
      status: 'ready',
      readyContent: { a: 'judged-before' },
      decision: { kind: 'pick', variant: 'a', decidedAt: '2026-11-11T00:00:00.000Z' },
    };

    writeFileSync(file, `${JSON.stringify(picked, null, 2)}\n`);

    const before = readFileSync(file, 'utf8');

    expect(await write(target, 'ready', 'elements/hero', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(
      'elements/hero is picked (variant a) and a changed since sketch ready judged it - nothing was recorded; add --reopen if the user asked for the change, else restore the files',
    );
    expect(readFileSync(file, 'utf8')).toBe(before);

    const recorded = JSON.parse(
      readFileSync(
        join(target, `.ethlete/cache/acme/ready-refusals/${encodeURIComponent('elements/hero')}.json`),
        'utf8',
      ),
    ) as { lines: string[] };

    expect(recorded.lines).toContain(
      'elements/hero is picked (variant a) and a changed since sketch ready judged it - nothing was recorded; add --reopen if the user asked for the change, else restore the files',
    );

    await write(target, 'ready', 'elements/hero', '--reopen', '--product', 'acme');

    expect(lines).toContain('elements/hero was ready; a changed since - back to in progress');
    expect(JSON.parse(readFileSync(file, 'utf8')).decision).toMatchObject({ kind: 'pick', variant: 'a' });
  }, 120_000);

  it('keeps a ready sketch ready on sketch ready when its files equal the commit of a stale hash', async () => {
    const target = acme();
    const lines = output();
    const warnings: string[] = [];
    const file = join(target, DESIGN_DIR, 'acme/sketches/components-button/sketch.json');

    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void warnings.push(String(line)));
    const git = gitRepo(target);

    writeFileSync(join(target, '.gitignore'), 'tsconfig.json\n');
    await sameButton(target);
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    writeFileSync(
      file,
      `${JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), readyContent: { a: 'stale-hash' } }, null, 2)}\n`,
    );
    git('add', '.');
    git('commit', '-m', 'ready');

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines.some((line) => String(line).includes('back to in progress'))).toBe(false);
    expect(lines).toContain('components/button is still ready');
    expect(JSON.parse(readFileSync(file, 'utf8')).readyContent.a).not.toBe('stale-hash');

    await run(target, 'check', 'components/button', '--product', 'acme');

    expect(warnings.filter((line) => line.startsWith('READY-STALE'))).toEqual([]);
  }, 120_000);

  it('fails a sketch whose embedded part changed in the product and names that part', async () => {
    const target = acme();
    const lines = output();

    await write(target, 'new', 'pages/home', '--variants', 'a', '--note', 'n', '--product', 'acme');
    writeFileSync(join(target, DESIGN_DIR, 'acme/elements/hero/hero.css'), '.acme-hero { padding: 0; }');

    expect(await run(target, 'check', '--product', 'acme')).toBe(1);
    expect(lines).toContain(
      'SKETCH-BASE-STALE acme pages/home: elements/hero changed since the sketch was drawn - bring each variant up to date, then run et design sketch rebase pages/home --product acme --by <model id>',
    );
  }, 120_000);

  it('warns without failing when the Aktuell column shows only placeholders', async () => {
    const target = acme();
    const warnings: string[] = [];

    output();
    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void warnings.push(String(line)));
    vi.mocked(aktuellPlaceholderWarnings).mockResolvedValueOnce([
      'elements/hero: Aktuell shows only placeholders: open "default" to compare',
    ]);
    await write(target, 'new', 'elements/hero', '--variants', 'a', '--note', 'n', '--product', 'acme');
    await write(target, 'hold', 'elements/hero', '--until', 'the round is picked', '--product', 'acme');

    expect(await run(target, 'check', '--product', 'acme')).toBe(0);
    expect(warnings).toContain('elements/hero: Aktuell shows only placeholders: open "default" to compare');
  }, 120_000);

  it('prints each problem that was there before as its own line per variant', async () => {
    const target = acme();
    const warnings: string[] = [];

    output();
    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void warnings.push(String(line)));
    writeFileSync(
      join(target, DESIGN_DIR, 'acme/elements/hero/hero.css'),
      '.acme-hero { color: #fff; }\n.acme-hero-title { color: #000; }',
    );
    await write(target, 'new', 'elements/hero', '--variants', 'a,b', '--note', 'n', '--product', 'acme');

    await run(target, 'check', '--product', 'acme');

    const notes = warnings.filter((line) => line.startsWith('NOTE'));

    expect(notes).toHaveLength(4);
    expect(notes.filter((line) => line.startsWith('NOTE elements/hero a: '))).toHaveLength(2);
    expect(notes.filter((line) => line.startsWith('NOTE elements/hero b: '))).toHaveLength(2);
    expect(notes.every((line) => line.endsWith('(there before)') && line.includes('hero.css'))).toBe(true);
  }, 120_000);

  it('draws each variant of the open sketches and reports what breaks a render rule', async (context) => {
    const target = acme();
    const lines = output();

    await write(target, 'new', 'elements/hero', '--variants', 'a,b', '--note', 'n', '--product', 'acme');
    rmSync(join(target, DESIGN_DIR, 'acme/sketches/elements-hero/b/elements/hero/hero.css'));
    writeFileSync(
      join(target, DESIGN_DIR, 'acme/sketches/elements-hero/b/elements/hero/hero.ts'),
      `import { definePart, drawing, html } from '@design-system';

export default definePart({
  note: 'A hero.',
  describe: { default: 'at rest' },
  states: { default: {} },
  render: () => drawing({ body: html\`<button data-et-control="save" style="width: 60px">Save the draft now</button>\`, styles: '' }),
});
`,
    );

    vi.mocked(renderIssuesOf).mockImplementationOnce(await actualRender());

    const code = await run(target, 'check', '--product', 'acme');

    if (lines.some((line) => line.startsWith('RENDER CHECK SKIPPED'))) return context.skip('no browser');

    expect(code).toBe(1);
    expect(lines).toContain(
      'elements/hero b: WRAP acme elements/hero default at fitted: button[data-et-part=elements/hero] - "Save the draft now" breaks onto 4 lines; on purpose: data-et-skip="WRAP" on the element, or definePart({ checks: { skip: [\'WRAP\'] } })',
    );
    expect(lines).toContain('elements/hero a: elements/hero default at fitted ok');
    expect(lines).toContain('elements/hero b: elements/hero default at fitted WRAP');
  }, 120_000);

  it('refuses ready on a real render issue and honours data-et-skip', async (context) => {
    const target = acme();
    const lines = output();

    await write(target, 'new', 'elements/hero', '--variants', 'a', '--round', 'R', '--note', 'n', '--product', 'acme');
    wideHero(target, 'class="acme-hero"');
    vi.mocked(renderIssuesOf).mockImplementationOnce(await actualRender());

    const refused = await write(target, 'ready', 'elements/hero', '--product', 'acme');

    if (lines.some((line) => line.startsWith('RENDER CHECK SKIPPED'))) return context.skip('no browser');

    expect(refused).toBe(1);
    expect(lines.join('\n')).toContain('WRAP');
    expect(lines).toContain('elements/hero has problems - fix them before ready');

    wideHero(target, 'class="acme-hero" data-et-skip="WRAP"');
    vi.mocked(renderIssuesOf).mockImplementationOnce(await actualRender());
    vi.mocked(variantChangesShown).mockImplementationOnce(async ({ sketch }) =>
      sketch.variants.map((variant) => ({ variant, changed: 0, change: null })),
    );

    expect(await write(target, 'ready', 'elements/hero', '--no-visible-change', '--product', 'acme')).toBe(0);
  }, 120_000);

  it('refuses ready while a composing part paints its own markup outside a sub-part', async (context) => {
    const target = acme();
    const lines = output();
    const hero = (inner: string) =>
      writeFileSync(
        join(target, DESIGN_DIR, 'acme/sketches/elements-hero/a/elements/hero/hero.ts'),
        `import { definePart, drawing, html } from '@design-system';

export default definePart({
  note: 'A hero.',
  describe: { default: 'at rest' },
  states: { default: {} },
  render: () => drawing({ body: html\`<section style="display: flex; gap: 8px"><span data-et-part="components/badge">New</span>${inner}</section>\`, styles: '' }),
});
`,
      );

    await write(target, 'new', 'elements/hero', '--variants', 'a', '--round', 'R', '--note', 'n', '--product', 'acme');
    rmSync(join(target, DESIGN_DIR, 'acme/sketches/elements-hero/a/elements/hero/hero.css'));
    hero('<h2 style="margin: 0">Spring sale</h2>');
    vi.mocked(renderIssuesOf).mockImplementationOnce(await actualRender());

    const refused = await write(target, 'ready', 'elements/hero', '--product', 'acme');

    if (lines.some((line) => line.startsWith('RENDER CHECK SKIPPED'))) return context.skip('no browser');

    expect(refused).toBe(1);
    expect(lines.join('\n')).toContain(
      'PARTS-ONLY acme elements/hero default at fitted: section[data-et-part=elements/hero] > h2 - h2 "Spring sale" paints its own text outside a sub-part, but elements/hero composes parts and may only lay them out - draw it as its own part, named after its job (what it shows or does), e.g. components/message-row, never after its tag: sketch new components/<job>, and embed it',
    );
    expect(lines).toContain('elements/hero has problems - fix them before ready');

    hero('<span data-et-part="components/title">Spring sale</span>');
    vi.mocked(renderIssuesOf).mockImplementationOnce(await actualRender());
    vi.mocked(variantChangesShown).mockImplementationOnce(async ({ sketch }) =>
      sketch.variants.map((variant) => ({ variant, changed: 0, change: null })),
    );

    expect(await write(target, 'ready', 'elements/hero', '--no-visible-change', '--product', 'acme')).toBe(0);
  }, 120_000);
});
