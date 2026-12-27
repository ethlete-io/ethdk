import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormField, form, required } from '@angular/forms/signals';
import '../../../../../test-helpers';
import { FormFieldDirective, LabelDirective } from '../../../form-field/headless';
import { InputMaskDirective } from '../../../masked-input/headless';
import { silenceExpectedConsole } from '../../../../testing/expected-console';
import { pressKey, tick } from '../../../../testing/driver-core';
import { DatePickerDriver, mountDatePicker, typeMasked } from '../../../testing/date-picker-driver';
import { FORM_FIELD_IMPORTS } from '../../../form-field/form-field.imports';
import { DATE_RANGE_INPUT_IMPORTS } from '../date-range-input.imports';
import { describeExpandedStateContract } from '../../../testing/expanded-contract';
import { describeMixedStateContract } from '../../../testing/mixed-state-contract';
import { describePickerCommitContract } from '../../../testing/picker-commit-contract';
import { DatePickerSurfaceDirective } from '../../picker/date-picker-surface.directive';
import { DatePickerTriggerDirective } from '../../picker/date-picker-trigger.directive';
import { DATE_RANGE_INPUT_ERROR_CODES } from '../date-range-input-errors';
import { DateRangeInputFieldDirective } from './date-range-input-field.directive';
import { DateRangeInputDirective, DateRangeValue } from './date-range-input.directive';
import { CalendarPrecision } from '../../../../calendar/headless';

@Component({
  template: `
    <div
      #rangeInput="etDateRangeInput"
      [(value)]="value"
      [(mixed)]="mixed"
      [disabled]="disabled()"
      [readonly]="readonly()"
      [precision]="precision()"
      [displayFormat]="displayFormat()"
      [valueFormat]="valueFormat()"
      etDateRangeInput
    >
      <input class="start" etDateRangeInputField side="start" />
      <input class="end" etDateRangeInputField side="end" />
      <button class="open-picker" etDatePickerTrigger>open</button>

      <ng-template etDatePickerSurface>
        <button
          (click)="rangeInput.selectCalendarRange({ start: pickStart, end: null })"
          class="pick-start"
          type="button"
        >
          start
        </button>
        <button
          (click)="rangeInput.selectCalendarRange({ start: pickStart, end: pickEnd })"
          class="pick-full"
          type="button"
        >
          full
        </button>
      </ng-template>
    </div>
  `,
  imports: [
    DateRangeInputDirective,
    DateRangeInputFieldDirective,
    DatePickerTriggerDirective,
    DatePickerSurfaceDirective,
  ],
})
class DateRangeInputTestHost {
  value = signal<DateRangeValue>({ start: null, end: null });
  mixed = signal(false);
  disabled = signal(false);
  readonly = signal(false);
  valueFormat = signal('yyyy-MM-dd');
  displayFormat = signal<string | null>(null);
  precision = signal<CalendarPrecision>('day');
  pickStart = new Date(2026, 6, 8);
  pickEnd = new Date(2026, 6, 23);
}

@Component({
  template: `
    <div etDateRangeInput>
      <input etDateRangeInputField side="start" />
      <input etDateRangeInputField side="start" />
    </div>
  `,
  imports: [DateRangeInputDirective, DateRangeInputFieldDirective],
})
class DuplicateDateRangeInputFieldTestHost {}

@Component({
  template: `
    <div etDateRangeInput>
      <input etDateRangeInputField side="start" />
      <input etDateRangeInputField side="end" />
    </div>
  `,
  imports: [DateRangeInputDirective, DateRangeInputFieldDirective],
})
class DateRangeInputFieldPairTestHost {}

describe('DateRangeInputDirective', () => {
  let driver: DatePickerDriver<DateRangeInputTestHost, DateRangeInputDirective>;

  beforeEach(() => {
    driver = mountDatePicker(DateRangeInputTestHost, DateRangeInputDirective);
  });

  afterEach(async () => {
    await driver.close();
  });

  it('commits a complete side while typing and leaves the typed text as it is until blur', () => {
    driver.field('.start').dispatchEvent(new FocusEvent('focus'));
    driver.type('7/8/2026', '.start');

    expect(driver.host.value()).toEqual({ start: '2026-07-08', end: null });
    expect(driver.field('.start').value).toBe('7/8/2026');

    driver.typeAndBlur('7/8/2026', '.start');

    expect(driver.field('.start').value).toBe('07/08/2026');
  });

  it('waits with a side whose day can still take a digit', () => {
    driver.host.displayFormat.set('yyyy-M-d');
    tick();

    driver.type('2026-7-1', '.start');

    expect(driver.host.value()).toEqual({ start: null, end: null });

    driver.type('2026-7-16', '.start');

    expect(driver.host.value()).toEqual({ start: '2026-07-16', end: null });
  });

  it('commits each side independently on blur', () => {
    driver.typeAndBlur('07/08/2026', '.start');

    expect(driver.host.value()).toEqual({ start: '2026-07-08', end: null });

    driver.typeAndBlur('07/23/2026', '.end');

    expect(driver.host.value()).toEqual({ start: '2026-07-08', end: '2026-07-23' });
    expect(driver.field('.start').value).toBe('07/08/2026');
    expect(driver.field('.end').value).toBe('07/23/2026');
    expect(driver.control.touched()).toBe(true);
  });

  it('raises a parse error for a two-digit year', () => {
    driver.typeAndBlur('2/1/26', '.start');

    expect(driver.host.value()).toEqual({ start: null, end: null });
    expect(driver.control.startParseError()).toBe(true);
  });

  it('tracks a per-side parse error without touching the other side', () => {
    driver.typeAndBlur('07/08/2026', '.start');
    driver.typeAndBlur('garbage', '.end');

    expect(driver.host.value()).toEqual({ start: '2026-07-08', end: null });
    expect(driver.control.startParseError()).toBe(false);
    expect(driver.control.endParseError()).toBe(true);
    expect(driver.control.parseError()).toBe(true);
    expect(driver.control.shouldDisplayError()).toBe(true);
    expect(driver.field('.end').value).toBe('garbage');
    expect(driver.control.hasValue()).toBe(true);
  });

  it('replaces the unparseable text of the side code writes, and keeps the other side', () => {
    driver.typeAndBlur('garbage', '.start');
    driver.typeAndBlur('nonsense', '.end');
    driver.host.value.set({ start: '2026-07-08', end: null });
    driver.fixture.detectChanges();

    expect(driver.field('.start').value).toBe('07/08/2026');
    expect(driver.control.startParseError()).toBe(false);
    expect(driver.field('.end').value).toBe('nonsense');
    expect(driver.control.endParseError()).toBe(true);
  });

  it('clears unparseable text when the control is reset to untouched', () => {
    driver.typeAndBlur('garbage', '.end');
    driver.control.touched.set(false);
    driver.fixture.detectChanges();

    expect(driver.field('.end').value).toBe('');
    expect(driver.control.parseError()).toBe(false);
  });

  it('clears a side on empty input', () => {
    driver.typeAndBlur('07/08/2026', '.start');
    driver.typeAndBlur('', '.start');

    expect(driver.host.value()).toEqual({ start: null, end: null });
    expect(driver.control.hasValue()).toBe(false);
  });

  it('commits and reformats on Enter', () => {
    driver.type('7/8/2026', '.start');
    driver.pressInField('Enter', '.start');

    expect(driver.host.value().start).toBe('2026-07-08');
    expect(driver.field('.start').value).toBe('07/08/2026');
  });

  it('displays a prefilled range in the display format', async () => {
    driver.host.value.set({ start: '2026-07-08', end: '2026-07-23' });
    tick();
    await driver.fixture.whenStable();

    expect(driver.field('.start').value).toBe('07/08/2026');
    expect(driver.field('.end').value).toBe('07/23/2026');
    expect(driver.control.calendarRange()).toEqual({ start: new Date(2026, 6, 8), end: new Date(2026, 6, 23) });
  });

  it('reflects focus of either field into the focused signal', () => {
    expect(driver.control.focused()).toBe(false);

    driver.field('.start').focus();
    driver.focusField('.start');

    expect(driver.control.focusedSide()).toBe('start');
    expect(driver.control.focused()).toBe(true);

    driver.blurField('.start');

    expect(driver.control.focused()).toBe(false);
  });

  it('keeps the picker open for a partial pick and closes it on a completed range', async () => {
    await driver.open();

    expect(driver.control.pickerOpen()).toBe(true);
    expect(driver.trigger().getAttribute('aria-expanded')).toBe('true');

    driver.clickInPane('.pick-start');
    await driver.settle();

    expect(driver.host.value()).toEqual({ start: '2026-07-08', end: null });
    expect(driver.control.pickerOpen()).toBe(true);

    driver.clickInPane('.pick-full');
    await driver.settle();

    expect(driver.host.value()).toEqual({ start: '2026-07-08', end: '2026-07-23' });
    expect(driver.control.pickerOpen()).toBe(false);
    expect(driver.field('.start').value).toBe('07/08/2026');
    expect(driver.field('.end').value).toBe('07/23/2026');
  });

  it('closes the picker on an outside pointerdown', async () => {
    await driver.open();

    driver.pointerDownOutside();
    await driver.settle();

    expect(driver.control.pickerOpen()).toBe(false);
  });

  it('opens the picker with Alt+ArrowDown from either field', async () => {
    driver.field('.end').focus();
    pressKey(driver.field('.end'), 'ArrowDown', { altKey: true });
    await driver.settle();

    expect(driver.control.pickerOpen()).toBe(true);
  });

  it('ignores the trigger while disabled', () => {
    driver.host.disabled.set(true);
    tick();

    expect(driver.trigger<HTMLButtonElement>().disabled).toBe(true);
    expect(driver.field('.start').disabled).toBe(true);

    driver.control.openPicker();
    tick();

    expect(driver.control.pickerOpen()).toBe(false);
  });

  describe('mixed (bulk edit)', () => {
    const rawRange = { start: '2026-03-01', end: '2026-03-10' };

    const enterMixed = () => {
      driver.host.value.set({ ...rawRange });
      driver.host.mixed.set(true);
      tick();
    };

    it('renders both fields empty with the mixed label as placeholder - one flag masks the whole range', () => {
      enterMixed();

      expect(driver.field('.start').value).toBe('');
      expect(driver.field('.end').value).toBe('');
      expect(driver.field('.start').getAttribute('placeholder')).toBe('Mixed');
      expect(driver.field('.end').getAttribute('placeholder')).toBe('Mixed');
      expect(driver.control.displayValue('start')).toBe('');
      expect(driver.control.displayValue('end')).toBe('');
      expect(driver.control.calendarRange()).toEqual({ start: null, end: null });
      expect(driver.control.hasValue()).toBe(true);
    });

    it('starts a fresh range on the first typed commit - the hidden other side does not leak', () => {
      enterMixed();
      driver.typeAndBlur('07/20/2026', '.end');

      expect(driver.host.mixed()).toBe(false);
      expect(driver.host.value()).toEqual({ start: null, end: '2026-07-20' });
    });

    it('keeps mixed and the raw range on a failed typed parse', () => {
      enterMixed();
      driver.typeAndBlur('not a date', '.start');

      expect(driver.host.mixed()).toBe(true);
      expect(driver.host.value()).toEqual(rawRange);
      expect(driver.control.startParseError()).toBe(true);
    });

    it('keeps mixed and the raw range on a blank blur commit', () => {
      enterMixed();
      driver.typeAndBlur('', '.start');

      expect(driver.host.mixed()).toBe(true);
      expect(driver.host.value()).toEqual(rawRange);
    });

    it('gives the calendar no selection while mixed; the first pick starts a fresh range and resolves', async () => {
      enterMixed();
      await driver.open();

      expect(driver.host.mixed()).toBe(true);
      expect(driver.control.calendarRange()).toEqual({ start: null, end: null });

      driver.clickInPane('.pick-start');

      expect(driver.host.mixed()).toBe(false);
      expect(driver.host.value()).toEqual({ start: '2026-07-08', end: null });
      expect(driver.control.pickerOpen()).toBe(true);
    });
  });

  describe('precision', () => {
    it('derives a month format and normalizes both typed ends to the 1st', () => {
      driver.host.precision.set('month');
      tick();

      expect(driver.control.effectiveDisplayFormat()).toBe('MM/yyyy');

      driver.typeAndBlur('07/2025', '.start');
      driver.typeAndBlur('03/2026', '.end');

      expect(driver.host.value()).toEqual({ start: '2025-07-01', end: '2026-03-01' });
      expect(driver.control.parseError()).toBe(false);
      expect(driver.field('.start').value).toBe('07/2025');
      expect(driver.field('.end').value).toBe('03/2026');
    });

    it('normalizes a picked month range', async () => {
      driver.host.precision.set('month');
      tick();

      await driver.open();
      driver.clickInPane('.pick-full');

      expect(driver.host.value()).toEqual({ start: '2026-07-01', end: '2026-07-01' });
    });

    it('refuses a full date once the format is month-only', () => {
      driver.host.precision.set('month');
      tick();

      driver.typeAndBlur('07/08/2026', '.start');

      expect(driver.host.value().start).toBeNull();
      expect(driver.control.startParseError()).toBe(true);
    });
  });
});

@Component({
  template: `
    <div etFormField>
      <et-label>Range</et-label>
      <div [formField]="rangeForm.range" valueFormat="yyyy-MM-dd" etDateRangeInput>
        <input class="start" etDateRangeInputField side="start" />
        <input class="end" etDateRangeInputField side="end" />
      </div>
    </div>
  `,
  imports: [FormField, FormFieldDirective, LabelDirective, DateRangeInputDirective, DateRangeInputFieldDirective],
})
class RangeSubfieldErrorTestHost {
  model = signal<{ range: DateRangeValue }>({ range: { start: null, end: null } });
  rangeForm = form(this.model, (schema) => {
    required(schema.range.start);
  });
}

describe('DateRangeInputDirective descendant (subfield) errors', () => {
  it('surfaces a `schema.start.required()` error in the form field error area, not just the range field itself', () => {
    TestBed.configureTestingModule({ imports: [RangeSubfieldErrorTestHost] });
    const fixture = TestBed.createComponent(RangeSubfieldErrorTestHost);
    fixture.detectChanges();

    const formField = fixture.debugElement.children[0]!.injector.get(FormFieldDirective);
    const rangeInput = fixture.debugElement.children[0]!.children[1]!.injector.get(DateRangeInputDirective);

    expect(rangeInput.errors()).toEqual([]);
    expect(formField.errors().length).toBeGreaterThan(0);
  });
});

describe('DateRangeInputDirective mixed state', () => {
  describeMixedStateContract(() => {
    const driver = mountDatePicker(DateRangeInputTestHost, DateRangeInputDirective);

    return {
      enterMixed: () => {
        driver.host.value.set({ start: '2026-03-01', end: '2026-03-10' });
        driver.host.mixed.set(true);
        tick();
      },
      rawValue: () => ({ start: '2026-03-01', end: '2026-03-10' }),
      value: () => driver.host.value(),
      mixed: () => driver.host.mixed(),
      hostElement: () => driver.element(),
      writeValueExternally: () => {
        driver.host.value.set({ start: '2026-01-01', end: '2026-01-05' });
        tick();
      },
      externallyWrittenValue: () => ({ start: '2026-01-01', end: '2026-01-05' }),
      resolveMixedFromConsumer: () => {
        driver.host.mixed.set(false);
        tick();
      },
      mixedLabel: () => 'Mixed',
      mixedDisplayText: () => driver.field('.start').placeholder,
      commit: () => driver.typeAndBlur('07/20/2026', '.start'),
      committedValue: () => ({ start: '2026-07-20', end: null }),
      assertMasked: () => {
        expect(driver.control.calendarRange()).toEqual({ start: null, end: null });
        expect(driver.field('.start').value).toBe('');
        expect(driver.field('.end').value).toBe('');
        expect(driver.field('.start').getAttribute('placeholder')).toBe('Mixed');
        expect(driver.field('.end').getAttribute('placeholder')).toBe('Mixed');
      },
      clear: () => {
        driver.control.clearRange();
        tick();
      },
      emptyValue: () => ({ start: null, end: null }),
    };
  });
});

@Component({
  template: `
    <div
      #rangeInput="etDateRangeInput"
      [(value)]="value"
      [mask]="mask()"
      [displayFormat]="displayFormat()"
      valueFormat="yyyy-MM-dd"
      etDateRangeInput
    >
      <input
        [etInputMask]="rangeInput.maskPattern()"
        class="start"
        etDateRangeInputField
        maskValueMode="masked"
        placeholderChar="_"
        side="start"
      />
      <input
        [etInputMask]="rangeInput.maskPattern()"
        class="end"
        etDateRangeInputField
        maskValueMode="masked"
        placeholderChar="_"
        side="end"
      />
    </div>
  `,
  imports: [DateRangeInputDirective, DateRangeInputFieldDirective, InputMaskDirective],
})
class MaskedDateRangeInputTestHost {
  value = signal<DateRangeValue>({ start: null, end: null });
  mask = signal(true);
  displayFormat = signal('dd.MM.yyyy');
}

describe('DateRangeInputDirective with the opt-in typing mask', () => {
  let fixture: ComponentFixture<MaskedDateRangeInputTestHost>;
  let host: MaskedDateRangeInputTestHost;
  let rangeInput: DateRangeInputDirective;
  let startField: HTMLInputElement;
  let endField: HTMLInputElement;

  const focus = async (field: HTMLInputElement) => {
    field.focus();
    field.dispatchEvent(new FocusEvent('focus'));
    await fixture.whenStable();
    expect(document.activeElement).toBe(field);
  };

  const blur = async (field: HTMLInputElement) => {
    field.blur();
    field.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
  };

  const type = async (field: HTMLInputElement, text: string) => {
    typeMasked(field, text);
    await fixture.whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [MaskedDateRangeInputTestHost] });
    fixture = TestBed.createComponent(MaskedDateRangeInputTestHost);
    host = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    rangeInput = fixture.debugElement.children[0]!.injector.get(DateRangeInputDirective);
    startField = fixture.nativeElement.querySelector('.start');
    endField = fixture.nativeElement.querySelector('.end');
  });

  it('derives the pattern from the display format and refuses non-fixed-width formats', () => {
    silenceExpectedConsole('warn');

    expect(rangeInput.maskPattern()).toBe('00.00.0000');

    host.displayFormat.set('P');
    fixture.detectChanges();
    expect(rangeInput.maskPattern()).toBeNull();

    host.mask.set(false);
    host.displayFormat.set('dd.MM.yyyy');
    fixture.detectChanges();
    expect(rangeInput.maskPattern()).toBeNull();
  });

  it('shapes typing per side with guide placeholders and commits on blur', async () => {
    await focus(startField);

    expect(startField.value).toBe('__.__.____');
    expect(endField.value).toBe('');

    await type(startField, '0807');

    expect(startField.value).toBe('08.07.____');
    expect(rangeInput.inputText('start')).toBe('08.07.');
    expect(rangeInput.hasValue()).toBe(true);

    await type(startField, '2026');
    await blur(startField);

    expect(host.value()).toEqual({ start: '2026-07-08', end: null });
    expect(startField.value).toBe('08.07.2026');

    await focus(endField);
    await type(endField, '23072026');
    await blur(endField);

    expect(host.value()).toEqual({ start: '2026-07-08', end: '2026-07-23' });
    expect(endField.value).toBe('23.07.2026');
  });

  it('commits the shaped text without guide placeholders - a partial entry is a parse error on its side only', async () => {
    await focus(endField);
    await type(endField, '2307');
    await blur(endField);

    expect(host.value()).toEqual({ start: null, end: null });
    expect(rangeInput.endParseError()).toBe(true);
    expect(rangeInput.startParseError()).toBe(false);
    expect(rangeInput.inputText('end')).toBe('23.07.');
    expect(endField.value).toBe('23.07.');
  });

  it('shows the guide only on the focused side and removes it again on blur', async () => {
    await focus(startField);

    expect(startField.value).toBe('__.__.____');
    expect(endField.value).toBe('');

    await blur(startField);

    expect(host.value()).toEqual({ start: null, end: null });
    expect(startField.value).toBe('');
  });

  it('keeps half-typed masked text when the form writes an equal range, and drops it for another date', async () => {
    host.value.set({ start: '2026-07-08', end: '2026-07-23' });
    await fixture.whenStable();
    await focus(endField);
    endField.value = '';
    endField.setSelectionRange(0, 0);
    endField.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
    await fixture.whenStable();
    await type(endField, '250');

    expect(endField.value).toBe('25.0_.____');

    host.value.set({ start: '2026-07-08', end: '2026-07-23' });
    await fixture.whenStable();

    expect(endField.value).toBe('25.0_.____');

    host.value.set({ start: '2026-07-08', end: '2026-07-30' });
    await fixture.whenStable();

    expect(endField.value).toBe('30.07.2026');
  });

  it('keeps a committed range visible when masked and clears a side via delete-all + blur', async () => {
    host.value.set({ start: '2026-07-08', end: '2026-07-23' });
    await fixture.whenStable();

    expect(startField.value).toBe('08.07.2026');
    expect(endField.value).toBe('23.07.2026');

    await focus(startField);

    expect(startField.value).toBe('08.07.2026');

    startField.value = '';
    startField.setSelectionRange(0, 0);
    startField.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
    await fixture.whenStable();

    expect(startField.value).toBe('__.__.____');

    await blur(startField);

    expect(host.value()).toEqual({ start: null, end: '2026-07-23' });
    expect(startField.value).toBe('');
    expect(endField.value).toBe('23.07.2026');
  });

  it('commits on Enter and keeps the reformatted text in place', async () => {
    await focus(startField);
    await type(startField, '08072026');
    startField.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();

    expect(host.value().start).toBe('2026-07-08');
    expect(startField.value).toBe('08.07.2026');
  });

  it('does not commit the Enter that ends an IME composition', async () => {
    await focus(startField);
    await type(startField, '0807');
    startField.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    await fixture.whenStable();

    expect(rangeInput.startParseError()).toBe(false);
  });

  it('falls back to native, unmasked typing while the pattern is refused', async () => {
    silenceExpectedConsole('warn');

    host.displayFormat.set('P');
    await fixture.whenStable();

    await focus(startField);
    startField.value = '07/16/2026';
    startField.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    await fixture.whenStable();

    expect(startField.value).toBe('07/16/2026');
    expect(rangeInput.inputText('start')).toBe('07/16/2026');

    await blur(startField);

    expect(host.value().start).toBe('2026-07-16');
  });
});

describe('DateRangeInputDirective commit contract', () => {
  describePickerCommitContract(() => {
    const driver = mountDatePicker(DateRangeInputTestHost, DateRangeInputDirective);

    driver.host.valueFormat.set('yyyy-MM-dd HH:mm');
    driver.host.value.set({ start: '2026-07-20 14:30', end: null });
    tick();
    return {
      commitValue: () => tick(),
      committedValue: () => ({ start: '2026-07-20 14:30', end: null }),
      emptyValue: () => ({ start: null, end: null }),
      value: () => driver.host.value(),
      parseError: () => driver.control.sideParseError('start'),
      focus: () => driver.focusField('.start'),
      blur: () => driver.blurField('.start'),
      typeAndBlur: (text: string) => driver.typeAndBlur(text, '.start'),
      makeReadonly: () => {
        driver.host.readonly.set(true);
        tick();
      },
    };
  });
});

describe('DateRangeInputDirective errors', () => {
  it('rejects a second field for the same side', () => {
    TestBed.configureTestingModule({ imports: [DuplicateDateRangeInputFieldTestHost] });

    expect(() => {
      const fixture = TestBed.createComponent(DuplicateDateRangeInputFieldTestHost);
      fixture.detectChanges();
    }).toThrow(`ET${DATE_RANGE_INPUT_ERROR_CODES.DUPLICATE_FIELD}`);
  });

  it('builds the duplicate-field message only for a registration that throws', () => {
    const buildDuplicateFieldError = vi.spyOn(DateRangeInputFieldDirective.prototype, 'duplicateFieldError');

    TestBed.configureTestingModule({ imports: [DateRangeInputFieldPairTestHost] });

    const fixture = TestBed.createComponent(DateRangeInputFieldPairTestHost);
    fixture.detectChanges();

    expect(buildDuplicateFieldError).not.toHaveBeenCalled();
  });
});

@Component({
  template: `<input side="start" etDateRangeInputField />`,
  imports: [DateRangeInputFieldDirective],
})
class OrphanDateRangeInputFieldTestHost {}

describe('DateRangeInputFieldDirective errors', () => {
  it('rejects a field outside its host while the directive is constructed', () => {
    TestBed.configureTestingModule({ imports: [OrphanDateRangeInputFieldTestHost] });

    expect(() => TestBed.createComponent(OrphanDateRangeInputFieldTestHost)).toThrow(
      `ET${DATE_RANGE_INPUT_ERROR_CODES.FIELD_OUTSIDE_DATE_RANGE_INPUT}`,
    );
  });
});

@Component({
  template: `
    <et-form-field>
      <et-label>Range</et-label>
      <et-date-range-input />
    </et-form-field>
  `,
  imports: [DATE_RANGE_INPUT_IMPORTS, FORM_FIELD_IMPORTS],
})
class DateRangeInputInFormFieldTestHost {}

describe('DateRangeInputDirective in a form field', () => {
  describeExpandedStateContract(() => {
    const driver = mountDatePicker(DateRangeInputInFormFieldTestHost, DateRangeInputDirective, [], {
      directiveSelector: 'et-date-range-input',
    });

    return {
      open: () => driver.open(),
      close: () => driver.close(),
      trigger: () => driver.trigger(),
      field: () => driver.query('et-form-field')!,
    };
  });
});
