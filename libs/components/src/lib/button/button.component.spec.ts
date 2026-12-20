import { readFileSync } from 'node:fs';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import '../../test-helpers';
import { ButtonComponent } from './button.component';
import { BUTTON_SIZES, BUTTON_VARIANTS } from './button.types';

describe('ButtonComponent', () => {
  let fixture: ComponentFixture<ButtonComponent>;
  let host: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ButtonComponent] });
    fixture = TestBed.createComponent(ButtonComponent);
    host = fixture.nativeElement;
  });

  describe('variant', () => {
    it('defaults to data-variant="filled"', () => {
      fixture.detectChanges();
      expect(host.getAttribute('data-variant')).toBe('filled');
    });

    it('reflects custom variant in data-variant', () => {
      fixture.componentRef.setInput('variant', BUTTON_VARIANTS.OUTLINE);
      fixture.detectChanges();
      expect(host.getAttribute('data-variant')).toBe('outline');
    });
  });

  describe('size', () => {
    it('defaults to data-size="md"', () => {
      fixture.detectChanges();
      expect(host.getAttribute('data-size')).toBe('md');
    });

    it('reflects custom size in data-size', () => {
      fixture.componentRef.setInput('size', BUTTON_SIZES.LG);
      fixture.detectChanges();
      expect(host.getAttribute('data-size')).toBe('lg');
    });
  });

  describe('icon alignment', () => {
    it('defaults to data-icon-alignment="start"', () => {
      fixture.detectChanges();
      expect(host.getAttribute('data-icon-alignment')).toBe('start');
    });

    it('reflects custom alignment in data-icon-alignment', () => {
      fixture.componentRef.setInput('iconAlignment', 'end');
      fixture.detectChanges();
      expect(host.getAttribute('data-icon-alignment')).toBe('end');
    });
  });

  describe('stretch contents', () => {
    it('has no data-stretch-contents by default', () => {
      fixture.detectChanges();
      expect(host.hasAttribute('data-stretch-contents')).toBe(false);
    });

    it('sets data-stretch-contents for an empty attribute value', () => {
      fixture.componentRef.setInput('stretchContents', '');
      fixture.detectChanges();
      expect(host.getAttribute('data-stretch-contents')).toBe('true');
    });

    it('removes data-stretch-contents again when turned off', () => {
      fixture.componentRef.setInput('stretchContents', true);
      fixture.detectChanges();
      fixture.componentRef.setInput('stretchContents', false);
      fixture.detectChanges();
      expect(host.hasAttribute('data-stretch-contents')).toBe(false);
    });
  });

  describe('loading state', () => {
    it('does not render the spinner by default', () => {
      fixture.detectChanges();
      expect(host.querySelector('et-spinner')).toBeNull();
    });

    it('renders the spinner when loading', () => {
      fixture.componentRef.setInput('loading', true);
      fixture.detectChanges();
      expect(host.querySelector('et-spinner')).not.toBeNull();
    });

    it('keeps the spinner indeterminate while no progress is given', () => {
      fixture.componentRef.setInput('loading', true);
      fixture.detectChanges();

      const spinner = host.querySelector('et-spinner');

      expect(spinner?.classList.contains('et-spinner--determinate')).toBe(false);
      expect(spinner?.getAttribute('aria-valuenow')).toBeNull();
    });

    it('switches the spinner to determinate when progress is given', () => {
      fixture.componentRef.setInput('loading', true);
      fixture.componentRef.setInput('progress', 42);
      fixture.detectChanges();

      const spinner = host.querySelector('et-spinner');

      expect(spinner?.classList.contains('et-spinner--determinate')).toBe(true);
      expect(spinner?.getAttribute('aria-valuenow')).toBe('42');
    });

    it('treats progress 0 as determinate', () => {
      fixture.componentRef.setInput('loading', true);
      fixture.componentRef.setInput('progress', 0);
      fixture.detectChanges();

      expect(host.querySelector('et-spinner')?.classList.contains('et-spinner--determinate')).toBe(true);
    });
  });

  describe('emitAriaPressed', () => {
    it('reports aria-pressed on a toggle by default', () => {
      fixture.componentRef.setInput('pressed', false);
      fixture.detectChanges();
      expect(host.getAttribute('aria-pressed')).toBe('false');
    });

    it('omits aria-pressed when emitAriaPressed is false', () => {
      fixture.componentRef.setInput('pressed', true);
      fixture.componentRef.setInput('emitAriaPressed', false);
      fixture.detectChanges();
      expect(host.getAttribute('aria-pressed')).toBeNull();
    });
  });

  describe('pressed variant', () => {
    it('has no data-pressed-variant when not pressed', () => {
      fixture.detectChanges();
      expect(host.getAttribute('data-pressed-variant')).toBeNull();
    });

    it('maps filled to outline when pressed', () => {
      fixture.componentRef.setInput('variant', BUTTON_VARIANTS.FILLED);
      fixture.componentRef.setInput('pressed', true);
      fixture.detectChanges();
      expect(host.getAttribute('data-pressed-variant')).toBe('outline');
    });

    it('maps outline to filled when pressed', () => {
      fixture.componentRef.setInput('variant', BUTTON_VARIANTS.OUTLINE);
      fixture.componentRef.setInput('pressed', true);
      fixture.detectChanges();
      expect(host.getAttribute('data-pressed-variant')).toBe('filled');
    });

    it('maps tonal to filled when pressed', () => {
      fixture.componentRef.setInput('variant', BUTTON_VARIANTS.TONAL);
      fixture.componentRef.setInput('pressed', true);
      fixture.detectChanges();
      expect(host.getAttribute('data-pressed-variant')).toBe('filled');
    });

    it('maps transparent to tonal when pressed', () => {
      fixture.componentRef.setInput('variant', BUTTON_VARIANTS.TRANSPARENT);
      fixture.componentRef.setInput('pressed', true);
      fixture.detectChanges();
      expect(host.getAttribute('data-pressed-variant')).toBe('tonal');
    });
  });

  describe('outline background token', () => {
    const css = readFileSync(`${__dirname}/button.component.css`, 'utf8');

    it('mixes the opacity ramp into --et-button-outline-background, transparent by default, resting and pressed', () => {
      const ramp =
        /--_et-button-background:\s*color-mix\(\s*in srgb,\s*var\(--et-tone-fill\) calc\(var\(--_et-tone-fill-opacity, 1\) \* 100%\),\s*var\(--et-button-outline-background, transparent\)\s*\);/g;

      expect(css.match(ramp) ?? []).toHaveLength(2);
      expect(css).toMatch(/\[data-variant='outline'\]\)\s*\{\s*--_et-button-background:\s*color-mix\(/);
      expect(css).toMatch(/\[data-pressed-variant='outline'\]\)\s*\{[^}]*?--_et-button-background:\s*color-mix\(/s);
    });

    it('never wraps the opacity ramp in a var() fallback that the token would skip', () => {
      expect(css).not.toMatch(/--_et-button-background:\s*var\(\s*--et-button-outline-background/);
    });
  });
});
