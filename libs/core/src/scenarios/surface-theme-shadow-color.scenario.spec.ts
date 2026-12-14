import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { surfaceThemeCss, ThemeCssSurfaceTheme } from '../../design/theme-css';
import { ProvideSurfaceDirective, provideSurfaceThemesWithTailwind4, SurfaceTheme } from '../index';
import { useScenario } from './harness';

const SURFACE_THEMES: (SurfaceTheme & ThemeCssSurfaceTheme)[] = [
  {
    name: 'paper',
    type: 'light',
    elevation: 0,
    isDefault: true,
    background: '255 255 255',
    color: '0 0 0',
    colorMuted: '120 120 120',
    colorSubtle: '140 140 140',
    border: '160 160 160',
  },
  {
    name: 'night',
    type: 'dark',
    elevation: 0,
    isDefault: true,
    background: '20 20 20',
    color: '255 255 255',
    colorMuted: '120 120 120',
    colorSubtle: '140 140 140',
    border: '60 60 60',
    shadowColor: '10 0 40',
  },
];

// jsdom's getComputedStyle skips rules inside `@layer`, where theme-css puts every surface scope.
const declaredValueOf = (sheet: CSSStyleSheet | null, element: Element, property: string) => {
  const values: string[] = [];
  const visit = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule && element.matches(rule.selectorText)) {
        const value = rule.style.getPropertyValue(property).trim();

        if (value) values.push(value);
      } else if ('cssRules' in rule) {
        visit(rule.cssRules as CSSRuleList);
      }
    }
  };

  if (sheet) visit(sheet.cssRules);

  return values.at(-1) ?? '';
};

@Component({
  selector: 'et-scenario-surface-shadow',
  imports: [ProvideSurfaceDirective],
  template: `
    <section class="paper" etProvideSurface="paper"></section>
    <section class="night" etProvideSurface="night"></section>
  `,
})
class SurfaceShadowComponent {}

describe('surface theme shadow colour scenarios', () => {
  const scenario = useScenario({ providers: [provideSurfaceThemesWithTailwind4(SURFACE_THEMES)] });

  it('gives every surface the generated theme css applies a shadow colour', () => {
    const s = scenario();
    const style = document.createElement('style');
    style.textContent = surfaceThemeCss(SURFACE_THEMES, { tailwind: false });
    document.head.appendChild(style);

    try {
      const fixture = TestBed.createComponent(SurfaceShadowComponent);
      s.tick();

      const shadowColorOf = (selector: string) => {
        const element = (fixture.nativeElement as HTMLElement).querySelector(selector);

        if (!element) throw new Error(`${selector} is not rendered`);

        return declaredValueOf(style.sheet, element, '--et-shadow-color');
      };

      expect(shadowColorOf('.paper')).toBe('rgb(23 23 23)');
      expect(shadowColorOf('.night')).toBe('rgb(10 0 40)');
    } finally {
      style.remove();
    }
  });
});
