const TYPE_TOKENS_HINT =
  'Set the product’s fonts as --et-font-family (body text) and --et-font-family-heading (headings) on :host of this part, ' +
  'and use them as var(--et-font-family) and var(--et-font-family-heading) in its rules. Studio hands them to every cell. ' +
  'Define each type step as one CSS rule with its font-size (h1, h2, h3, .lead, p, small, .eyebrow, or a size variable declared on :host such as font-size: var(--display)), ' +
  'plus weight, letter-spacing, line-height and text-transform where they differ. ' +
  'Draw no sample page: Studio shows every step by name with a reading text under the part.';

const SCALE_TOKENS_HINT =
  'Set the product’s --et-spacing as one base length and express each spacing value as a multiple of it. ' +
  'Set the corner radius steps --et-radius-xs, --et-radius-sm, --et-radius-md, --et-radius-lg, --et-radius-xl and --et-radius-full. ' +
  'Declare them on :host of this part; Studio hands them to every cell. SDK defaults apply until then.';

export type RequiredFoundation = {
  part: string;
  neededBeforeOtherLayers?: true;
  createdWithFirst?: true;
  listedWhenMissing?: true;
  fontTokens?: true;
  tokensHint?: string;
};

export const REQUIRED_FOUNDATIONS: readonly RequiredFoundation[] = [
  { part: 'foundations/typography', neededBeforeOtherLayers: true, fontTokens: true, tokensHint: TYPE_TOKENS_HINT },
  { part: 'foundations/spacing', createdWithFirst: true, listedWhenMissing: true, tokensHint: SCALE_TOKENS_HINT },
  { part: 'foundations/radius', createdWithFirst: true, listedWhenMissing: true, tokensHint: SCALE_TOKENS_HINT },
  { part: 'foundations/logo', createdWithFirst: true, listedWhenMissing: true },
];

export const requiredFoundationOf = (part: string) => REQUIRED_FOUNDATIONS.find((entry) => entry.part === part);

export const FIRST_FOUNDATION =
  REQUIRED_FOUNDATIONS.find((entry) => entry.neededBeforeOtherLayers)?.part ?? 'foundations/typography';
