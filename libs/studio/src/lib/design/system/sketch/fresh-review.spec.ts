import { ResolvedPart, ResolvedProduct } from '../resolve-product';
import { ReviewVerdict } from './fresh-review-record';
import { freshReviewOf, parsedReviewOf, ReviewerCommand, reviewContextOf } from './fresh-review';
import { variantsAlikeRefusalOf } from './several-variants';
import { Sketch } from './sketch';

const partOf = (key: string, origin: ResolvedPart['origin'] = 'product') => {
  const [layer, name] = key.split('/');

  return { layer, name, file: `/p/${key}.ts`, origin } as ResolvedPart;
};

const productOf = (keys: string[]) =>
  ({
    name: 'acme',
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
  it('passes a verdict where every element has a job and follows a part the product has', async () => {
    const { review, alike } = await reviewed(answering(verdictOf()));

    expect(review.refusals).toEqual([]);
    expect(alike).toEqual([]);
    expect(review.by).toBe('claude-opus-5-5');
    expect(review.reviewer).toBe('opus');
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

describe('parsedReviewOf', () => {
  it('reads a verdict printed as result text', () => {
    expect(parsedReviewOf(JSON.stringify({ result: JSON.stringify(verdictOf()) }))).toEqual(verdictOf());
  });

  it('refuses output that is no JSON', () => {
    expect(parsedReviewOf('Sure! Here is my review')).toBe('the reviewer printed no JSON: Sure! Here is my review');
  });
});

describe('reviewContextOf', () => {
  it("shows the product's merged pages and parts, never the base's or the sketch's own", () => {
    const { context, asks } = reviewContextOf({
      product: productOf(['components/tag', 'components/badge', 'pages/home', 'foundations/colors']),
      sketch: SKETCH,
      openSketches: [],
    });

    expect(context).toBe('parts');
    expect(asks.map((ask) => ask.label)).toEqual(['merged pages/home', 'merged components/badge']);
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
