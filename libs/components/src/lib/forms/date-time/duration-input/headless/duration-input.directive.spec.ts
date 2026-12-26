import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import '../../../../../test-helpers';
import { FormFieldDirective, LabelDirective } from '../../../form-field/headless';
import { DurationInputDriver, mountDurationInput } from '../../../testing/duration-input-driver';
import { DURATION_INPUT_IMPORTS } from '../duration-input.imports';
import { DURATION_INPUT_ERROR_CODES } from '../duration-input-errors';
import { DurationInputFieldDirective } from './duration-input-field.directive';

@Component({
  template: `
    <et-duration-input
      [value]="value()"
      [mixed]="mixed()"
      [durationFormat]="durationFormat()"
      [disabled]="disabled()"
      (valueChange)="value.set($event)"
      (mixedChange)="mixed.set($event)"
      (touchedChange)="touched.set($event)"
      placeholder="mm:ss"
    />
  `,
  imports: [DURATION_INPUT_IMPORTS],
})
class DurationInputTestHost {
  value = signal<number | null>(null);
  mixed = signal(false);
  touched = signal(false);
  disabled = signal(false);
  durationFormat = signal('mm:ss');
}

@Component({
  template: `<et-duration-input aria-label="Time logged" />`,
  imports: [DURATION_INPUT_IMPORTS],
})
class AriaLabelDurationInputTestHost {}

@Component({
  template: `
    <div etFormField>
      <et-label>Projected label</et-label>
      <et-duration-input aria-labelledby="external-label-id" />
    </div>
  `,
  imports: [DURATION_INPUT_IMPORTS, FormFieldDirective, LabelDirective],
})
class AriaLabelledbyOverrideTestHost {}

describe('DurationInputDirective accessible name forwarding', () => {
  it('forwards a consumer aria-label onto the field', () => {
    const driver = mountDurationInput(AriaLabelDurationInputTestHost);

    expect(driver.field().getAttribute('aria-label')).toBe('Time logged');
  });

  it('lets a consumer aria-labelledby override the projected label id', () => {
    const driver = mountDurationInput(AriaLabelledbyOverrideTestHost, { directiveSelector: 'et-duration-input' });

    expect(driver.field().getAttribute('aria-labelledby')).toBe('external-label-id');
  });
});

describe('DurationInputDirective', () => {
  let driver: DurationInputDriver<DurationInputTestHost>;

  beforeEach(() => {
    driver = mountDurationInput(DurationInputTestHost);
  });

  it('renders a numeric text field', () => {
    expect(driver.field().getAttribute('type')).toBe('text');
    expect(driver.field().getAttribute('inputmode')).toBe('numeric');
  });

  it('displays a preset value formatted', () => {
    driver.host.value.set(90_000);
    driver.tick();

    expect(driver.fieldValue()).toBe('01:30');
  });

  it('commits a lenient bare-digit entry on blur (130 → 1:30)', () => {
    driver.focus();
    driver.type('130');
    driver.blur();

    expect(driver.host.value()).toBe(90_000);
    expect(driver.fieldValue()).toBe('01:30');
  });

  it('commits and reformats in place on Enter', () => {
    driver.focus();
    driver.type('90');
    driver.enter();

    expect(driver.host.value()).toBe(90_000);
    expect(driver.fieldValue()).toBe('01:30');
  });

  it('does not commit the Enter that ends an IME composition', () => {
    driver.focus();
    driver.type('90');
    driver.press('Enter', { isComposing: true });

    expect(driver.host.value()).toBeNull();
  });

  it('respects a custom format layout', () => {
    driver.host.durationFormat.set('hh:mm:ss');
    driver.tick();

    driver.focus();
    driver.type('12345');
    driver.blur();

    expect(driver.host.value()).toBe(5_025_000);
    expect(driver.fieldValue()).toBe('01:23:45');
  });

  it('warns about a durationFormat with letters that are no tokens', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    driver.tick();
    expect(warn).not.toHaveBeenCalled();

    driver.host.durationFormat.set('mm:ss.ff');
    driver.tick();

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('durationFormat "mm:ss.ff"'));

    warn.mockRestore();
  });

  it('keeps unparseable text visible and flags a parse error', () => {
    driver.focus();
    driver.type('abc');
    driver.blur();

    expect(driver.host.value()).toBeNull();
    expect(driver.durationInput.parseError()).toBe(true);
    expect(driver.fieldValue()).toBe('abc');
    expect(driver.durationInput.shouldDisplayError()).toBe(true);
  });

  it('replaces unparseable text when code writes a value', () => {
    driver.focus();
    driver.type('abc');
    driver.blur();
    driver.host.value.set(90_000);
    driver.fixture.detectChanges();

    expect(driver.fieldValue()).toBe('01:30');
    expect(driver.durationInput.parseError()).toBe(false);
  });

  it('clears unparseable text when the control is reset to untouched', () => {
    driver.focus();
    driver.type('abc');
    driver.blur();
    driver.durationInput.touched.set(false);
    driver.fixture.detectChanges();

    expect(driver.fieldValue()).toBe('');
    expect(driver.durationInput.parseError()).toBe(false);
  });

  it('clears the value on an empty commit', () => {
    driver.host.value.set(90_000);
    driver.tick();

    driver.focus();
    driver.type('');
    driver.blur();

    expect(driver.host.value()).toBeNull();
    expect(driver.durationInput.parseError()).toBe(false);
  });

  it('keeps a value finer than the smallest segment through a focus and blur', () => {
    driver.host.value.set(1500);
    driver.tick();

    driver.focus();
    driver.blur();

    expect(driver.host.value()).toBe(1500);
  });

  it('keeps a negative value through a focus and blur', () => {
    driver.host.value.set(-90_000);
    driver.tick();

    driver.focus();
    driver.blur();

    expect(driver.host.value()).toBe(-90_000);
  });

  it('marks the control touched on blur', () => {
    driver.focus();
    expect(document.activeElement).toBe(driver.field());

    driver.blur();
    expect(document.activeElement).not.toBe(driver.field());

    expect(driver.host.touched()).toBe(true);
  });

  it('ignores input while disabled', () => {
    driver.host.disabled.set(true);
    driver.tick();

    expect(driver.field().disabled).toBe(true);

    driver.durationInput.commitInput('130');
    expect(driver.host.value()).toBeNull();
  });
});

@Component({
  template: `<input etDurationInputField />`,
  imports: [DurationInputFieldDirective],
})
class OrphanDurationInputFieldTestHost {}

describe('DurationInputFieldDirective errors', () => {
  it('rejects a field outside its host while the directive is constructed', () => {
    TestBed.configureTestingModule({ imports: [OrphanDurationInputFieldTestHost] });

    expect(() => TestBed.createComponent(OrphanDurationInputFieldTestHost)).toThrow(
      `ET${DURATION_INPUT_ERROR_CODES.FIELD_OUTSIDE_DURATION_INPUT}`,
    );
  });
});
