import { SurfaceTheme } from '@ethlete/core';

const DARK_INTERACTION = {
  tint: '164 164 164',
  controlText: {
    default: '164 164 164',
    hover: '235 235 235',
    focus: '235 235 235',
    active: '235 235 235',
    disabled: '111 111 111',
  },
} satisfies Pick<SurfaceTheme, 'tint' | 'controlText'>;

export const DARK_SURFACE: SurfaceTheme = {
  name: 'dark',
  type: 'dark',
  elevation: 0,
  isDefault: true,
  ...DARK_INTERACTION,
  background: '15 15 15',
  color: '235 235 235',
  colorMuted: '164 164 164',
  colorSubtle: '146 146 146',
  border: '56 56 56',
};

export const DARK_ELEVATED_SURFACE: SurfaceTheme = {
  name: 'dark-elevated',
  type: 'dark',
  elevation: 1,
  ...DARK_INTERACTION,
  background: '32 32 32',
  color: '235 235 235',
  colorMuted: '164 164 164',
  colorSubtle: '146 146 146',
  border: '56 56 56',
};

export const DARK_ELEVATED_2_SURFACE: SurfaceTheme = {
  name: 'dark-elevated-2',
  type: 'dark',
  elevation: 2,
  ...DARK_INTERACTION,
  background: '43 43 43',
  color: '235 235 235',
  colorMuted: '164 164 164',
  colorSubtle: '146 146 146',
  border: '56 56 56',
};

export const FRISCH_SURFACE: SurfaceTheme = {
  name: 'frisch',
  type: 'light',
  elevation: 0,
  isDefault: true,
  tint: '72 110 102',
  controlText: {
    default: '72 110 102',
    hover: '16 59 51',
    focus: '16 59 51',
    active: '16 59 51',
    disabled: '204 230 222',
  },
  background: '243 251 248',
  color: '16 59 51',
  colorMuted: '72 110 102',
  colorSubtle: '72 110 102',
  border: '204 230 222',
};

export const FRISCH_CARD_SURFACE: SurfaceTheme = {
  name: 'frisch-card',
  type: 'light',
  elevation: 1,
  tint: '72 110 102',
  controlText: {
    default: '72 110 102',
    hover: '16 59 51',
    focus: '16 59 51',
    active: '16 59 51',
    disabled: '204 230 222',
  },
  background: '255 255 255',
  color: '16 59 51',
  colorMuted: '72 110 102',
  colorSubtle: '72 110 102',
  border: '204 230 222',
};

export const KLAR_SURFACE: SurfaceTheme = {
  name: 'klar',
  type: 'light',
  elevation: 0,
  tint: '80 98 124',
  controlText: {
    default: '80 98 124',
    hover: '15 35 64',
    focus: '15 35 64',
    active: '15 35 64',
    disabled: '214 223 236',
  },
  background: '245 248 252',
  color: '15 35 64',
  colorMuted: '80 98 124',
  colorSubtle: '80 98 124',
  border: '214 223 236',
};

export const KLAR_CARD_SURFACE: SurfaceTheme = {
  name: 'klar-card',
  type: 'light',
  elevation: 1,
  tint: '80 98 124',
  controlText: {
    default: '80 98 124',
    hover: '15 35 64',
    focus: '15 35 64',
    active: '15 35 64',
    disabled: '214 223 236',
  },
  background: '255 255 255',
  color: '15 35 64',
  colorMuted: '80 98 124',
  colorSubtle: '80 98 124',
  border: '214 223 236',
};

export const RUHIG_SURFACE: SurfaceTheme = {
  name: 'ruhig',
  type: 'light',
  elevation: 0,
  tint: '98 108 96',
  controlText: {
    default: '98 108 96',
    hover: '45 58 46',
    focus: '45 58 46',
    active: '45 58 46',
    disabled: '221 214 198',
  },
  background: '244 240 230',
  color: '45 58 46',
  colorMuted: '98 108 96',
  colorSubtle: '98 108 96',
  border: '221 214 198',
};

export const RUHIG_CARD_SURFACE: SurfaceTheme = {
  name: 'ruhig-card',
  type: 'light',
  elevation: 1,
  tint: '98 108 96',
  controlText: {
    default: '98 108 96',
    hover: '45 58 46',
    focus: '45 58 46',
    active: '45 58 46',
    disabled: '221 214 198',
  },
  background: '252 250 245',
  color: '45 58 46',
  colorMuted: '98 108 96',
  colorSubtle: '98 108 96',
  border: '221 214 198',
};

export const SURFACE_THEMES = [
  DARK_SURFACE,
  DARK_ELEVATED_SURFACE,
  DARK_ELEVATED_2_SURFACE,
  FRISCH_SURFACE,
  FRISCH_CARD_SURFACE,
  KLAR_SURFACE,
  KLAR_CARD_SURFACE,
  RUHIG_SURFACE,
  RUHIG_CARD_SURFACE,
];
