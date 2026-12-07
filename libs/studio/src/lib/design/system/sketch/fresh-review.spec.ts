import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { ResolvedPart, ResolvedProduct } from '../resolve-product';
import { ReviewVerdict } from './fresh-review-record';
import {
  freshReviewOf,
  parsedReviewOf,
  ReviewerCommand,
  reviewContextOf,
  reviewPromptOf,
  reviewRefusalsOf,
} from './fresh-review';
import { variantsAlikeRefusalOf } from './several-variants';
import { Sketch } from './sketch';

const partOf = (key: string, origin: ResolvedPart['origin'] = 'product') => {
  const [layer, name] = key.split('/');

  return { layer, name, file: `/p/${key}.ts`, origin } as ResolvedPart;
};

const productOf = (keys: string[], config: Partial<ResolvedProduct['config']> = {}) =>
  ({
    name: 'acme',
    config,
    parts: [...keys.map((key) => partOf(key)), partOf('components/sdk-button', 'base')],
  }) as ResolvedProduct;

const SKETCH = {
  target: 'components/tag',
  targets: ['components/tag'],
  layer: 'components',
  name: 'tag',
  status: 'in progress',
  variants: ['a', 'b'],
  rounds: [{ key: '1', title: 'Tag', note: 'A tag for genres' }],
  variantInfo: { a: { round: '1' }, b: { round: '1' } },
} as unknown as Sketch;

const verdictOf = (change: Partial<ReviewVerdict> = {}): ReviewVerdict => ({
  elements: [
    { variant: 'a', element: 'label', job: 'names the genre', follows: 'components/badge' },
    { variant: 'b', element: 'pill', job: 'names the genre', follows: null },
  ],
  fits: true,
  fit: 'same type and colours',
  differs: 'a is a flat label, b a pill with an icon',
  trivial: false,
  ...change,
});

const answering =
  (verdict: unknown): ReviewerCommand =>
  async () => ({
    code: 0,
    stdout: JSON.stringify({ is_error: false, structured_output: verdict }),
    stderr: '',
    timedOut: false,
  });

const reviewed = (command: ReviewerCommand, product = productOf(['components/badge', 'pages/home'])) =>
  freshReviewOf({ product, sketch: SKETCH, by: 'claude-opus-5-5', context: 'parts', dir: '/tmp', shots: [], command });

describe('freshReviewOf', () => {
  it('passes an older verdict without the new criteria fields', async () => {
    const { review, alike } = await reviewed(answering(verdictOf()));

    expect(review.refusals).toEqual([]);
    expect(review.verdict).toEqual(verdictOf());
    expect(alike).toEqual([]);
    expect(review.by).toBe('claude-opus-5-5');
    expect(review.reviewer).toBe('opus');
  });

  it('refuses an element that does the job of a listed part without being drawn as it', async () => {
    const { review } = await reviewed(
      answering(
        verdictOf({
          elements: [
            { variant: 'a', element: 'pill', job: 'names the genre', follows: null, imitates: 'components/badge' },
          ],
        }),
      ),
    );

    expect(review.refusals).toEqual([
      'components/tag variant a: pill imitates components/badge - draw it as that part',
    ]);
  });

  it("passes cards the variant draws with the imitated part's own helper (components/case-switches c)", async () => {
    const sketch = {
      ...SKETCH,
      target: 'components/case-switches',
      dir: resolve(__dirname, '../../../../../../../.ethlete/design/studio/sketches/components-case-switches'),
      variants: ['c'],
      variantInfo: { c: { round: '1' } },
    } as unknown as Sketch;
    const row = (element: string) => ({
      variant: 'c',
      element,
      job: 'Picks the size of the rendered part.',
      follows: null,
      imitates: 'components/radio-group',
      inMerged: false,
    });
    const verdict = verdictOf({ elements: [row('Größe row of boxed radio cards')] });
    const { review } = await freshReviewOf({
      product: productOf(['components/radio-group']),
      sketch,
      by: 'claude-opus-5-5',
      context: 'parts',
      dir: '/tmp',
      shots: [],
      command: answering(verdict),
    });

    expect(review.refusals).toEqual([]);
  });

  it('passes fallback content with a job and no listed part serving the same purpose', async () => {
    const { review } = await reviewed(
      answering(
        verdictOf({
          elements: [
            {
              variant: 'a',
              element: 'Initial in the blank preview',
              job: 'Identifies the item while its media is unavailable',
              follows: null,
              imitates: null,
            },
          ],
        }),
      ),
      productOf(['components/profile-symbol']),
    );

    expect(review.refusals).toEqual([]);
  });

  it.each<{ criteria: Partial<ReviewVerdict>; refusal: string }>([
    {
      criteria: { otherLanguage: ['Save'] },
      refusal: 'mixes languages: "Save" - write every text in the product\'s language',
    },
    {
      criteria: { mixed: ['Filters use icons and text separately'] },
      refusal: 'draws one role in different ways: Filters use icons and text separately',
    },
    {
      criteria: { empty: true },
      refusal: 'leaves most of a frame empty - let the content use the space or shrink the frame',
    },
  ])('refuses when the reviewer reports that the sketch $refusal', async ({ criteria, refusal }) => {
    const { review } = await reviewed(answering(verdictOf(criteria)));

    expect(review.refusals).toEqual([`${SKETCH.target} ${refusal}`]);
  });

  it('refuses an element without a job', async () => {
    const verdict = verdictOf();
    const { review } = await reviewed(
      answering({
        ...verdict,
        elements: [...verdict.elements, { variant: 'b', element: 'dot', job: '', follows: null }],
      }),
    );

    expect(review.refusals).toEqual(['components/tag variant b: dot has no job - drop it or give it one']);
  });

  it('refuses an element that follows a part the product lacks', async () => {
    const verdict = verdictOf();
    const { review } = await reviewed(
      answering({
        ...verdict,
        elements: [{ variant: 'a', element: 'chip', job: 'filters', follows: 'components/chip' }, ...verdict.elements],
      }),
    );

    expect(review.refusals).toEqual([
      'components/tag variant a: chip follows components/chip, a part acme lacks - draw from its parts',
    ]);
  });

  it('refuses a sketch the reviewer says does not fit next to the screens', async () => {
    const { review } = await reviewed(answering(verdictOf({ fits: false, fit: 'rounder and louder than home' })));

    expect(review.refusals).toEqual([
      'components/tag does not fit next to the existing screens: rounder and louder than home',
    ]);
  });

  it('names variants that differ only trivially as variants alike', async () => {
    const { alike } = await reviewed(answering(verdictOf({ trivial: true, differs: 'b is a darker a' })));

    expect(variantsAlikeRefusalOf(SKETCH.target, alike)).toBe(
      'components/tag variants differ only trivially: b is a darker a\ncomponents/tag draws variants alike - fix them before ready',
    );
  });

  it('refuses on a reviewer failure, a timeout or an answer that is no verdict', async () => {
    const failing: ReviewerCommand = async () => ({ code: 1, stdout: '', stderr: 'no auth', timedOut: false });
    const slow: ReviewerCommand = async () => ({ code: null, stdout: '', stderr: '', timedOut: true });
    const lost: ReviewerCommand = async () => {
      throw new Error('spawn claude ENOENT');
    };

    expect((await reviewed(failing)).review.refusals).toEqual([
      'components/tag was not reviewed: the reviewer exited with 1: no auth',
    ]);
    expect((await reviewed(slow)).review.refusals).toEqual([
      'components/tag was not reviewed: the reviewer timed out after 600s',
    ]);
    expect((await reviewed(lost)).review.refusals).toEqual([
      'components/tag was not reviewed: the reviewer did not start (spawn claude ENOENT)',
    ]);
    expect((await reviewed(answering({ elements: [] }))).review.verdict).toBeNull();
  });
});

describe('reviewPromptOf', () => {
  it('asks the reviewer to compare parts by user-facing purpose as well as appearance', () => {
    const prompt = reviewPromptOf({ product: productOf([]), sketch: SKETCH, context: 'brief', shots: [] });

    expect(prompt).toMatch(/serves\s+the same user-facing purpose and the element is drawn differently/u);
    expect(prompt).toContain('Set `imitates` to null when their jobs differ.');
  });

  it('gives fallback content a job even when it repeats nearby text', () => {
    const prompt = reviewPromptOf({ product: productOf([]), sketch: SKETCH, context: 'brief', shots: [] });

    expect(prompt).toContain('Content in a fallback or empty state has a job when it stands in for missing content');
    expect(prompt).toContain('Describe that job even if the fallback repeats a label already visible nearby.');
  });

  it('does not count optional content on elements of one role as drawing the role in different ways', () => {
    const prompt = reviewPromptOf({ product: productOf([]), sketch: SKETCH, context: 'brief', shots: [] });

    expect(prompt).toMatch(
      /some carry optional content the others lack \(a secondary line, a badge, a\s+count\), are not drawn in different ways/u,
    );
  });

  it('gives the reviewer the configured UI language, product parts and general criteria', () => {
    const product = productOf(['components/badge', 'pages/home'], { noteLanguage: 'de' });
    const prompt = reviewPromptOf({ product, sketch: SKETCH, context: 'parts', shots: [] });

    expect(prompt).toContain('UI language: German');
    expect(prompt).toContain('## Parts the product has');
    for (const part of ['components/badge', 'components/sdk-button', 'pages/home']) {
      expect(prompt).toContain(`- ${part}\n`);
    }
    for (const field of ['imitates', 'otherLanguage', 'mixed', 'empty']) {
      expect(prompt).toContain(`\`${field}\``);
    }
  });

  it('lets the reviewer infer the language when the product has no configured language', () => {
    const prompt = reviewPromptOf({ product: productOf([]), sketch: SKETCH, context: 'brief', shots: [] });

    expect(prompt).not.toContain('UI language:');
    expect(prompt).toContain('else the language most of the product');
  });
});

describe('parsedReviewOf', () => {
  it('reads a verdict printed as result text', () => {
    expect(parsedReviewOf(JSON.stringify({ result: JSON.stringify(verdictOf()) }))).toEqual(verdictOf());
  });

  it('refuses output that is no JSON', () => {
    expect(parsedReviewOf('Sure! Here is my review')).toBe('the reviewer printed no JSON: Sure! Here is my review');
  });

  it.each([
    { elements: [{ ...verdictOf().elements[0], imitates: false }] },
    { otherLanguage: ['Save', 1] },
    { mixed: 'icon and text' },
    { empty: 'yes' },
  ])('refuses a verdict with malformed criteria %j', (criteria) => {
    expect(parsedReviewOf(JSON.stringify({ structured_output: { ...verdictOf(), ...criteria } }))).toBe(
      'the reviewer answered a verdict that does not match its schema',
    );
  });
});

describe('reviewContextOf', () => {
  it("shows the product's merged pages and parts and the sketch's own before it, never the base's", () => {
    const { context, asks } = reviewContextOf({
      product: productOf(['components/tag', 'components/badge', 'pages/home', 'foundations/colors']),
      sketch: SKETCH,
      openSketches: [],
    });

    expect(context).toBe('parts');
    expect(asks.map((ask) => ask.label)).toEqual([
      'merged components/tag, before this sketch',
      'merged pages/home',
      'merged components/badge',
    ]);
  });

  it('falls back to open sketches and foundations', () => {
    const other = { ...SKETCH, target: 'pages/home', targets: ['pages/home'], variants: ['a'] } as Sketch;
    const { context, asks } = reviewContextOf({
      product: productOf(['foundations/colors']),
      sketch: SKETCH,
      openSketches: [SKETCH, other],
    });

    expect(context).toBe('sketches');
    expect(asks.map((ask) => ask.label)).toEqual(['open sketch pages/home variant a', 'foundation foundations/colors']);
  });

  it('reviews a fresh product on the brief alone and never refuses its fit', async () => {
    expect(reviewContextOf({ product: productOf([]), sketch: SKETCH, openSketches: [SKETCH] })).toEqual({
      context: 'brief',
      asks: [],
    });

    const { review } = await freshReviewOf({
      product: productOf([]),
      sketch: SKETCH,
      by: 'claude-opus-5-5',
      context: 'brief',
      dir: '/tmp',
      shots: [],
      command: answering(
        verdictOf({
          fits: false,
          fit: 'nothing to compare',
          elements: [{ variant: 'a', element: 'label', job: 'names the genre', follows: null }],
        }),
      ),
    });

    expect(review.refusals).toEqual([]);
  });
});

describe('a change sketch of a merged part (Tom 07.12. Q1)', () => {
  const merged = productOf(['components/tag', 'components/badge', 'pages/home']);
  const changeVerdict = verdictOf({
    elements: [
      { variant: 'a', element: 'mono path', job: '', follows: null, inMerged: true },
      { variant: 'b', element: 'hint line', job: '', follows: null, inMerged: false },
    ],
    otherLanguage: [
      { text: 'Hover', inMerged: true },
      { text: 'Save', inMerged: false },
    ],
    mixed: [
      { text: 'toolbar icons in three colours', inMerged: true },
      { text: 'filters as pills beside a radio group', inMerged: false },
    ],
  });

  it('warns on what the merged part already has and refuses only what the sketch adds', async () => {
    const { review } = await reviewed(answering(changeVerdict), merged);

    expect(review.refusals).toEqual([
      'components/tag variant b: hint line has no job - drop it or give it one',
      `components/tag mixes languages: "Save" - write every text in the product's language`,
      'components/tag draws one role in different ways: filters as pills beside a radio group',
    ]);
    expect(review.warnings).toEqual([
      'components/tag variant a: mono path has no job - drop it or give it one',
      `components/tag mixes languages: "Hover" - write every text in the product's language`,
      'components/tag draws one role in different ways: toolbar icons in three colours',
    ]);
  });

  it('passes when every finding is in the merged part already', async () => {
    const { review } = await reviewed(
      answering(
        verdictOf({
          elements: [{ variant: 'a', element: 'mono path', job: '', follows: null, inMerged: true }],
          otherLanguage: [{ text: 'Hover', inMerged: true }],
          mixed: [{ text: 'toolbar icons in three colours', inMerged: true }],
        }),
      ),
      merged,
    );

    expect(review.refusals).toEqual([]);
    expect(review.warnings).toHaveLength(3);
  });

  it('refuses an inMerged finding of a sketch whose target is not merged', async () => {
    const { review } = await reviewed(answering(changeVerdict));

    expect(review.refusals).toHaveLength(5);
    expect(review.warnings).toBeUndefined();
  });

  it('shows the reviewer the merged target before the sketch', () => {
    const { context, asks } = reviewContextOf({ product: merged, sketch: SKETCH, openSketches: [] });

    expect(context).toBe('parts');
    expect(asks[0]).toEqual({
      label: 'merged components/tag, before this sketch',
      part: 'components/tag',
      sketch: null,
      states: 3,
    });
    expect(asks.map((ask) => ask.part)).toEqual(['components/tag', 'pages/home', 'components/badge']);
  });
});

const BUTTON_PART = `definePart({
  madeBy: ['claude-opus-5-5', 'claude-sonnet-5-5', 'design check'],
  states,
  switches: {
    variant: ['filled', 'outline', 'tonal', 'transparent'],
    size: ['xs', 'sm', 'md', 'lg', 'xl'],
    pressed: [true, false],
    disabled: [true, false],
    loading: [true, false],
    color: ['default', 'error', 'success', 'warning', 'surface'],
  },
  impossible: [
    {
      when: { disabled: true, loading: true },
      reason: 'a disabled button cannot start the action whose work loading shows',
    },
  ],
});`;

describe('reviewRefusalsOf for texts that are part inputs', () => {
  let dir = '';

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const drawingButton = (): { product: ResolvedProduct; sketch: Sketch } => {
    dir = mkdtempSync(join(tmpdir(), 'fresh-review-inputs-'));
    mkdirSync(join(dir, 'd/components/case-switches'), { recursive: true });
    mkdirSync(join(dir, 'shared'), { recursive: true });
    writeFileSync(
      join(dir, 'd/components/case-switches/case-switches.ts'),
      "import { caseRender } from '@shared/button-switches';\n",
    );
    writeFileSync(join(dir, 'shared/button-switches.ts'), "import button from '@system/components/button';\n");

    const button = { layer: 'components', name: 'button', file: '/p/components/button.ts', source: BUTTON_PART };

    return {
      product: {
        name: 'studio',
        dir: join(dir, 'product'),
        base: null,
        config: {},
        parts: [button as ResolvedPart],
      } as unknown as ResolvedProduct,
      sketch: {
        target: 'components/case-switches',
        targets: ['components/case-switches'],
        layer: 'components',
        name: 'case-switches',
        dir,
        variants: ['d'],
        rounds: [{ key: '1', title: 'Switches', note: 'Switch proof' }],
        rejections: {},
      } as unknown as Sketch,
    };
  };

  const recorded = JSON.parse(
    readFileSync(resolve(__dirname, '__fixtures__/case-switches-verdict.json'), 'utf8'),
  ) as ReviewVerdict;

  it('does not call the recorded input names and values mixed languages', () => {
    const { product, sketch } = drawingButton();
    const { refusals } = reviewRefusalsOf({ product, sketch, context: 'parts', verdict: recorded });

    expect(refusals.filter((line) => line.includes('mixes languages'))).toEqual([]);
  });

  it('still refuses a foreign word that is no input of a drawn part', () => {
    const { product, sketch } = drawingButton();
    const { refusals } = reviewRefusalsOf({
      product,
      sketch,
      context: 'parts',
      verdict: { ...recorded, otherLanguage: [...(recorded.otherLanguage ?? []), 'Hover'] },
    });

    expect(refusals.filter((line) => line.includes('mixes languages'))).toEqual([
      `components/case-switches mixes languages: "Hover" - write every text in the product's language`,
    ]);
  });
});
