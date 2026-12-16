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

export const FRISCH_THEME: ColorTheme = {
  name: 'frisch',
  primary: {
    color: {
      default: '41 174 147',
      hover: '62 192 166',
      focus: '62 192 166',
      active: '30 150 126',
      disabled: '160 200 190',
    },
    onColor: { default: '16 59 51', disabled: '16 59 51' },
    inkColor: {
      default: '22 120 101',
      hover: '22 120 101',
      focus: '22 120 101',
      active: '22 120 101',
      disabled: '160 200 190',
    },
  },
};

export const KLAR_THEME: ColorTheme = {
  name: 'klar',
  primary: {
    color: {
      default: '23 105 211',
      hover: '48 126 228',
      focus: '48 126 228',
      active: '16 86 180',
      disabled: '150 175 210',
    },
    onColor: { default: '255 255 255', disabled: '255 255 255' },
    inkColor: {
      default: '23 105 211',
      hover: '23 105 211',
      focus: '23 105 211',
      active: '23 105 211',
      disabled: '150 175 210',
    },
  },
};

export const RUHIG_THEME: ColorTheme = {
  name: 'ruhig',
  primary: {
    color: {
      default: '99 131 103',
      hover: '114 148 118',
      focus: '114 148 118',
      active: '82 112 86',
      disabled: '170 180 170',
    },
    onColor: { default: '255 255 255', disabled: '255 255 255' },
    inkColor: {
      default: '79 107 83',
      hover: '79 107 83',
      focus: '79 107 83',
      active: '79 107 83',
      disabled: '170 180 170',
    },
  },
};

export const THEMES = [BRAND_THEME, DANGER_THEME, SUCCESS_THEME, WARNING_THEME, FRISCH_THEME, KLAR_THEME, RUHIG_THEME];
