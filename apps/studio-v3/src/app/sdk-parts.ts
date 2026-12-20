export type SdkPartShape = 'content' | 'template' | 'items';

export type SdkPartInput = {
  readonly values: readonly string[];
  readonly fallback: string;
  readonly about?: Readonly<Record<string, string>>;
};

export type SdkPartRole = {
  readonly tag: string;
  readonly directive?: string;
  readonly attrs?: Readonly<Record<string, string>>;
  readonly inputs?: readonly string[];
  readonly place: 'host' | 'anywhere';
  readonly each?: { readonly tag: string; readonly directive: string };
  readonly required?: boolean;
  readonly about: string;
};

export type SdkPartHeadless = {
  readonly host: { readonly tag: string; readonly directive: string };
  readonly component: string;
  readonly imports: readonly string[];
  readonly roles: Readonly<Record<string, SdkPartRole>>;
};

export type SdkPartRow = {
  readonly component: string;
  readonly shape: SdkPartShape;
  readonly host: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly imports: string | readonly string[];
  readonly inputs: Readonly<Record<string, SdkPartInput>>;
  readonly vars: readonly string[];
  readonly disables?: boolean;
  readonly slide?: string;
  readonly headless?: SdkPartHeadless;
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
  scrollable: {
    component: 'ScrollableComponent',
    shape: 'items',
    host: 'et-scrollable',
    attrs: {
      etScrollableButtons: '',
      etScrollableSnap: '',
      etScrollableDrag: '',
      scrollableClass: 'gap-(--track-gap) px-(--track-inset) scroll-px-(--track-inset)',
    },
    imports: ['SCROLLABLE_IMPORTS', 'SCROLLABLE_NAVIGATION_IMPORTS', 'SCROLLABLE_DRAG_IMPORTS'],
    inputs: {
      itemSize: {
        values: ['auto', 'half', 'third', 'quarter'],
        fallback: 'auto',
        about: {
          auto: 'each card keeps its own width',
          half: 'two cards fill the width',
          third: 'three cards fill the width',
          quarter: 'four cards fill the width',
        },
      },
    },
    vars: [],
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
        about: { full: 'one slide fills the width, a stage', auto: 'slides keep their own width' },
      },
    },
    vars: [],
    slide: 'etCarouselSlide',
    headless: {
      host: { tag: 'div', directive: 'etCarousel' },
      component: 'CarouselDirective',
      imports: ['CAROUSEL_IMPORTS', 'SCROLLABLE_IMPORTS', 'SCROLLABLE_DRAG_IMPORTS'],
      roles: {
        track: {
          tag: 'et-scrollable',
          attrs: { etScrollableSnap: '', etScrollableDrag: '', renderMasks: 'false', scrollMode: 'element' },
          inputs: ['itemSize'],
          place: 'host',
          each: { tag: 'div', directive: 'etCarouselItem' },
          required: true,
          about: 'the sliding track; each child is one slide',
        },
        previous: {
          tag: 'button',
          directive: 'etCarouselPrevious',
          place: 'anywhere',
          about: 'goes one slide back',
        },
        next: { tag: 'button', directive: 'etCarouselNext', place: 'anywhere', about: 'goes one slide on' },
      },
    },
  },
} as const satisfies Record<string, SdkPartRow>;

export type SdkPartKind = keyof typeof SDK_PARTS;

/** The kind a `studio-part` ref renders as when the product has no part of that id. */
export const FALLBACK_SDK_PART: SdkPartKind = 'button';

export const sdkPartRowOf = (kind: string): SdkPartRow | undefined =>
  Object.hasOwn(SDK_PARTS, kind) ? SDK_PARTS[kind as SdkPartKind] : undefined;

export type SdkPartTier = 'headless';

/** The headless block of `kind`'s row when `tier` asks for it, else `undefined` (the default tier). */
export const headlessOf = (kind: string, tier: string | undefined): SdkPartHeadless | undefined =>
  tier === 'headless' ? sdkPartRowOf(kind)?.headless : undefined;
