import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import '../../../../test-helpers';
import { expectDescribedByPointsAtErrors } from '../../testing/described-by';
import { HintComponent } from '../../form-field/hint.component';
import { mountControl } from '../../../testing/control-driver';
import { LabelDirective } from '../../form-field/headless';
import { mountOtpInput, OtpInputDriver } from '../../testing/otp-input-driver';
import { OTP_INPUT_IMPORTS } from '../otp-input.imports';
import { OtpInputCharset, OtpInputDirective } from './otp-input.directive';

@Component({
  template: `
    <et-otp-input
      [value]="value()"
      [length]="length()"
      [charset]="charset()"
      [masked]="masked()"
      [readonly]="readonly()"
      (valueChange)="value.set($event)"
      (complete)="completions.push($event)"
    >
      <et-label>Test label</et-label>
    </et-otp-input>
  `,
  imports: [OTP_INPUT_IMPORTS, LabelDirective],
})
class OtpTestHost {
  value = signal('');
  length = signal(4);
  charset = signal<OtpInputCharset>('numeric');
  masked = signal(false);
  readonly = signal(false);
  completions: string[] = [];
}

describe('OtpInputDirective', () => {
  let driver: OtpInputDriver<OtpTestHost>;

  beforeEach(() => {
    driver = mountOtpInput(OtpTestHost);
  });

  it('renders one segment per character and a single autofill-ready input', () => {
    expect(driver.segmentCount()).toBe(4);
    expect(driver.attr('autocomplete')).toBe('one-time-code');
    expect(driver.attr('inputmode')).toBe('numeric');
  });

  it('builds the value from typed characters and fills the segments', () => {
    driver.type('12');

    expect(driver.host.value()).toBe('12');
    expect(driver.segmentTexts()).toEqual(['1', '2', null, null]);
  });

  it('strips characters outside the charset (pastes with separators included)', () => {
    driver.type('12-3 4x');

    expect(driver.host.value()).toBe('1234');
    expect(driver.fieldValue()).toBe('1234');
  });

  it('keeps every digit from a paste with separators, even at exactly the configured length', () => {
    driver.host.length.set(6);
    driver.tick();

    driver.type('123-456');

    expect(driver.host.value()).toBe('123456');
    expect(driver.host.completions).toEqual(['123456']);
  });

  it('truncates to the configured length', () => {
    driver.type('1234567');

    expect(driver.host.value()).toBe('1234');
  });

  it('emits completed exactly once per completion', () => {
    driver.type('123');
    expect(driver.host.completions).toEqual([]);

    driver.type('1234');
    expect(driver.host.completions).toEqual(['1234']);

    // editing within the completed state does not re-emit
    driver.type('1234');
    expect(driver.host.completions).toEqual(['1234']);

    // deleting and completing again emits again
    driver.type('123');
    driver.type('1235');
    expect(driver.host.completions).toEqual(['1234', '1235']);
  });

  it('emits completed for a programmatic value', () => {
    driver.host.value.set('1234');
    driver.tick();

    expect(driver.host.completions).toEqual(['1234']);

    driver.host.value.set('12');
    driver.tick();
    driver.host.value.set('1234');
    driver.tick();

    expect(driver.host.completions).toEqual(['1234', '1234']);
  });

  it('renders empty for a null value that escaped the string type', () => {
    driver.host.value.set(null as unknown as string);
    driver.tick();

    expect(driver.segmentTexts()).toEqual([null, null, null, null]);
    expect(driver.fieldValue()).toBe('');
    expect(driver.host.value()).toBeNull();
  });

  it('truncates the value when length shrinks', () => {
    driver.type('1234');

    driver.host.length.set(2);
    driver.tick();

    expect(driver.host.value()).toBe('12');
    expect(driver.fieldValue()).toBe('12');
    expect(driver.segmentTexts()).toEqual(['1', '2']);
    expect(driver.host.completions).toEqual(['1234']);
  });

  it('does not emit completed when a length shrink lands on the new length', () => {
    driver.type('12');

    driver.host.length.set(2);
    driver.tick();

    expect(driver.host.completions).toEqual([]);

    driver.type('1');
    driver.type('13');

    expect(driver.host.completions).toEqual(['13']);
  });

  it('strips the value when the charset narrows', () => {
    driver.host.charset.set('alphanumeric');
    driver.tick();
    driver.type('a1b2');

    driver.host.charset.set('numeric');
    driver.tick();

    expect(driver.host.value()).toBe('12');
  });

  it('masks the rendered characters, not the value', () => {
    driver.host.masked.set(true);
    driver.tick();

    driver.type('12');

    expect(driver.segmentTexts()).toEqual(['•', '•', null, null]);
    expect(driver.host.value()).toBe('12');
  });

  it('hides the native value from assistive technology while masked', () => {
    expect(driver.field().type).toBe('text');

    driver.host.masked.set(true);
    driver.tick();

    expect(driver.field().type).toBe('password');
  });

  it('supports alphanumeric and custom charsets', () => {
    driver.host.charset.set('alphanumeric');
    driver.tick();
    driver.type('a1-b2');
    expect(driver.host.value()).toBe('a1b2');

    driver.host.charset.set(/[a-f]/);
    driver.tick();
    driver.type('abc123def');
    expect(driver.host.value()).toBe('abcd');
  });

  it('ignores the g and y flags on a custom charset', () => {
    driver.host.charset.set(/[0-9]/g);
    driver.tick();
    driver.type('123456');
    expect(driver.host.value()).toBe('1234');

    driver.host.charset.set(/[0-9]/y);
    driver.tick();
    driver.type('567890');
    expect(driver.host.value()).toBe('5678');
  });

  it('marks the caret segment while focused', () => {
    driver.focus();
    driver.type('12');

    expect(driver.segmentCarets()).toEqual([false, false, true, false]);

    driver.type('1234');
    expect(driver.segmentCarets()).toEqual([false, false, false, true]);

    driver.blur();
    expect(driver.segmentCarets()).toEqual([false, false, false, false]);
  });

  it('shows no caret on a focused readonly field', () => {
    driver.host.value.set('12');
    driver.host.readonly.set(true);
    driver.tick();

    driver.focus();

    expect(driver.segmentCarets()).toEqual([false, false, false, false]);
    expect(driver.queryAll('.et-otp-input-caret')).toHaveLength(0);
  });
});

@Component({
  template: `
    <et-otp-input [(touched)]="touched" [errors]="errors" invalid name="otp">
      <et-label>Code</et-label>
      <et-hint>Six digits from the email</et-hint>
    </et-otp-input>
  `,
  imports: [OTP_INPUT_IMPORTS, HintComponent, LabelDirective],
})
class OtpInputWithErrorTestHost {
  errors = [{ kind: 'required', message: 'Enter the code' }];

  touched = signal(true);
}

describe('otp input support region', () => {
  it('should describe the native input by the rendered error', () => {
    const host = mountControl(OtpInputWithErrorTestHost).nativeElement as HTMLElement;

    expectDescribedByPointsAtErrors(host);
  });
});

@Component({
  template: `
    <input
      [value]="value()"
      [length]="length()"
      [masked]="masked()"
      [disabled]="disabled()"
      (valueChange)="value.set($event)"
      aria-label="Code"
      etOtpInput
    />
  `,
  imports: [OtpInputDirective],
})
class HeadlessOtpTestHost {
  value = signal('');
  length = signal(4);
  masked = signal(false);
  disabled = signal(false);
}

describe('headless etOtpInput', () => {
  let driver: OtpInputDriver<HeadlessOtpTestHost>;

  beforeEach(() => {
    driver = mountOtpInput(HeadlessOtpTestHost, { fieldSelector: 'input' });
  });

  it('carries the autofill and keyboard hints on the host input', () => {
    expect(driver.attr('autocomplete')).toBe('one-time-code');
    expect(driver.attr('inputmode')).toBe('numeric');
    expect(driver.attr('aria-label')).toBe('Code');
  });

  it('writes a programmatic value into the host input', () => {
    driver.type('12');
    driver.host.value.set('');
    driver.tick();

    expect(driver.fieldValue()).toBe('');

    driver.host.value.set('34');
    driver.tick();

    expect(driver.fieldValue()).toBe('34');
  });

  it('writes the re-sanitized value back after the length shrinks', () => {
    driver.type('1234');
    driver.host.length.set(2);
    driver.tick();

    expect(driver.host.value()).toBe('12');
    expect(driver.fieldValue()).toBe('12');
  });

  it('mirrors masked and disabled onto the host input', () => {
    driver.host.masked.set(true);
    driver.host.disabled.set(true);
    driver.tick();

    expect(driver.field().type).toBe('password');
    expect(driver.field().disabled).toBe(true);
  });
});

describe('OtpInputComponent text entered before the first render', () => {
  it('keeps the text', () => {
    const fixture = TestBed.createComponent(OtpTestHost);
    const field = (fixture.nativeElement as HTMLElement).querySelector('input') as HTMLInputElement;

    fixture.componentInstance.length.set(8);
    fixture.componentInstance.charset.set('alphanumeric');
    field.value = '12ab-34cd';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.autoDetectChanges();
    TestBed.tick();

    expect(field.value).toBe('12ab34cd');
    expect(fixture.componentInstance.value()).toBe('12ab34cd');
    expect(fixture.componentInstance.completions).toEqual(['12ab34cd']);
  });
});
