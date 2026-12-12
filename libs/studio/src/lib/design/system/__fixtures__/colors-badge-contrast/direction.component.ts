export const surfaceThemes = [
  {
    name: 'dark-sunken',
    type: 'dark',
    elevation: -1,
    background: '8 2 4',
    color: '244 232 222',
    colorMuted: '188 176 169',
    colorSubtle: '154 142 138',
    border: '46 34 37',
  },
  {
    name: 'dark',
    type: 'dark',
    elevation: 0,
    isDefault: true,
    background: '27 13 17',
    color: '244 232 222',
    colorMuted: '190 177 171',
    colorSubtle: '157 144 140',
    border: '64 48 52',
  },
  {
    name: 'dark-elevated',
    type: 'dark',
    elevation: 1,
    background: '46 28 33',
    color: '244 232 222',
    colorMuted: '193 181 174',
    colorSubtle: '162 150 145',
    border: '86 66 70',
  },
  {
    name: 'dark-elevated-2',
    type: 'dark',
    elevation: 2,
    background: '68 47 52',
    color: '244 232 222',
    colorMuted: '196 184 177',
    colorSubtle: '168 155 150',
    border: '108 86 90',
    colorThemeVariants: { brand: 'brand-on-elevated' },
  },
  {
    name: 'light',
    type: 'light',
    elevation: 0,
    background: '244 232 222',
    color: '27 13 17',
    colorMuted: '88 68 68',
    colorSubtle: '112 92 90',
    border: '214 198 188',
    colorThemeVariants: { brand: 'brand-on-light' },
  },
];

export const colorThemes = [
  {
    name: 'brand',
    isDefault: true,
    primary: {
      color: {
        default: '236 106 76',
        hover: '238 124 97',
        focus: '238 124 97',
        active: '201 90 65',
        disabled: '111 50 41',
      },
      onColor: { default: '27 13 17' },
    },
  },
  {
    name: 'brand-secondary',
    primary: {
      color: {
        default: '244 232 222',
        hover: '245 235 226',
        focus: '245 235 226',
        active: '207 197 189',
        disabled: '114 101 99',
      },
      onColor: { default: '27 13 17' },
    },
  },
  {
    name: 'brand-on-elevated',
    primary: {
      color: {
        default: '244 140 116',
        hover: '246 156 134',
        focus: '246 156 134',
        active: '240 128 104',
        disabled: '120 64 54',
      },
      onColor: { default: '27 13 17' },
    },
  },
  {
    name: 'brand-on-light',
    primary: {
      color: {
        default: '178 62 38',
        hover: '160 54 32',
        focus: '160 54 32',
        active: '142 46 28',
        disabled: '214 170 156',
      },
      onColor: { default: '244 232 222' },
    },
  },
  {
    name: 'success',
    type: 'success',
    primary: {
      color: {
        default: '46 160 96',
        hover: '71 171 115',
        focus: '71 171 115',
        active: '39 136 82',
        disabled: '35 72 49',
      },
      onColor: { default: '0 0 0' },
    },
  },
  {
    name: 'warning',
    type: 'warning',
    primary: {
      color: {
        default: '222 160 40',
        hover: '226 171 66',
        focus: '226 171 66',
        active: '189 136 34',
        disabled: '105 72 26',
      },
      onColor: { default: '0 0 0' },
    },
  },
  {
    name: 'error',
    type: 'error',
    primary: {
      color: {
        default: '196 40 92',
        hover: '206 58 106',
        focus: '206 58 106',
        active: '168 34 79',
        disabled: '100 31 53',
      },
      onColor: { default: '255 255 255' },
    },
  },
];
