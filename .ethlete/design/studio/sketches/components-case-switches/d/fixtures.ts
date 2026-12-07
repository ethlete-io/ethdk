export const FARN_PRODUCT = 'farn';

export const FARN_PART = 'quantity-stepper';

export const FARN_OPEN_POINTS_COUNT = 48;

export const FARN_HOLD_REASON = `Wartet auf Freigabe: ${FARN_PART}`;

export const FARN_TREE = {
  layers: [
    { title: 'Foundations', open: false, parts: [] },
    {
      title: 'Components',
      open: true,
      parts: [
        { name: 'shop-bar', leaf: true },
        { name: 'product-card' },
        { name: 'pot-picker', warns: true },
        { name: FARN_PART, selected: true, states: [{ name: 'grid' }, { name: 'stepper' }] },
      ],
    },
    { title: 'Elements', open: false, parts: [] },
    { title: 'Pages', open: false, parts: [] },
  ],
};

export const BUILD_READY_REASONS = {
  label: 'Gründe',
  items: [
    { group: 'Offene Punkte', text: '2 offene Kommentare' },
    { group: 'Regeln', text: 'Fokusring fehlt im Zustand xs' },
  ],
};

export const UNCHANGED_VARIANTS = 'Unverändert: Variante b, Variante c';

export const BUTTON_SWITCHES = {
  part: 'components/button',
  label: 'Speichern',
  shape: { variant: ['filled', 'outline', 'tonal', 'transparent'] },
  every: {
    size: ['xs', 'sm', 'md', 'lg', 'xl'],
    pressed: [true, false],
    disabled: [true, false],
    loading: [true, false],
  },
  theme: { color: ['default', 'error', 'success', 'warning', 'surface'] },
  impossible: [{ when: { disabled: true, loading: true } }],
} as const;

export const CASE_SWITCHES_R2_LABELS = {
  shape: 'Grundform',
  every: 'Zustand',
  size: 'Größe',
  theme: 'Farb-Theme',
} as const;
