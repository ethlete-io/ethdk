export const NAVIGATION_SHEET_PART = {
  component: 'OverlayBodyComponent',
  shape: 'trigger',
  host: 'et-overlay-body',
  attrs: {},
  imports: ['OVERLAY_CONTENT_IMPORTS', 'BUTTON_IMPORTS'],
  inputs: {},
  vars: [],
  trigger: {
    wrapper: {},
    button: { '[etSheetTrigger]': 'surface' },
    surface: '#surface',
    panel: ['et-overlay-main', 'et-overlay-body'],
    item: { 'et-button': '', variant: 'transparent' },
    list: { class: 'flex flex-col items-stretch gap-1 p-4' },
    opens: 'a bottom sheet in the phone frame and a side sheet in the desktop frame',
  },
} as const;
