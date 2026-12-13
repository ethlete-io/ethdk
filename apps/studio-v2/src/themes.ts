import { ColorTheme } from '@ethlete/core';

export const BRAND_THEME: ColorTheme = {
  name: 'brand',
  isDefault: true,
  primary: {
    color: {
      default: '37 174 167',
      hover: '65 193 186',
      focus: '73 199 192',
      active: '0 145 140',
      disabled: '79 119 116',
    },
    onColor: {
      default: '5 18 17',
      disabled: '23 34 33',
    },
    inkColor: {
      default: '103 210 204',
      hover: '103 210 204',
      focus: '103 210 204',
      active: '103 210 204',
      disabled: '51 85 82',
    },
  },
};

export const NEUTRAL_INK_THEME: ColorTheme = {
  name: 'studio-neutral-ink',
  isDefault: true,
  primary: {
    color: {
      default: '23 23 23',
      hover: '64 64 64',
      focus: '64 64 64',
      active: '0 0 0',
      disabled: '163 163 163',
    },
    onColor: {
      default: '255 255 255',
      disabled: '245 245 245',
    },
    inkColor: {
      default: '23 23 23',
      hover: '23 23 23',
      focus: '23 23 23',
      active: '23 23 23',
      disabled: '115 115 115',
    },
  },
};

export const STAND_IN_ACCENT_THEME: ColorTheme = {
  name: 'studio-stand-in-accent',
  isDefault: false,
  primary: {
    color: {
      default: '13 148 136',
      hover: '15 118 110',
      focus: '15 118 110',
      active: '17 94 89',
      disabled: '153 204 199',
    },
    onColor: {
      default: '255 255 255',
      disabled: '240 250 249',
    },
    inkColor: {
      default: '15 118 110',
      hover: '17 94 89',
      focus: '17 94 89',
      active: '19 78 74',
      disabled: '120 160 156',
    },
  },
};

export const DANGER_THEME: ColorTheme = {
  name: 'danger',
  type: 'error',
  primary: {
    color: {
      default: '247 93 89',
      hover: '252 122 115',
      focus: '252 122 115',
      active: '222 69 68',
      disabled: '150 97 93',
    },
    onColor: {
      default: '32 10 8',
      disabled: '42 27 25',
    },
    inkColor: {
      default: '249 158 155',
      hover: '249 158 155',
      focus: '249 158 155',
      active: '249 158 155',
      disabled: '99 67 66',
    },
  },
};

export const SUCCESS_THEME: ColorTheme = {
  name: 'success',
  type: 'success',
  primary: {
    color: {
      default: '144 205 64',
      hover: '160 222 83',
      focus: '160 222 83',
      active: '117 176 21',
      disabled: '106 128 84',
    },
    onColor: {
      default: '14 26 1',
      disabled: '31 39 23',
    },
    inkColor: {
      default: '173 225 115',
      hover: '173 225 115',
      focus: '173 225 115',
      active: '173 225 115',
      disabled: '72 90 54',
    },
  },
};

export const WARNING_THEME: ColorTheme = {
  name: 'warning',
  type: 'warning',
  primary: {
    color: {
      default: '239 168 49',
      hover: '255 184 70',
      focus: '255 184 70',
      active: '208 139 0',
      disabled: '140 115 79',
    },
    onColor: {
      default: '32 19 1',
      disabled: '43 34 22',
    },
    inkColor: {
      default: '245 198 109',
      hover: '245 198 109',
      focus: '245 198 109',
      active: '245 198 109',
      disabled: '96 81 52',
    },
  },
};

export const THEMES = [BRAND_THEME, DANGER_THEME, SUCCESS_THEME, WARNING_THEME];
