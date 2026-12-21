export const AVATAR_PART = {
  component: 'AvatarComponent',
  shape: 'content',
  host: 'et-avatar',
  attrs: {},
  imports: 'AVATAR_IMPORTS',
  inputs: { size: {}, shape: {} },
  vars: ['--et-avatar-border-radius'],
} as const;
