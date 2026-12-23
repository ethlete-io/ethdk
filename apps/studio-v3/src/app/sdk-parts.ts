import { SDK_PART_INPUTS } from './sdk-parts/inputs.generated.ts';

type SdkPartFamily = {
  readonly component: string;
  readonly inputs: Readonly<Record<string, { readonly about?: Readonly<Record<string, string>> }>>;
  readonly headless?: true;
};

/**
 * One row per SDK component the agent prompt shows: the inputs it names, with an optional note per value, and whether
 * the prompt shows a headless example too. Input values and defaults are read from the SDK components into
 * `sdk-parts/inputs.generated.ts` by `node apps/studio-v3/electron/sdk-part-hosts.mjs`.
 */
export const SDK_PART_FAMILIES = {
  button: { component: 'ButtonComponent', inputs: { variant: {}, size: {} } },
  card: { component: 'CardComponent', inputs: { variant: {} } },
  scrollable: {
    component: 'ScrollableComponent',
    inputs: {
      itemSize: {
        about: {
          auto: 'each card keeps its own width',
          half: 'two cards fill the width',
          third: 'three cards fill the width',
          quarter: 'four cards fill the width',
        },
      },
    },
  },
  carousel: {
    component: 'CarouselComponent',
    inputs: {
      itemSize: { about: { full: 'one slide fills the width, a stage', auto: 'slides keep their own width' } },
    },
    headless: true,
  },
  tabs: {
    component: 'TabGroupComponent',
    inputs: {
      size: {},
      orientation: {},
      fit: { about: { content: 'tabs keep their own width', fill: 'tabs share the bar equally' } },
      align: {},
      variant: {},
    },
  },
  accordion: { component: 'AccordionGroupComponent', inputs: {} },
  chip: { component: 'ChipComponent', inputs: {} },
  badge: { component: 'BadgeComponent', inputs: { variant: {}, size: {}, iconAlignment: {} } },
  avatar: { component: 'AvatarComponent', inputs: { size: {}, shape: {} } },
  divider: { component: 'DividerComponent', inputs: { orientation: {} } },
  breadcrumb: { component: 'BreadcrumbComponent', inputs: {} },
  pagination: { component: 'PaginationComponent', inputs: { size: {} } },
  menu: { component: 'MenuComponent', inputs: {} },
  'navigation-sheet': { component: 'OverlayBodyComponent', inputs: {} },
} as const satisfies Record<string, SdkPartFamily>;

export const SDK_PARTS = Object.fromEntries(
  Object.entries(SDK_PART_FAMILIES).map(([kind, family]) => [
    kind,
    { ...family, inputs: SDK_PART_INPUTS[kind as keyof typeof SDK_PART_FAMILIES] },
  ]),
);

export type SdkPartTier = 'headless';
