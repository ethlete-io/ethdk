/**
 * One visible element of a variant as the reviewer saw it: its job, the product part it follows and the part whose
 * job it does without being drawn as it, `null` for none. `imitates` is missing in a review from before it existed.
 */
export type ReviewedElement = {
  variant: string;
  element: string;
  job: string;
  follows: string | null;
  imitates?: string | null;
};

/**
 * What the reviewer answered: every visible element, whether the sketch fits next to the product's screens, how its
 * variants differ, the texts outside the product's language, groups of one role drawn in different ways, and whether
 * most of a frame is empty. The last three are missing in a review from before they existed.
 */
export type ReviewVerdict = {
  elements: ReviewedElement[];
  fits: boolean;
  fit: string;
  differs: string;
  trivial: boolean;
  otherLanguage?: string[];
  mixed?: string[];
  empty?: boolean;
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

const isTextList = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);

const isElement = (value: unknown): value is ReviewedElement => {
  const entry = value as Partial<ReviewedElement> | null;

  return (
    typeof entry === 'object' &&
    entry !== null &&
    isText(entry.variant) &&
    isText(entry.element) &&
    isText(entry.job) &&
    (entry.follows === null || isText(entry.follows)) &&
    (entry.imitates === undefined || entry.imitates === null || isText(entry.imitates))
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
    typeof entry.trivial === 'boolean' &&
    (entry.otherLanguage === undefined || isTextList(entry.otherLanguage)) &&
    (entry.mixed === undefined || isTextList(entry.mixed)) &&
    (entry.empty === undefined || typeof entry.empty === 'boolean')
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
