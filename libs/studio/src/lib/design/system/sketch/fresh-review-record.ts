/** One visible element of a variant as the reviewer saw it: its job and the product part it follows, `null` for none. */
export type ReviewedElement = { variant: string; element: string; job: string; follows: string | null };

/** What the reviewer answered: every visible element, whether the sketch fits next to the product's screens, and how its variants differ. */
export type ReviewVerdict = {
  elements: ReviewedElement[];
  fits: boolean;
  fit: string;
  differs: string;
  trivial: boolean;
};

/** Which screens the reviewer saw beside the variants: the product's merged parts, else its open sketches and foundations, else none. */
export type ReviewContext = 'parts' | 'sketches' | 'brief';

/**
 * The fresh review `sketch ready` ran: `by` is the model id that drew the sketch, `reviewer` the model that judged it,
 * `verdict` its answer (`null` when the reviewer failed) and `refusals` why ready refused, empty when it passed.
 */
export type SketchFreshReview = {
  by: string | null;
  reviewer: string;
  context: ReviewContext;
  verdict: ReviewVerdict | null;
  refusals: string[];
  at: string;
};

const isText = (value: unknown): value is string => typeof value === 'string';

const isElement = (value: unknown): value is ReviewedElement => {
  const entry = value as Partial<ReviewedElement> | null;

  return (
    typeof entry === 'object' &&
    entry !== null &&
    isText(entry.variant) &&
    isText(entry.element) &&
    isText(entry.job) &&
    (entry.follows === null || isText(entry.follows))
  );
};

export const isReviewVerdict = (value: unknown): value is ReviewVerdict => {
  const entry = value as Partial<ReviewVerdict> | null;

  return (
    typeof entry === 'object' &&
    entry !== null &&
    Array.isArray(entry.elements) &&
    entry.elements.every(isElement) &&
    typeof entry.fits === 'boolean' &&
    isText(entry.fit) &&
    isText(entry.differs) &&
    typeof entry.trivial === 'boolean'
  );
};

export const isFreshReview = (value: unknown): value is SketchFreshReview => {
  const entry = value as Partial<SketchFreshReview> | null;

  return (
    typeof entry === 'object' &&
    entry !== null &&
    (entry.by === null || isText(entry.by)) &&
    isText(entry.reviewer) &&
    (entry.context === 'parts' || entry.context === 'sketches' || entry.context === 'brief') &&
    (entry.verdict === null || isReviewVerdict(entry.verdict)) &&
    Array.isArray(entry.refusals) &&
    entry.refusals.every(isText) &&
    isText(entry.at)
  );
};
