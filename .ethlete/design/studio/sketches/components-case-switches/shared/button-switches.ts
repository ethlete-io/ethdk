import button from '@system/components/button';
import { emptyState, emptyStateStyles } from '@ethlete/components/design/empty-state';
import { BUTTON_SWITCHES } from '@system/fixtures';
import { CASE_SWITCHES_LABELS } from '../../../../../../apps/ethlete-studio/src/app/i18n/case-switches-labels';

export const LABELS = CASE_SWITCHES_LABELS;

export const SWITCHES = BUTTON_SWITCHES;

type Every = typeof BUTTON_SWITCHES.every;

type Variant = (typeof BUTTON_SWITCHES.shape.variant)[number];
type Size = Every['size'][number];
type Theme = (typeof BUTTON_SWITCHES.theme.color)[number];
type Flag = Exclude<keyof Every, 'size'>;

export type CaseSwitches = { variant: Variant; size: Size; color: Theme } & Record<Flag, boolean>;

export const FLAGS = (Object.keys(BUTTON_SWITCHES.every) as (keyof Every)[]).filter(
  (name): name is Flag => name !== 'size',
);

const BASE: CaseSwitches = {
  variant: 'filled',
  size: 'md',
  pressed: false,
  disabled: false,
  loading: false,
  color: 'default',
};

export const STATES = {
  default: BASE,
  'outline-pressed': { ...BASE, variant: 'outline', size: 'lg', pressed: true },
  loading: { ...BASE, variant: 'tonal', loading: true },
  'theme-surface': { ...BASE, variant: 'transparent', color: 'surface' },
  impossible: { ...BASE, disabled: true, loading: true },
} satisfies Record<string, CaseSwitches>;

const isImpossible = (switches: CaseSwitches) =>
  BUTTON_SWITCHES.impossible.some(({ when }) =>
    Object.entries(when).every(([name, value]) => switches[name as keyof CaseSwitches] === value),
  );

export const caseRender = async (switches: CaseSwitches) => {
  if (isImpossible(switches)) {
    return { body: emptyState({ heading: LABELS.impossible, icon: false }), styles: emptyStateStyles };
  }

  return button.render({
    label: BUTTON_SWITCHES.label,
    variant: switches.variant,
    size: switches.size,
    pressed: switches.pressed,
    disabled: switches.disabled,
    loading: switches.loading,
    ...(switches.color === 'surface' ? { color: 'surface' } : {}),
  });
};
