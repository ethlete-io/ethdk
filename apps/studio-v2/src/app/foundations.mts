const TYPE_TOKENS_HINT =
  'Set the product’s fonts as --et-font-family (body text) and --et-font-family-heading (headings) on :host of this part, ' +
  'and use them as var(--et-font-family) and var(--et-font-family-heading) in its rules. Studio hands them to every cell. ' +
  'Define each type step as one CSS rule with its font-size (h1, h2, h3, .lead, p, small, .eyebrow, or a size variable declared on :host such as font-size: var(--display)), ' +
  'plus weight, letter-spacing, line-height and text-transform where they differ. ' +
  'Draw no sample page: Studio shows every step by name with a reading text under the part.';

const SPACING_TOKENS_HINT =
  'Set the product’s --et-spacing as one base length and express each spacing value as a multiple of it. ' +
  'Declare it on :host of this part; Studio hands it to every cell. Draw nothing: template: `` and only :host values; Studio’s foundation board is the whole view, and radius is its own foundation. SDK defaults apply until then.';

const RADIUS_TOKENS_HINT =
  'Set the corner radius steps --et-radius-xs, --et-radius-sm, --et-radius-md, --et-radius-lg, --et-radius-xl and --et-radius-full. ' +
  'Declare them on :host of this part; Studio hands them to every cell. Draw nothing: template: `` and only :host values. SDK defaults apply until then.';

export const TYPOGRAPHY_PART = 'foundations/typography';
export const SPACING_PART = 'foundations/spacing';
export const RADIUS_PART = 'foundations/radius';
export const COLOURS_PART = 'foundations/colors';
export const ICONS_PART = 'foundations/icons';
export const LOGO_PART = 'foundations/logo';

export type Foundation = {
  part: string;
  required?: true;
  createdWithFirst?: true;
  listedWhenMissing?: true;
  fontTokens?: true;
  tokensHint?: string;
  fromFirstPart?: RegExp;
  example?: 'scale' | 'colours' | 'type' | 'icons';
  ownVarPrefix?: string;
  drawsNothing?: true;
  ownColours?: true;
};

export type RequiredFoundation = Foundation & { required: true };

export const FOUNDATIONS: readonly Foundation[] = [
  {
    part: TYPOGRAPHY_PART,
    required: true,
    fontTokens: true,
    tokensHint: TYPE_TOKENS_HINT,
    fromFirstPart: /^--et-font-family(?:-heading)?$/u,
    example: 'type',
  },
  {
    part: SPACING_PART,
    required: true,
    tokensHint: SPACING_TOKENS_HINT,
    fromFirstPart: /^--et-spacing$/u,
    example: 'scale',
    ownVarPrefix: '--et-spacing',
    drawsNothing: true,
  },
  {
    part: RADIUS_PART,
    required: true,
    tokensHint: RADIUS_TOKENS_HINT,
    fromFirstPart: /^--et-radius-[a-z0-9]+$/u,
    example: 'scale',
    ownVarPrefix: '--et-radius-',
    drawsNothing: true,
  },
  { part: LOGO_PART, required: true, createdWithFirst: true, listedWhenMissing: true, ownColours: true },
  { part: COLOURS_PART, example: 'colours' },
  { part: ICONS_PART, example: 'icons' },
];

export const REQUIRED_FOUNDATIONS = FOUNDATIONS.filter((entry): entry is RequiredFoundation => !!entry.required);

export const foundationOf = (part: string | undefined) => FOUNDATIONS.find((entry) => entry.part === part);

export const requiredFoundationOf = (part: string | undefined) =>
  REQUIRED_FOUNDATIONS.find((entry) => entry.part === part);

export const FIRST_PART_FOUNDATIONS = REQUIRED_FOUNDATIONS.flatMap(({ part, fromFirstPart }) =>
  fromFirstPart ? [{ part, tokens: fromFirstPart }] : [],
);
