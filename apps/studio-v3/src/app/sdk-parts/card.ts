export const CARD_PART = {
  component: 'CardComponent',
  shape: 'content',
  host: 'et-card',
  attrs: {},
  imports: 'CARD_IMPORTS',
  inputs: { variant: {} },
  vars: ['--et-card-border-radius'],
} as const;
