import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { colorThemes, surfaceThemes } from './__fixtures__/colors-badge-contrast/direction.component';
import { ContrastThemes, tonalContrastFindingsOf } from './theme-contrast';
import { contrastProblemsOfFile } from './v2-theme-levels';

const COLOURS = join(__dirname, '__fixtures__/colors-badge-contrast/direction.component.ts');

describe('colours check on the tint inherited SDK parts draw', () => {
  it('reports the badge text on its tint per tone and surface, with the fix', () => {
    const messages = contrastProblemsOfFile(COLOURS).map(({ message }) => message);
    const light = messages.find((message) => message.startsWith('colour theme error: text on its tint'));

    expect(light).toContain('light 3.6:1');
    expect(light).toContain('fix: darken the error text, or register an own error tone that reads on dark');
    expect(light).not.toMatch(/colorThemeVariants \{ \w+: '/u);
    expect(messages.find((message) => message.startsWith('colour theme success: text on its tint'))).toContain(
      'dark-elevated-2 3.0:1',
    );
  });

  it('does not report swap targets as tones of their own', () => {
    const messages = contrastProblemsOfFile(COLOURS).map(({ message }) => message);

    expect(messages.some((message) => message.startsWith('colour theme brand-on-light: text on its tint'))).toBe(false);
  });

  it('names only the colour themes and surfaces a drawing renders', () => {
    const themes = { surfaceThemes, colorThemes } as ContrastThemes;
    const all = tonalContrastFindingsOf(themes);
    const rendered = tonalContrastFindingsOf(themes, { colors: ['success'], surfaces: ['dark-elevated', null] });

    expect(all.length).toBeGreaterThan(1);
    expect(rendered).toHaveLength(1);
    expect(rendered[0]).toMatchObject({ kind: 'tonal-text', theme: 'success' });
    expect(rendered[0]?.kind === 'tonal-text' && rendered[0].places.map(({ surface }) => surface)).toEqual([
      'dark-elevated',
    ]);
  });

  it('keeps a remedy on the colour theme it measured, never another one', () => {
    const messages = contrastProblemsOfFile(COLOURS).map(({ message }) => message);

    for (const theme of ['error', 'success', 'warning'])
      expect(messages.find((message) => message.startsWith(`colour theme ${theme}: text on its tint`))).not.toMatch(
        /colorThemeVariants \{ \w+: '(?!\w*-on-)/u,
      );
  });
});
