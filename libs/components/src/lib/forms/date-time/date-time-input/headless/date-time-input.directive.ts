import { booleanAttribute, computed, input, signal, Directive } from '@angular/core';
import { FormValueControl } from '@angular/forms/signals';
import { FORM_FIELD_CONTROL_TYPES } from '../../../form-field/headless';
import { injectDateTimeFormat } from '../../date-time-formats';
import { DatePickerInputDirective } from '../../internals/date-picker-input.directive';
import { parseDateValue } from '../../internals/date-value';
import {
  combineInZone,
  toZoneCalendar,
  formatInZone,
  localReading,
  withZonedDay,
  withZonedTimeOfDay,
  zonedProxy,
  zonedWallClock,
} from '../../internals/time-zone';
import { DATE_PICKER_HOST } from '../../picker/date-picker-host';
import { withTimeOfDay } from '../../internals/date-time-merge';
import { parseDateTimeText } from '../../internals/date-time-parse';
import { createPendingDateTime, renderPartialDateTime } from '../../internals/pending-date-time';
import { injectDateTimeLabels } from '../../../../forms/date-time/date-time-labels';
import { CalendarDateClassFn, CalendarView, CalendarWeekStartsOn } from '../../../../calendar/headless';
import { effectiveTimeZoneOf, nextLocalReadingElementId, timeZoneLabelOf } from '../../internals/time-zone-state';
import { warnOnUnparsedValue } from '../../internals/unparsed-value-warning';

/**
 * A combined date & time form control with a `string | null` value (a date-fns
 * `valueFormat` wire string, ISO by default). Typed entry parses strictly
 * against the combined `displayFormat` on blur/Enter, then leniently (date and
 * time split at any separator, bare dates commit at midnight); the anchored
 * picker overlay hosts a calendar and a time picker side by side and stays open
 * across picks.
 *
 * Picking is two half-picks: whichever half lands first is held and the value stays `null` until
 * the second one arrives.
 */
@Directive({
  selector: '[etDateTimeInput]',
  exportAs: 'etDateTimeInput',
  providers: [{ provide: DATE_PICKER_HOST, useExisting: DateTimeInputDirective }],
})
export class DateTimeInputDirective extends DatePickerInputDirective implements FormValueControl<string | null> {
  private dateTimeLabels = injectDateTimeLabels();

  public defaultValueFormat = injectDateTimeFormat();

  /** Message the form field shows when typed text can't be parsed as a date & time. */
  public parseErrorMessage = input<string | null>(null);

  /** Combined date-fns format shown in (and parsed from) the field. Locale-aware by default. */
  public displayFormat = input<string | null>(null);

  /**
   * IANA name of the zone the field's wall clock stands for - `'Asia/Tokyo'` makes the field, the
   * calendar and the time picker all read in Tokyo, and writes the value with Tokyo's offset.
   * Unset, it follows `provideDateTimeZone()`; `null` keeps the runtime's own zone.
   */
  public timeZone = input<string | null | undefined>(undefined);

  /** A name for {@link timeZone} in the second reading. Defaults to the IANA name's last segment. */
  public timeZoneLabel = input<string | null>(null);

  /**
   * Forwarded to the picker calendar. (`min`/`max` are reserved by signal forms.) With a
   * {@link timeZone}, the bounds are read on the zone's calendar and `dateFilter` receives each
   * day as a local midnight carrying the zone's date.
   */
  public minDate = input<Date | null>(null);
  public maxDate = input<Date | null>(null);
  public dateFilter = input<((date: Date) => boolean) | null>(null);
  /** Month the picker calendar opens at while the value is empty. */
  public startAt = input<Date | null>(null);

  /** Which grid the picker calendar opens on - `'year'` to pick a month first, `'multiYear'` a year. */
  public startView = input<CalendarView>('month');

  /** Per-cell classes for the picker calendar - busy days, holidays, markers of your own. */
  public dateClass = input<CalendarDateClassFn | null>(null);

  /** Renders the picker calendar's week-number column. */
  public weekNumbers = input(false, { transform: booleanAttribute });

  /** The first day of the picker calendar's rows, `0` for Sunday. Defaults to the locale's. */
  public firstDayOfWeek = input<CalendarWeekStartsOn | undefined>(undefined);

  /**
   * Forwarded to the picker's time picker. Only the time of day of `minTime`/`maxTime`
   * is read, so the bound applies on every day; `timeFilter` receives the full candidate
   * timestamp, whose getters read the {@link timeZone}'s wall clock when one is set. Bounds shape
   * the picker - validate typed entry with a schema validator.
   */
  public minTime = input<Date | null>(null);
  public maxTime = input<Date | null>(null);
  public timeFilter = input<((date: Date) => boolean) | null>(null);

  /** The format in effect: this instance's `displayFormat`, else `'Pp'`. */
  public effectiveDisplayFormat = computed(() => this.displayFormat() ?? 'Pp');

  public resolvedParseErrorMessage = computed(() => this.parseErrorMessage() ?? this.dateTimeLabels().invalidDateTime);

  public controlType = signal(FORM_FIELD_CONTROL_TYPES.DATE_TIME_INPUT);

  /** The zone in effect, or `null` when none is set or the name is not one `Intl` knows. */
  public effectiveTimeZone = effectiveTimeZoneOf(this.timeZone, 'et-date-time-input');

  /** The name shown for the field's zone. */
  public resolvedTimeZoneLabel = timeZoneLabelOf(this.effectiveTimeZone, this.timeZoneLabel);

  private readonly LOCAL_READING_ELEMENT_ID = nextLocalReadingElementId('et-date-time-input');

  /** The current value as a `Date` (what the picker calendar and time picker bind to). */
  public dateTime = computed(() => {
    if (this.mixed()) {
      return null;
    }

    const value = this.value();

    if (value === null) {
      return null;
    }

    return parseDateValue(value, {
      format: this.effectiveValueFormat(),
      locale: this.effectiveLocale(),
      timeZone: this.effectiveTimeZone(),
    });
  });

  private halfPick = createPendingDateTime((day, time) => combineInZone({ day, time }, this.effectiveTimeZone()));

  /** The day the picker calendar highlights - the committed one, else a day picked with no time yet. */
  public pickerDate = computed(() => {
    const dateTime = this.dateTime();
    const timeZone = this.effectiveTimeZone();

    if (dateTime === null) {
      return this.halfPick.day();
    }

    return timeZone === null ? dateTime : zonedProxy(dateTime, timeZone);
  });

  /** The time the picker's columns mark as selected - the committed one, else a time picked with no day yet. */
  public pickerTime = computed(() => {
    const dateTime = this.dateTime();
    const timeZone = this.effectiveTimeZone();

    if (dateTime === null) {
      return this.halfPick.time();
    }

    return timeZone === null ? dateTime : zonedWallClock(dateTime, timeZone);
  });

  /** {@link minDate} on the calendar the picker shows. */
  public pickerMinDate = computed(() => toZoneCalendar(this.minDate(), this.effectiveTimeZone()));

  /** {@link maxDate} on the calendar the picker shows. */
  public pickerMaxDate = computed(() => toZoneCalendar(this.maxDate(), this.effectiveTimeZone()));

  /**
   * The same moment read in the runtime's own zone, or `null` when no zone is set, the field is
   * empty, or both zones show the same wall clock.
   */
  public localReading = computed(() =>
    localReading(this.dateTime(), {
      format: this.effectiveDisplayFormat(),
      locale: this.effectiveLocale(),
      timeZone: this.effectiveTimeZone(),
    }),
  );

  /** @internal Id of the second-reading element, or `null` while it does not render. */
  public localReadingId = computed(() => (this.localReading() === null ? null : this.LOCAL_READING_ELEMENT_ID));

  public override ownDescribedBy = this.localReadingId;

  /** The committed value rendered in `displayFormat`, or a half-pick rendered against placeholders. */
  public displayValue = computed(() => {
    const dateTime = this.dateTime();

    if (dateTime !== null) {
      return (
        formatInZone(dateTime, {
          format: this.effectiveDisplayFormat(),
          locale: this.effectiveLocale(),
          timeZone: this.effectiveTimeZone(),
        }) ?? ''
      );
    }

    if (this.maskPattern() !== null) {
      return '';
    }

    return (
      renderPartialDateTime({
        day: this.halfPick.day(),
        time: this.halfPick.time(),
        format: this.effectiveDisplayFormat(),
        locale: this.effectiveLocale(),
      }) ?? ''
    );
  });

  constructor() {
    super();

    warnOnUnparsedValue({
      selector: 'et-date-time-input',
      formatProvider: 'provideDateTimeFormat',
      readings: () => (this.mixed() ? [] : [{ value: this.value(), parsed: this.dateTime() }]),
      format: this.effectiveValueFormat,
      locale: this.effectiveLocale,
    });
  }

  /** An actual edit invalidates whatever half was held. */
  public override beforeCommit() {
    this.halfPick.clear();
  }

  /** @internal A strict parse against `displayFormat`, then a lenient one. */
  public parseCommitText(raw: string) {
    return parseDateTimeText(raw, {
      format: this.effectiveDisplayFormat(),
      locale: this.effectiveLocale(),
      timeZone: this.effectiveTimeZone(),
    });
  }

  /** @internal */
  public override formatCommitText(parsed: Date) {
    return formatInZone(parsed, {
      format: this.effectiveDisplayFormat(),
      locale: this.effectiveLocale(),
      timeZone: this.effectiveTimeZone(),
    });
  }

  /** @internal */
  public writeCommitted(parsed: Date) {
    this.commitInstant(parsed);
  }

  /**
   * Commits a calendar-picked day onto the committed time of day, or holds it until a time is
   * picked. The picker stays open.
   */
  public selectDate(date: Date | null) {
    if (date === null || !this.interactive()) {
      return;
    }

    const current = this.dateTime();
    const timeZone = this.effectiveTimeZone();

    if (current !== null) {
      this.resolvePick(
        timeZone === null ? withTimeOfDay(date, current) : withZonedDay(current, { day: date, timeZone }),
      );

      return;
    }

    this.resolvePick(this.halfPick.holdDay(date));
  }

  /**
   * Commits a picker-selected time onto the committed day, or holds it until a day is picked. The
   * picker stays open.
   */
  public selectTime(time: Date | null) {
    if (time === null || !this.interactive()) {
      return;
    }

    const current = this.dateTime();
    const timeZone = this.effectiveTimeZone();

    if (current !== null) {
      this.resolvePick(
        timeZone === null ? withTimeOfDay(current, time) : withZonedTimeOfDay(current, { time, timeZone }),
      );

      return;
    }

    this.resolvePick(this.halfPick.holdTime(time));
  }

  /** Drops a held half along with the value. */
  public override clearValue() {
    super.clearValue();
    this.halfPick.clear();
  }

  private resolvePick(instant: Date | null) {
    if (instant !== null) {
      this.commitInstant(instant);
    } else if (this.mixed()) {
      this.value.set(null);
      this.mixed.set(false);
    }

    this.touched.set(true);
  }

  private commitInstant(instant: Date) {
    this.halfPick.clear();
    this.inputText.set('');
    this.parseError.set(false);
    this.value.set(
      formatInZone(instant, {
        format: this.effectiveValueFormat(),
        locale: this.effectiveLocale(),
        timeZone: this.effectiveTimeZone(),
      }),
    );
    this.mixed.set(false);
  }
}
