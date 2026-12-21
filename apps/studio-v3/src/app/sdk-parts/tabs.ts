export const TABS_PART = {
  component: 'TabGroupComponent',
  shape: 'wrapped',
  host: 'et-tab-group',
  attrs: {},
  imports: 'TAB_IMPORTS',
  inputs: {
    size: {},
    orientation: {},
    fit: { about: { content: 'tabs keep their own width', fill: 'tabs share the bar equally' } },
    align: {},
    variant: {},
  },
  vars: [],
  item: { tag: 'et-tab', label: 'label' },
} as const;
