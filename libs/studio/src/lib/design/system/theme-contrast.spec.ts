import { describe, expect, it } from 'vitest';
import {
  colourBoardOf,
  ContrastColorTheme,
  contrastFindingsOf,
  contrastOf,
  ContrastSurfaceTheme,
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

  it('checks tone text against each surface after its colorThemeVariants swap, and never the swapped-in variant itself', () => {
    const surfaceThemes = [
      surface('paper', '255 255 255'),
      surface('night', '20 20 20', { colorThemeVariants: { brand: 'brand-on-dark' } }),
    ];
    const colorThemes = [accent('brand', '20 40 120', '255 255 255'), accent('brand-on-dark', '150 180 255', '0 0 0')];

    expect(contrastFindingsOf({ surfaceThemes, colorThemes })).toEqual([]);

    const unswapped = contrastFindingsOf({
      surfaceThemes: [surfaceThemes[0]!, surface('night', '20 20 20')],
      colorThemes,
    });

    expect(unswapped.filter((finding) => finding.kind === 'tone-text' && finding.theme === 'brand')).toEqual([
      {
        kind: 'tone-text',
        theme: 'brand',
        threshold: 4.5,
        places: ['rest', 'hover', 'focus', 'active'].map((state) => ({
          surface: 'night',
          drawn: 'brand',
          state,
          ratio: 1.4,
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
        theme: 'mint',
        threshold: 4.5,
        places: [
          { surface: 'paper', drawn: 'mint', state: 'hover', ratio: 1.9 },
          { surface: 'paper', drawn: 'mint', state: 'focus', ratio: 1.9 },
        ],
      },
    ]);
  });

  it('pairs each surface with its text roles and each chosen accent as fill and as text on each surface', () => {
    const board = colourBoardOf({
      surfaceThemes: [
        {
          name: 'paper',
          background: '255 255 255',
          color: '0 0 0',
          colorMuted: '118 118 118',
          colorSubtle: '200 200 200',
        },
        surface('night', '20 20 20', { colorThemeVariants: { accent: 'accent-on-dark' } }),
      ],
      colorThemes: [accent('accent', '82 217 193', '16 17 18'), accent('accent-on-dark', '120 240 220', '0 0 0')],
    });

    expect(board.surfaces[0]?.pairs.map(({ label, ratio, below }) => [label, ratio, below])).toEqual([
      ['Text', 21, false],
      ['Text gedämpft', 4.5, false],
      ['Text dezent', 1.6, true],
    ]);
    expect(board.accents.map(({ name }) => name)).toEqual(['accent']);
    expect(board.accents[0]?.fill.background).toBe('rgb(82 217 193)');
    expect(board.accents[0]?.asText.map(({ label, text }) => [label, text])).toEqual([
      ['paper', 'rgb(82 217 193)'],
      ['night (als accent-on-dark)', 'rgb(120 240 220)'],
    ]);
  });
});
