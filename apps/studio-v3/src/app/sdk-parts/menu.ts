export const MENU_PART = {
  component: 'MenuComponent',
  shape: 'trigger',
  host: 'et-menu',
  attrs: {},
  imports: ['MENU_IMPORTS', 'BUTTON_IMPORTS'],
  inputs: {},
  vars: [],
  trigger: {
    wrapper: { etMenu: '', '#menuHost': '', '[container]': 'FRAME_BOX_OF(menuHost)' },
    button: { etMenuTrigger: '' },
    surface: 'etMenuSurface',
    panel: ['et-menu'],
    item: { 'et-menu-item': '' },
    opens: 'a menu below its button',
  },
} as const;
