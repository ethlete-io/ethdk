import { describe, expect, it } from 'vitest';
import {
  colourBoardOf,
  ContrastColorTheme,
  contrastFindingsOf,
  contrastOf,
  ContrastSurfaceTheme,
  TONE_STATES,
} from './theme-contrast';

const surface = (
  name: string,
  background: string,
  extra: Partial<ContrastSurfaceTheme> = {},
): ContrastSurfaceTheme => ({
  name,
  background,
  color: background === '255 255 255' ? '0 0 0' : '255 255 255',
  colorMuted: background === '255 255 255' ? '90 90 90' : '200 200 200',
  colorSubtle: background === '255 255 255' ? '140 140 140' : '150 150 150',
  ...extra,
});

const accent = (name: string, color: string, onColor: string, inkColor?: string): ContrastColorTheme => ({
  name,
  primary: {
    color: { default: color },
    onColor: { default: onColor },
    ...(inkColor === undefined ? {} : { inkColor: { default: inkColor } }),
  },
});

describe('theme contrast', () => {
  it('measures the WCAG ratio cut to one decimal, null for an unreadable colour', () => {
    expect(contrastOf('0 0 0', '255 255 255')).toBe(21);
    expect(contrastOf('0 0% 50%', '128 128 128')).toBe(1);
    expect(contrastOf('118 118 118', '255 255 255')).toBe(4.5);
    expect(contrastOf('119 119 119', '255 255 255')).toBe(4.4);
    expect(contrastOf('red', '0 0 0')).toBeNull();
  });

  it('holds subtle text to the mark threshold and muted text to the text threshold', () => {
    const findings = contrastFindingsOf({
      surfaceThemes: [surface('paper', '255 255 255', { colorMuted: '140 140 140', colorSubtle: '140 140 140' })],
    });

    expect(findings.map((finding) => finding.kind === 'surface-text' && [finding.role, finding.levels])).toEqual([
      ['colorMuted', [{ surface: 'paper', ratio: 3.3 }]],
    ]);
  });

  it('checks the tone text of the default accent on each surface after its colorThemeVariants swap and names readable tints', () => {
    const surfaceThemes = [
      surface('paper', '255 255 255'),
      surface('night', '20 20 20', { colorThemeVariants: { brand: 'brand-on-dark' } }),
    ];
    const colorThemes = [
      { ...accent('brand', '20 40 120', '255 255 255'), isDefault: true },
      accent('brand-on-dark', '150 180 255', '0 0 0'),
    ];

    expect(contrastFindingsOf({ surfaceThemes, colorThemes })).toEqual([]);

    const unswapped = contrastFindingsOf({
      surfaceThemes: [surfaceThemes[0]!, surface('night', '20 20 20')],
      colorThemes,
    });

    expect(unswapped.filter((finding) => finding.kind === 'tone-text' && finding.theme === 'brand')).toEqual([
      {
        kind: 'tone-text',
        placed: false,
        theme: 'brand',
        threshold: 4.5,
        places: ['rest', 'hover', 'focus', 'active'].map((state) => ({
          surface: 'night',
          drawn: 'brand',
          state,
          ratio: 1.4,
          readable: ['brand-on-dark'],
        })),
      },
    ]);
  });

  it('reads tone text from inkColor and its states, falling back to the fill colour', () => {
    const findings = contrastFindingsOf({
      surfaceThemes: [surface('paper', '255 255 255')],
      colorThemes: [
        {
          name: 'mint',
          isDefault: true,
          primary: {
            color: { default: '20 120 90' },
            onColor: { default: '255 255 255' },
            inkColor: { default: '20 110 80', hover: '120 200 170' },
          },
        },
      ],
    });

    expect(findings).toEqual([
      {
        kind: 'tone-text',
        placed: false,
        theme: 'mint',
        threshold: 4.5,
        places: [
          { surface: 'paper', drawn: 'mint', state: 'hover', ratio: 1.9, readable: [] },
          { surface: 'paper', drawn: 'mint', state: 'focus', ratio: 1.9, readable: [] },
        ],
      },
    ]);
  });

  it('reports no tone text finding for a tint that is not the default accent, however unreadable', () => {
    const findings = contrastFindingsOf({
      surfaceThemes: [surface('night', '20 20 20')],
      colorThemes: [accent('navy', '20 40 120', '255 255 255')],
    }).filter(({ kind }) => kind === 'tone-text');

    expect(findings).toEqual([]);
  });

  it('checks a placed tint on the level it is placed on, the base level raised within its type', () => {
    const surfaceThemes = [
      surface('page', '255 255 255', { type: 'light', elevation: 0, isDefault: true }),
      surface('night', '20 20 20', { type: 'dark', elevation: 0 }),
      surface('night-elevated', '30 30 30', { type: 'dark', elevation: 1 }),
    ];
    const colorThemes = [accent('navy', '20 40 120', '255 255 255'), accent('sky', '120 200 250', '0 0 0')];

    const toneText = (placed: { color: string; surface: string | null; raise: number }[]) =>
      contrastFindingsOf({ surfaceThemes, colorThemes }, { placed }).filter(({ kind }) => kind === 'tone-text');

    expect(toneText([{ color: 'navy', surface: null, raise: 0 }])).toEqual([]);
    expect(toneText([{ color: 'navy', surface: 'night', raise: 1 }])).toEqual([
      {
        kind: 'tone-text',
        placed: true,
        theme: 'navy',
        threshold: 4.5,
        places: TONE_STATES.map((state) => ({
          surface: 'night-elevated',
          drawn: 'navy',
          state,
          ratio: 1.2,
          readable: ['sky'],
        })),
      },
    ]);
  });

  it('pairs each surface with its text roles and each tint as fill and as text on every level, marking unusable ones', () => {
    const board = colourBoardOf({
      surfaceThemes: [
        {
          name: 'paper',
          background: '255 255 255',
          color: '0 0 0',
          colorMuted: '118 118 118',
          colorSubtle: '200 200 200',
        },
        surface('night', '20 20 20', { colorThemeVariants: { navy: 'sky' } }),
      ],
      colorThemes: [accent('navy', '20 40 120', '255 255 255'), accent('sky', '150 180 255', '0 0 0')],
    });

    expect(board.surfaces[0]?.pairs.map(({ label, ratio, note }) => [label, ratio, note])).toEqual([
      ['Text', 21, null],
      ['Text gedämpft', 4.5, null],
      ['Text dezent', 1.6, 'unter AA'],
    ]);
    expect(board.accents[0]?.fill.background).toBe('rgb(20 40 120)');
    expect(board.accents.map(({ name, asText }) => [name, asText.map(({ label, note }) => [label, note])])).toEqual([
      [
        'navy',
        [
          ['paper', null],
          ['night', 'hier nicht nutzbar'],
        ],
      ],
      [
        'sky',
        [
          ['paper', 'hier nicht nutzbar'],
          ['night', null],
        ],
      ],
    ]);
  });
});
