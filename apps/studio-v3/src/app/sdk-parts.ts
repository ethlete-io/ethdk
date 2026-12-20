export type SdkPartShape = 'content' | 'template' | 'image';

export type SdkPartInput = {
  readonly values: readonly string[];
  readonly fallback: string;
  readonly about?: Readonly<Record<string, string>>;
};

export type SdkPartRow = {
  readonly component: string;
  readonly shape: SdkPartShape;
  readonly host: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly imports: string;
  readonly inputs: Readonly<Record<string, SdkPartInput>>;
  readonly vars: readonly string[];
  readonly disables?: boolean;
  readonly slide?: string;
};

/**
 * One row per SDK component family a `studio-part` renders as. The host branches in
 * `free-section.component.ts` and `sdk-part-imports.ts` are generated from it by
 * `node apps/studio-v3/electron/sdk-part-hosts.mjs`; part validation in `parts.mjs` reads it directly.
 */
export const SDK_PARTS = {
  button: {
    component: 'ButtonComponent',
    shape: 'content',
    host: 'button',
    attrs: { 'et-button': '', type: 'button', tabindex: '-1' },
    imports: 'BUTTON_IMPORTS',
    inputs: {
      variant: { values: ['filled', 'outline', 'tonal', 'transparent'], fallback: 'filled' },
      size: { values: ['xs', 'sm', 'md', 'lg', 'xl'], fallback: 'md' },
    },
    vars: ['--et-button-border-radius', '--et-button-border-width'],
    disables: true,
  },
  card: {
    component: 'CardComponent',
    shape: 'content',
    host: 'et-card',
    attrs: {},
    imports: 'CARD_IMPORTS',
    inputs: { variant: { values: ['elevated', 'outlined', 'filled'], fallback: 'outlined' } },
    vars: ['--et-card-border-radius'],
  },
  carousel: {
    component: 'CarouselComponent',
    shape: 'template',
    host: 'et-carousel',
    attrs: {},
    imports: 'CAROUSEL_IMPORTS',
    inputs: {
      itemSize: {
        values: ['full', 'auto'],
        fallback: 'full',
        about: { full: 'one slide fills the width, a stage', auto: 'slides keep their own width, a row' },
      },
    },
    vars: [],
    slide: 'etCarouselSlide',
  },
  picture: {
    component: 'PictureComponent',
    shape: 'image',
    host: 'et-picture',
    attrs: { fit: 'cover' },
    imports: 'PICTURE_IMPORTS',
    inputs: {},
    vars: [],
  },
} as const satisfies Record<string, SdkPartRow>;

export type SdkPartKind = keyof typeof SDK_PARTS;

/** The kind a `studio-part` ref renders as when the product has no part of that id. */
export const FALLBACK_SDK_PART: SdkPartKind = 'button';

export const sdkPartRowOf = (kind: string): SdkPartRow | undefined =>
  Object.hasOwn(SDK_PARTS, kind) ? SDK_PARTS[kind as SdkPartKind] : undefined;
