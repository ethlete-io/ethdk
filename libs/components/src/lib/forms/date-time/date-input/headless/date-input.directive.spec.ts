import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import '../../../../../test-helpers';
import { pressKey, tick } from '../../../../testing/driver-core';
import { InputMaskDirective } from '../../../masked-input/headless';
import { silenceExpectedConsole } from '../../../../testing/expected-console';
import { DatePickerDriver, mountDatePicker, typeMasked } from '../../../testing/date-picker-driver';
import { FORM_FIELD_IMPORTS } from '../../../form-field/form-field.imports';
import { DATE_INPUT_IMPORTS } from '../date-input.imports';
import { describeExpandedStateContract } from '../../../testing/expanded-contract';
import { describeMixedStateContract } from '../../../testing/mixed-state-contract';
import { describePickerCommitContract } from '../../../testing/picker-commit-contract';
import { DatePickerSurfaceDirective } from '../../picker/date-picker-surface.directive';
import { DatePickerTriggerDirective } from '../../picker/date-picker-trigger.directive';
import { DateInputFieldDirective } from './date-input-field.directive';
import { DATE_INPUT_ERROR_CODES } from '../date-input-errors';
import { DateInputDirective } from './date-input.directive';
import { CalendarPrecision } from '../../../../calendar/headless';

@Component({
  template: `
    <div
      #dateInput="etDateInput"
      [(value)]="value"
      [(mixed)]="mixed"
      [disabled]="disabled()"
      [precision]="precision()"
      [displayFormat]="displayFormat()"
      [valueFormat]="valueFormat()"
      [readonly]="readonly()"
      etDateInput
    >
      <input etDateInputField />
      <button class="open-picker" etDatePickerTrigger>open</button>

      <ng-template etDatePickerSurface>
        <button (click)="dateInput.selectDate(pickDate)" class="pick-date" type="button">pick</button>
      </ng-template>
    </div>
  `,
  imports: [DateInputDirective, DateInputFieldDirective, DatePickerTriggerDirective, DatePickerSurfaceDirective],
})
class DateInputTestHost {
  value = signal<string | null>(null);
  mixed = signal(false);
  disabled = signal(false);
  readonly = signal(false);
  valueFormat = signal('yyyy-MM-dd');
  precision = signal<CalendarPrecision>('day');
  displayFormat = signal<string | null>(null);
  pickDate = new Date(2026, 6, 16);
}

describe('DateInputDirective', () => {
  let driver: DatePickerDriver<DateInputTestHost, DateInputDirective>;

  const pickButton = () => driver.paneEl<HTMLButtonElement>('.pick-date');

  beforeEach(() => {
    driver = mountDatePicker(DateInputTestHost, DateInputDirective);
  });

  afterEach(async () => {
    await driver.close();
  });

  it('commits complete text while typing, without an error for half-typed text', () => {
    driver.type('07/16/202');

    expect(driver.host.value()).toBeNull();
    expect(driver.control.parseError()).toBe(false);

    driver.type('07/16/2026');

    expect(driver.host.value()).toBe('2026-07-16');
    expect(driver.field().value).toBe('07/16/2026');
    expect(driver.control.touched()).toBe(false);

    driver.type('07/16/20');

    expect(driver.field().value).toBe('07/16/20');
    expect(driver.control.parseError()).toBe(false);
  });

  it('waits with a day that can still take a digit', () => {
    driver.host.displayFormat.set('yyyy-M-d');
    tick();

    driver.type('2026-7-1');

    expect(driver.host.value()).toBeNull();

    driver.type('2026-7-16');

    expect(driver.host.value()).toBe('2026-07-16');

    driver.typeAndBlur('2026-7-1');

    expect(driver.host.value()).toBe('2026-07-01');
  });

  it('commits a strict displayFormat parse on blur', () => {
    driver.typeAndBlur('07/16/2026');

    expect(driver.host.value()).toBe('2026-07-16');
    expect(driver.control.parseError()).toBe(false);
    expect(driver.field().value).toBe('07/16/2026');
    expect(driver.control.touched()).toBe(true);
  });

  it('commits and reformats on Enter without losing focus', () => {
    driver.type('7/16/2026');
    driver.pressInField('Enter');

    expect(driver.host.value()).toBe('2026-07-16');
    expect(driver.field().value).toBe('07/16/2026');
  });

  it('keeps unparseable text visible and raises parseError with a null value', () => {
    driver.typeAndBlur('07/16/2026');
    driver.typeAndBlur('not a date');

    expect(driver.host.value()).toBeNull();
    expect(driver.control.parseError()).toBe(true);
    expect(driver.control.shouldDisplayError()).toBe(true);
    expect(driver.field().value).toBe('not a date');
    expect(driver.control.hasValue()).toBe(true);
  });

  it('replaces unparseable text when code writes a value', () => {
    driver.typeAndBlur('not a date');
    driver.host.value.set('2026-07-16');
    driver.fixture.detectChanges();

    expect(driver.field().value).toBe('07/16/2026');
    expect(driver.control.parseError()).toBe(false);
    expect(driver.host.value()).toBe('2026-07-16');
  });

  it('clears unparseable text when the control is reset to untouched', () => {
    driver.typeAndBlur('not a date');
    driver.control.touched.set(false);
    driver.fixture.detectChanges();

    expect(driver.field().value).toBe('');
    expect(driver.control.parseError()).toBe(false);
    expect(driver.control.hasValue()).toBe(false);
  });

  it('raises parseError for a two-digit year instead of committing year 0026', () => {
    driver.typeAndBlur('2/1/26');

    expect(driver.host.value()).toBeNull();
    expect(driver.control.parseError()).toBe(true);
  });

  it('clears the value on empty input', () => {
    driver.typeAndBlur('07/16/2026');
    driver.typeAndBlur('');

    expect(driver.host.value()).toBeNull();
    expect(driver.control.parseError()).toBe(false);
    expect(driver.control.hasValue()).toBe(false);
  });

  it('clearValue() resets value, pending text and the field element while focused', () => {
    driver.typeAndBlur('07/16/2026');
    driver.type('not a date');

    driver.control.clearValue();
    tick();

    expect(driver.host.value()).toBeNull();
    expect(driver.control.inputText()).toBe('');
    expect(driver.control.parseError()).toBe(false);
    expect(driver.control.hasValue()).toBe(false);
    expect(driver.field().value).toBe('');
  });

  it('clearValue() is a no-op while readonly or disabled', () => {
    driver.typeAndBlur('07/16/2026');
    driver.host.disabled.set(true);
    driver.detectChanges();

    driver.control.clearValue();
    tick();

    expect(driver.host.value()).toBe('2026-07-16');
  });

  it('displays a prefilled value in the display format', async () => {
    driver.host.value.set('2026-12-24');
    tick();
    await driver.fixture.whenStable();

    expect(driver.field().value).toBe('12/24/2026');
    expect(driver.control.date()).toEqual(new Date(2026, 11, 24));
  });

  it('opens the picker from the trigger and commits a picked date', async () => {
    expect(driver.trigger().getAttribute('aria-haspopup')).toBe('dialog');
    expect(driver.trigger().getAttribute('aria-expanded')).toBe('false');

    await driver.open();

    expect(driver.control.pickerOpen()).toBe(true);
    expect(driver.trigger().getAttribute('aria-expanded')).toBe('true');
    expect(pickButton()).not.toBeNull();

    driver.clickInPane('.pick-date');
    await driver.settle();

    expect(driver.host.value()).toBe('2026-07-16');
    expect(driver.control.pickerOpen()).toBe(false);
    expect(driver.field().value).toBe('07/16/2026');
  });

  it('closes the picker on an outside pointerdown', async () => {
    await driver.open();

    driver.pointerDownOutside();
    await driver.settle();

    expect(driver.control.pickerOpen()).toBe(false);
  });

  it('opens the picker with Alt+ArrowDown from the field', async () => {
    driver.focusField();
    pressKey(driver.field(), 'ArrowDown', { altKey: true });
    await driver.settle();

    expect(driver.control.pickerOpen()).toBe(true);
  });

  it('ignores the trigger while disabled', async () => {
    driver.host.disabled.set(true);
    tick();

    expect(driver.trigger<HTMLButtonElement>().disabled).toBe(true);

    driver.control.openPicker();
    tick();

    expect(driver.control.pickerOpen()).toBe(false);
  });

  describe('mixed (bulk edit)', () => {
    const enterMixed = () => {
      driver.host.value.set('2026-03-05');
      driver.host.mixed.set(true);
      tick();
    };

    it('renders the field empty with the mixed label as placeholder', () => {
      enterMixed();

      expect(driver.field().value).toBe('');
      expect(driver.field().getAttribute('placeholder')).toBe('Mixed');
      expect(driver.control.displayValue()).toBe('');
      expect(driver.control.hasValue()).toBe(true);
    });

    it('keeps mixed and the raw value on a failed typed parse', () => {
      enterMixed();
      driver.typeAndBlur('not a date');

      expect(driver.host.mixed()).toBe(true);
      expect(driver.host.value()).toBe('2026-03-05');
      expect(driver.control.parseError()).toBe(true);
      expect(driver.field().value).toBe('not a date');
    });

    it('keeps mixed and the raw value on a blank blur commit', () => {
      enterMixed();
      driver.typeAndBlur('');

      expect(driver.host.mixed()).toBe(true);
      expect(driver.host.value()).toBe('2026-03-05');
    });

    it('gives the picker no selected date and leaves mixed set on open; a pick replaces and resolves', async () => {
      enterMixed();

      expect(driver.control.date()).toBeNull();

      await driver.open();

      expect(driver.host.mixed()).toBe(true);
      expect(driver.control.pickerOpen()).toBe(true);

      driver.clickInPane('.pick-date');
      await driver.settle();

      expect(driver.host.mixed()).toBe(false);
      expect(driver.host.value()).toBe('2026-07-16');
      expect(driver.field().value).toBe('07/16/2026');
    });
  });
  describe('precision', () => {
    it('derives a month format and normalizes typed months to the 1st', () => {
      driver.host.precision.set('month');
      tick();

      expect(driver.control.effectiveDisplayFormat()).toBe('MM/yyyy');

      driver.typeAndBlur('07/2026');

      expect(driver.host.value()).toBe('2026-07-01');
      expect(driver.control.parseError()).toBe(false);
      expect(driver.field().value).toBe('07/2026');
    });

    it('normalizes a picked date to the month at month precision', async () => {
      driver.host.precision.set('month');
      tick();

      await driver.open();
      driver.clickInPane('.pick-date');

      expect(driver.host.value()).toBe('2026-07-01');
    });

    it('takes a bare year at year precision', () => {
      driver.host.precision.set('year');
      tick();

      expect(driver.control.effectiveDisplayFormat()).toBe('yyyy');

      driver.typeAndBlur('2031');

      expect(driver.host.value()).toBe('2031-01-01');
      expect(driver.field().value).toBe('2031');
    });

    it('refuses text the derived format cannot parse', () => {
      driver.host.precision.set('month');
      tick();

      driver.typeAndBlur('07/16/2026');

      expect(driver.host.value()).toBeNull();
      expect(driver.control.parseError()).toBe(true);
    });

    it('lets an explicit displayFormat win over the precision', () => {
      driver.host.precision.set('month');
      driver.host.displayFormat.set('MMMM yyyy');
      tick();

      expect(driver.control.effectiveDisplayFormat()).toBe('MMMM yyyy');

      driver.typeAndBlur('July 2026');

      expect(driver.host.value()).toBe('2026-07-01');
      expect(driver.field().value).toBe('July 2026');
    });
  });
});

describe('DateInputDirective mixed state', () => {
  describeMixedStateContract(() => {
    const driver = mountDatePicker(DateInputTestHost, DateInputDirective);

    return {
      enterMixed: () => {
        driver.host.value.set('2026-03-05');
        driver.host.mixed.set(true);
        tick();
      },
      rawValue: () => '2026-03-05',
      value: () => driver.host.value(),
      mixed: () => driver.host.mixed(),
      hostElement: () => driver.element(),
      writeValueExternally: () => {
        driver.host.value.set('2026-01-01');
        tick();
      },
      externallyWrittenValue: () => '2026-01-01',
      resolveMixedFromConsumer: () => {
        driver.host.mixed.set(false);
        tick();
      },
      mixedLabel: () => 'Mixed',
      mixedDisplayText: () => driver.field().placeholder,
      commit: () => driver.typeAndBlur('07/20/2026'),
      committedValue: () => '2026-07-20',
      assertMasked: () => {
        expect(driver.control.date()).toBeNull();
        expect(driver.control.displayValue()).toBe('');
        expect(driver.field().value).toBe('');
        expect(driver.field().getAttribute('placeholder')).toBe('Mixed');
      },
      clear: () => {
        driver.control.clearValue();
        tick();
      },
      emptyValue: () => null,
    };
  });
});

@Component({
  template: `
    <div
      #dateInput="etDateInput"
      [(value)]="value"
      [mask]="mask()"
      [displayFormat]="displayFormat()"
      valueFormat="yyyy-MM-dd"
      etDateInput
    >
      <input [etInputMask]="dateInput.maskPattern()" etDateInputField maskValueMode="masked" placeholderChar="_" />
    </div>
  `,
  imports: [DateInputDirective, DateInputFieldDirective, InputMaskDirective],
})
class MaskedDateInputTestHost {
  value = signal<string | null>(null);
  mask = signal(true);
  displayFormat = signal('dd.MM.yyyy');
}

describe('DateInputDirective with the opt-in typing mask', () => {
  let fixture: ComponentFixture<MaskedDateInputTestHost>;
  let host: MaskedDateInputTestHost;
  let dateInput: DateInputDirective;
  let field: HTMLInputElement;

  const focus = async () => {
    field.focus();
    field.dispatchEvent(new FocusEvent('focus'));
    await fixture.whenStable();
    expect(document.activeElement).toBe(field);
  };

  const blur = async () => {
    field.blur();
    field.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
  };

  const edit = async (mutate: (el: HTMLInputElement) => void, inputType: string) => {
    mutate(field);
    field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
    await fixture.whenStable();
  };

  const type = async (text: string) => {
    typeMasked(field, text);
    await fixture.whenStable();
  };

  const paste = (text: string) =>
    edit((el) => {
      el.value = text;
      el.setSelectionRange(text.length, text.length);
    }, 'insertFromPaste');

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [MaskedDateInputTestHost] });
    fixture = TestBed.createComponent(MaskedDateInputTestHost);
    host = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    dateInput = fixture.debugElement.children[0]!.injector.get(DateInputDirective);
    field = fixture.nativeElement.querySelector('input');
  });

  it('derives the pattern from the display format and refuses non-fixed-width formats', () => {
    silenceExpectedConsole('warn');

    expect(dateInput.maskPattern()).toBe('00.00.0000');

    host.displayFormat.set('P');
    fixture.detectChanges();
    expect(dateInput.maskPattern()).toBeNull();

    host.mask.set(false);
    host.displayFormat.set('dd.MM.yyyy');
    fixture.detectChanges();
    expect(dateInput.maskPattern()).toBeNull();
  });

  it('shapes typing with guide placeholders and auto-inserted separators, then commits on blur', async () => {
    await focus();
    await type('1807');

    expect(field.value).toBe('18.07.____');
    expect(dateInput.inputText()).toBe('18.07.');
    expect(dateInput.hasValue()).toBe(true);

    await type('2026');

    expect(field.value).toBe('18.07.2026');

    await blur();

    expect(host.value()).toBe('2026-07-18');
    expect(dateInput.parseError()).toBe(false);
    expect(field.value).toBe('18.07.2026');
  });

  it('commits the shaped text without guide placeholders - a partial entry is a parse error, not guide noise', async () => {
    await focus();
    await type('1807');
    await blur();

    expect(host.value()).toBeNull();
    expect(dateInput.parseError()).toBe(true);
    expect(dateInput.inputText()).toBe('18.07.');
    expect(field.value).toBe('18.07.');
  });

  it('shows the full guide on focusing an empty field and removes it again on blur', async () => {
    await focus();

    expect(field.value).toBe('__.__.____');

    await blur();

    expect(host.value()).toBeNull();
    expect(dateInput.parseError()).toBe(false);
    expect(field.value).toBe('');
  });

  it('keeps a committed value visible when focused and clears it via delete-all + blur', async () => {
    host.value.set('2026-07-18');
    await fixture.whenStable();

    expect(field.value).toBe('18.07.2026');

    await focus();

    expect(field.value).toBe('18.07.2026');

    await edit((el) => {
      el.value = '';
      el.setSelectionRange(0, 0);
    }, 'deleteContentBackward');

    expect(field.value).toBe('__.__.____');

    await blur();

    expect(host.value()).toBeNull();
    expect(field.value).toBe('');
  });

  it('does not bring cleared text back on the next blur', async () => {
    await focus();
    await type('1807');

    expect(field.value).toBe('18.07.____');

    dateInput.clearValue();
    await fixture.whenStable();

    expect(field.value).toBe('__.__.____');
    expect(dateInput.hasValue()).toBe(false);

    await blur();

    expect(host.value()).toBeNull();
    expect(dateInput.parseError()).toBe(false);
    expect(field.value).toBe('');
  });

  it('filters pasted text down to the mask shape', async () => {
    await focus();
    await paste('18/07/2026');

    expect(field.value).toBe('18.07.2026');

    await blur();

    expect(host.value()).toBe('2026-07-18');
  });

  it('drops a paste with no maskable content entirely', async () => {
    await focus();
    await paste('not a date');

    expect(field.value).toBe('__.__.____');

    await blur();

    expect(host.value()).toBeNull();
    expect(dateInput.parseError()).toBe(false);
  });

  it('commits on Enter and keeps the reformatted text in place', async () => {
    await focus();
    await type('18072026');
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();

    expect(host.value()).toBe('2026-07-18');
    expect(field.value).toBe('18.07.2026');
  });

  it('does not commit the Enter that ends an IME composition', async () => {
    await focus();
    await type('1807');
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    await fixture.whenStable();

    expect(dateInput.parseError()).toBe(false);
  });

  it('falls back to native, unmasked typing while the pattern is refused', async () => {
    silenceExpectedConsole('warn');

    host.displayFormat.set('P');
    await fixture.whenStable();

    await focus();
    await edit((el) => {
      el.value = '07/16/2026';
    }, 'insertText');

    expect(field.value).toBe('07/16/2026');
    expect(dateInput.inputText()).toBe('07/16/2026');

    await blur();

    expect(host.value()).toBe('2026-07-16');
  });
});

describe('DateInputDirective commit contract', () => {
  describePickerCommitContract(() => {
    const driver = mountDatePicker(DateInputTestHost, DateInputDirective);

    driver.host.valueFormat.set('yyyy-MM-dd HH:mm');
    driver.host.value.set('2026-07-20 14:30');
    tick();

    return {
      commitValue: () => tick(),
      committedValue: () => '2026-07-20 14:30',
      emptyValue: () => null,
      value: () => driver.host.value(),
      parseError: () => driver.control.parseError(),
      focus: () => driver.focusField(),
      blur: () => driver.blurField(),
      typeAndBlur: (text: string) => driver.typeAndBlur(text),
      makeReadonly: () => {
        driver.host.readonly.set(true);
        tick();
      },
    };
  });
});

describe('DateInputDirective (tabbing out of the picker)', () => {
  let driver: DatePickerDriver<DateInputTestHost, DateInputDirective>;

  const pickButton = () => driver.paneEl<HTMLButtonElement>('.pick-date')!;

  beforeEach(() => {
    // jsdom lays nothing out, and `getFocusableElements` reads a client rect to tell a rendered
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    driver = mountDatePicker(DateInputTestHost, DateInputDirective);
  });

  afterEach(async () => {
    await driver.close();
    vi.restoreAllMocks();
  });

  it('closes the picker on a Tab past the last control', async () => {
    await driver.open();
    pickButton().focus();
    pressKey(pickButton(), 'Tab');

    await driver.settle();

    expect(driver.control.pickerOpen()).toBe(false);
  });

  it('closes the picker on a Shift+Tab off the first control', async () => {
    await driver.open();
    pickButton().focus();
    pressKey(pickButton(), 'Tab', { shiftKey: true });

    await driver.settle();

    expect(driver.control.pickerOpen()).toBe(false);
  });

  it('does not hand focus back to the field on a tab out', async () => {
    await driver.open();
    pickButton().focus();
    pressKey(pickButton(), 'Tab');

    await driver.settle();
    await driver.settle();

    expect(document.activeElement).not.toBe(driver.field());
  });
});

@Component({
  template: `<input etDateInputField />`,
  imports: [DateInputFieldDirective],
})
class OrphanDateInputFieldTestHost {}

@Component({
  template: `<button etDatePickerTrigger>open</button>`,
  imports: [DatePickerTriggerDirective],
})
class OrphanDatePickerTriggerTestHost {}

@Component({
  template: `<ng-template etDatePickerSurface />`,
  imports: [DatePickerSurfaceDirective],
})
class OrphanDatePickerSurfaceTestHost {}

const EVERY_PICKER_HOST =
  '[etDateInput], [etDateRangeInput], [etTimeInput], [etDateTimeInput], [etTimeRangeInput] or [etDateTimeRangeInput]';

describe('DateInputFieldDirective errors', () => {
  it('rejects a field outside a date input while the directive is constructed', () => {
    TestBed.configureTestingModule({ imports: [OrphanDateInputFieldTestHost] });

    expect(() => TestBed.createComponent(OrphanDateInputFieldTestHost)).toThrow(
      `ET${DATE_INPUT_ERROR_CODES.FIELD_OUTSIDE_DATE_INPUT}`,
    );
  });
});

describe('DatePickerTriggerDirective errors', () => {
  it('rejects a trigger outside a picker host while the directive is constructed', () => {
    TestBed.configureTestingModule({ imports: [OrphanDatePickerTriggerTestHost] });

    expect(() => TestBed.createComponent(OrphanDatePickerTriggerTestHost)).toThrow(
      `ET${DATE_INPUT_ERROR_CODES.TRIGGER_OUTSIDE_DATE_INPUT}`,
    );
  });

  it('names every picker host in the message', () => {
    TestBed.configureTestingModule({ imports: [OrphanDatePickerTriggerTestHost] });

    expect(() => TestBed.createComponent(OrphanDatePickerTriggerTestHost)).toThrow(EVERY_PICKER_HOST);
  });
});

describe('DatePickerSurfaceDirective errors', () => {
  it('rejects a surface outside a picker host while the directive is constructed', () => {
    TestBed.configureTestingModule({ imports: [OrphanDatePickerSurfaceTestHost] });

    expect(() => TestBed.createComponent(OrphanDatePickerSurfaceTestHost)).toThrow(
      `ET${DATE_INPUT_ERROR_CODES.SURFACE_OUTSIDE_DATE_INPUT}`,
    );
  });

  it('names every picker host in the message', () => {
    TestBed.configureTestingModule({ imports: [OrphanDatePickerSurfaceTestHost] });

    expect(() => TestBed.createComponent(OrphanDatePickerSurfaceTestHost)).toThrow(EVERY_PICKER_HOST);
  });
});

@Component({
  template: `
    <et-form-field>
      <et-label>Label</et-label>
      <et-date-input />
    </et-form-field>
  `,
  imports: [DATE_INPUT_IMPORTS, FORM_FIELD_IMPORTS],
})
class DateInputInFormFieldTestHost {}

describe('DateInputDirective in a form field', () => {
  describeExpandedStateContract(() => {
    const driver = mountDatePicker(DateInputInFormFieldTestHost, DateInputDirective, [], {
      directiveSelector: 'et-date-input',
    });

    return {
      open: () => driver.open(),
      close: () => driver.close(),
      trigger: () => driver.trigger(),
      field: () => driver.query('et-form-field')!,
    };
  });
});
