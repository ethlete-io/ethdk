export const ACCORDION_PART = {
  component: 'AccordionGroupComponent',
  shape: 'wrapped',
  host: 'et-accordion-group',
  attrs: {},
  imports: 'ACCORDION_IMPORTS',
  inputs: {},
  vars: ['--et-accordion-radius'],
  item: { tag: 'et-accordion', label: 'label' },
} as const;
