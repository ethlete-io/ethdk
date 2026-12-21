import { ACCORDION_PART } from './sdk-parts/accordion.ts';
import { AVATAR_PART } from './sdk-parts/avatar.ts';
import { BADGE_PART } from './sdk-parts/badge.ts';
import { BREADCRUMB_PART } from './sdk-parts/breadcrumb.ts';
import { BUTTON_PART } from './sdk-parts/button.ts';
import { CARD_PART } from './sdk-parts/card.ts';
import { CAROUSEL_PART } from './sdk-parts/carousel.ts';
import { CHIP_PART } from './sdk-parts/chip.ts';
import { DIVIDER_PART } from './sdk-parts/divider.ts';
import { SDK_PART_INPUTS } from './sdk-parts/inputs.generated.ts';
import { MENU_PART } from './sdk-parts/menu.ts';
import { NAVIGATION_SHEET_PART } from './sdk-parts/navigation-sheet.ts';
import { PAGINATION_PART } from './sdk-parts/pagination.ts';
import { SCROLLABLE_PART } from './sdk-parts/scrollable.ts';
import { TABS_PART } from './sdk-parts/tabs.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; node cannot resolve an extensionless value import
import type { SdkPartFamily, SdkPartHeadless, SdkPartRow } from './sdk-parts/types';

export type {
  SdkPartFamily,
  SdkPartHeadless,
  SdkPartInput,
  SdkPartItem,
  SdkPartRole,
  SdkPartRow,
  SdkPartShape,
  SdkPartTrigger,
} from './sdk-parts/types';

/**
 * One family per SDK component a `studio-part` renders as, one file each under `sdk-parts/`. Input values and
 * defaults are read from the SDK components into `sdk-parts/inputs.generated.ts`, and the host branches of
 * `free-section.component.ts` are written from these rows, both by `node apps/studio-v3/electron/sdk-part-hosts.mjs`.
 */
export const SDK_PART_FAMILIES = {
  button: BUTTON_PART,
  card: CARD_PART,
  scrollable: SCROLLABLE_PART,
  carousel: CAROUSEL_PART,
  tabs: TABS_PART,
  accordion: ACCORDION_PART,
  chip: CHIP_PART,
  badge: BADGE_PART,
  avatar: AVATAR_PART,
  divider: DIVIDER_PART,
  breadcrumb: BREADCRUMB_PART,
  pagination: PAGINATION_PART,
  menu: MENU_PART,
  'navigation-sheet': NAVIGATION_SHEET_PART,
} as const satisfies Record<string, SdkPartFamily>;

export type SdkPartKind = keyof typeof SDK_PART_FAMILIES;

type SdkPartRows = {
  readonly [TKind in SdkPartKind]: Omit<(typeof SDK_PART_FAMILIES)[TKind], 'inputs'> & {
    readonly inputs: (typeof SDK_PART_INPUTS)[TKind];
  };
};

export const SDK_PARTS = Object.fromEntries(
  Object.entries(SDK_PART_FAMILIES).map(([kind, family]) => [
    kind,
    { ...family, inputs: SDK_PART_INPUTS[kind as SdkPartKind] },
  ]),
) as SdkPartRows satisfies Record<string, SdkPartRow>;

/** The kind a `studio-part` ref renders as when the product has no part of that id. */
export const FALLBACK_SDK_PART: SdkPartKind = 'button';

export const sdkPartRowOf = (kind: string): SdkPartRow | undefined =>
  Object.hasOwn(SDK_PARTS, kind) ? SDK_PARTS[kind as SdkPartKind] : undefined;

export type SdkPartTier = 'headless';

/** The headless block of `kind`'s row when `tier` asks for it, else `undefined` (the default tier). */
export const headlessOf = (kind: string, tier: string | undefined): SdkPartHeadless | undefined =>
  tier === 'headless' ? sdkPartRowOf(kind)?.headless : undefined;
