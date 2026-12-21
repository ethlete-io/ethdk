export const BADGE_PART = {
  component: 'BadgeComponent',
  shape: 'content',
  host: 'et-badge',
  attrs: {},
  imports: 'BADGE_IMPORTS',
  inputs: { variant: {}, size: {}, iconAlignment: {} },
  vars: ['--et-badge-border-radius'],
} as const;
