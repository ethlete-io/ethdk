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

export const SURFACE_THEMES = [DARK_SURFACE, DARK_ELEVATED_SURFACE, DARK_ELEVATED_2_SURFACE];

export const NEUTRAL_LIGHT_SURFACE: SurfaceTheme = {
  name: 'studio-neutral-light',
  type: 'light',
  elevation: 0,
  isDefault: true,
  tint: '82 82 82',
  controlText: {
    default: '82 82 82',
    hover: '23 23 23',
    focus: '23 23 23',
    active: '23 23 23',
    disabled: '163 163 163',
  },
  background: '255 255 255',
  color: '23 23 23',
  colorMuted: '82 82 82',
  colorSubtle: '115 115 115',
  border: '229 229 229',
};
