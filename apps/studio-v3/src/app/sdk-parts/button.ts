export const BUTTON_PART = {
  component: 'ButtonComponent',
  shape: 'content',
  host: 'button',
  attrs: { 'et-button': '', type: 'button', tabindex: '-1' },
  imports: 'BUTTON_IMPORTS',
  inputs: { variant: {}, size: {} },
  vars: ['--et-button-border-radius', '--et-button-border-width'],
  disables: true,
} as const;
