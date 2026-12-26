import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form, FormField, maxLength } from '@angular/forms/signals';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import { INPUT_IMPORTS, InputDirective, MASKED_INPUT_IMPORTS } from '../index';
import { TEST_COLOR_THEMES } from '../lib/testing/color-themes';
import '../test-helpers';
import { Scenario, useScenario } from './harness';

@Component({
  selector: 'et-scenario-enforced-answer',
  imports: [INPUT_IMPORTS, MASKED_INPUT_IMPORTS, InputDirective, FormField],
  template: `
    <et-input [formField]="answers.text" [enforceMaxLength]="enforced()" class="schema" aria-label="Answer" />
    <et-input [enforceMaxLength]="enforced()" [maxLength]="limit()" class="plain" aria-label="Plain" />
    <et-input
      [enforceMaxLength]="enforced()"
      [etInputMask]="mask()"
      [maxLength]="8"
      class="masked"
      aria-label="Masked"
    />
    <input [enforceMaxLength]="enforced()" [maxLength]="5" class="native" etInput maxlength="99" aria-label="Native" />
  `,
})
class EnforcedAnswerComponent {
  enforced = signal(true);
  limit = signal<number | undefined>(20);
  mask = signal<string | null>('00/00/0000');
  model = signal({ text: '' });
  answers = form(this.model, (path) => maxLength(path.text, 255));
}

const render = (s: Scenario) => {
  s.tick();
  s.flush();
};

describe('enforced max length', () => {
  const scenario = useScenario({ providers: [provideColorThemesWithTailwind4(TEST_COLOR_THEMES)] });

  it('puts the limit on the native control only while it is enforced', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(EnforcedAnswerComponent);
    const host = fixture.nativeElement as HTMLElement;
    const { enforced, limit, mask } = fixture.componentInstance;
    const limits = () =>
      ['.schema input', '.plain input', '.masked input', '.native'].map(
        (selector) => host.querySelector(selector)?.getAttribute('maxlength') ?? null,
      );

    render(s);
    expect(limits()).toEqual(['255', '20', null, '5']);

    limit.set(undefined);
    mask.set(null);
    render(s);
    expect(limits()).toEqual(['255', null, '8', '5']);

    enforced.set(false);
    render(s);
    expect(limits()).toEqual([null, null, null, '99']);
  });
});
