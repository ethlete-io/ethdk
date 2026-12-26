import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { form, FormField } from '@angular/forms/signals';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import {
  DATE_INPUT_IMPORTS,
  DATE_RANGE_INPUT_IMPORTS,
  DATE_TIME_INPUT_IMPORTS,
  DATE_TIME_RANGE_INPUT_IMPORTS,
  DateRangeValue,
  DURATION_INPUT_IMPORTS,
  FORM_IMPORTS,
  INPUT_IMPORTS,
  InputDirective,
  MASKED_INPUT_IMPORTS,
  NUMBER_INPUT_IMPORTS,
  NumberInputDirective,
  OTP_INPUT_IMPORTS,
  PASSWORD_INPUT_IMPORTS,
  PHONE_INPUT_IMPORTS,
  SELECT_IMPORTS,
  TEXTAREA_IMPORTS,
  TextareaDirective,
  TIME_INPUT_IMPORTS,
  TIME_RANGE_INPUT_IMPORTS,
} from '../index';
import { TEST_COLOR_THEMES } from '../lib/testing/color-themes';
import '../test-helpers';
import { useScenario } from './harness';

@Component({
  selector: 'et-scenario-native-reset-signal',
  imports: [
    FORM_IMPORTS,
    INPUT_IMPORTS,
    MASKED_INPUT_IMPORTS,
    NUMBER_INPUT_IMPORTS,
    PASSWORD_INPUT_IMPORTS,
    TEXTAREA_IMPORTS,
    NumberInputDirective,
    FormField,
  ],
  template: `
    <form [etForm]="player">
      <et-input [formField]="player.name" class="name" />
      <et-password-input [formField]="player.secret" class="secret" />
      <et-textarea [formField]="player.bio" class="bio" autosize="false" />
      <et-number-input [formField]="player.goals" class="goals" />
      <et-input [formField]="player.birthday" class="birthday" etInputMask="00.00.0000" />
      <input [formField]="player.assists" class="assists" etNumberInput type="number" />
      <button type="reset">Reset</button>
    </form>
    <form (submit)="$event.preventDefault()" class="other"><button type="reset">Reset</button></form>
    <et-input [(value)]="search" class="search" />
    @if (extra()) {
      <et-input [(value)]="search" class="extra" />
    }
  `,
})
class SignalResetComponent {
  model = signal({
    name: 'Kane',
    secret: 'hunter2',
    bio: 'Striker',
    goals: 12 as number | null,
    birthday: '01022000',
    assists: 3 as number | null,
  });
  player = form(this.model);
  search = signal('cup');
  extra = signal(true);
}

@Component({
  selector: 'et-scenario-native-reset-reactive',
  imports: [INPUT_IMPORTS, NUMBER_INPUT_IMPORTS, TEXTAREA_IMPORTS, ReactiveFormsModule],
  template: `
    <form [formGroup]="player" (submit)="$event.preventDefault()">
      <et-input class="name" formControlName="name" />
      <et-textarea class="bio" autosize="false" formControlName="bio" />
      <et-number-input class="goals" formControlName="goals" />
      <button type="reset">Reset</button>
    </form>
  `,
})
class ReactiveResetComponent {
  player = new FormGroup({
    name: new FormControl('Kane', { nonNullable: true }),
    bio: new FormControl('Striker', { nonNullable: true }),
    goals: new FormControl(12, { nonNullable: true }),
  });
}

@Component({
  selector: 'et-scenario-native-reset-formatted',
  imports: [
    DATE_INPUT_IMPORTS,
    DATE_RANGE_INPUT_IMPORTS,
    DATE_TIME_INPUT_IMPORTS,
    DATE_TIME_RANGE_INPUT_IMPORTS,
    DURATION_INPUT_IMPORTS,
    FORM_IMPORTS,
    OTP_INPUT_IMPORTS,
    PHONE_INPUT_IMPORTS,
    SELECT_IMPORTS,
    TIME_INPUT_IMPORTS,
    TIME_RANGE_INPUT_IMPORTS,
    FormField,
  ],
  template: `
    <form [etForm]="match">
      <et-phone-input [formField]="match.phone" class="phone" aria-label="phone" />
      <et-otp-input [formField]="match.code" class="code" aria-label="code" length="4" />
      <et-date-input [formField]="match.date" class="date" aria-label="date" valueFormat="yyyy-MM-dd" />
      <et-date-input
        [formField]="match.maskedDate"
        class="maskedDate"
        aria-label="maskedDate"
        displayFormat="MM/dd/yyyy"
        mask
        valueFormat="yyyy-MM-dd"
      />
      <et-time-input [formField]="match.time" class="time" aria-label="time" valueFormat="HH:mm" />
      <et-date-time-input [formField]="match.dateTime" class="dateTime" aria-label="dateTime" />
      <et-duration-input [formField]="match.duration" class="duration" aria-label="duration" durationFormat="mm:ss" />
      <et-date-range-input [formField]="match.dates" class="dates" aria-label="dates" valueFormat="yyyy-MM-dd" />
      <et-time-range-input [formField]="match.times" class="times" aria-label="times" valueFormat="HH:mm" />
      <et-date-time-range-input [formField]="match.dateTimes" class="dateTimes" aria-label="dateTimes" />
      <et-select [formField]="match.team" class="team" aria-label="team">
        <input etSelectSearch />
        <et-select-option value="eng">England</et-select-option>
      </et-select>
      <button type="reset">Reset</button>
    </form>
  `,
})
class FormattedResetComponent {
  model = signal({
    phone: '+49 151 23456789',
    code: '1234',
    date: '2026-12-24' as string | null,
    maskedDate: '2026-12-24' as string | null,
    time: '14:30' as string | null,
    dateTime: '2026-07-16T14:30:00Z' as string | null,
    duration: 90_000 as number | null,
    dates: { start: '2026-12-24', end: '2026-12-31' } as DateRangeValue | null,
    times: { start: '09:00', end: '17:30' } as DateRangeValue | null,
    dateTimes: { start: '2026-07-16T09:00:00Z', end: '2026-07-16T17:30:00Z' } as DateRangeValue | null,
    team: 'eng' as string | null,
  });
  match = form(this.model);
}

@Component({
  selector: 'et-scenario-native-reset-unbound',
  imports: [
    INPUT_IMPORTS,
    InputDirective,
    MASKED_INPUT_IMPORTS,
    NUMBER_INPUT_IMPORTS,
    NumberInputDirective,
    PASSWORD_INPUT_IMPORTS,
    TEXTAREA_IMPORTS,
    TextareaDirective,
  ],
  template: `
    <form (submit)="$event.preventDefault()">
      <input class="city" etInput name="city" />
      <input class="country" etInput name="country" value="Berlin" />
      <input class="birthday" etInput etInputMask="00.00.0000" name="birthday" />
      <input class="goals" etNumberInput name="goals" type="number" />
      <textarea class="bio" etTextarea name="bio"></textarea>
      <et-input class="name" name="name" />
      <et-input class="team" name="team" value="Ethlete" />
      <et-password-input class="secret" name="secret" />
      <et-number-input class="assists" name="assists" />
      <et-textarea class="notes" autosize="false" name="notes" />
      <et-input [(value)]="twoWay" class="twoWay" />
      <et-input [value]="oneWay()" class="oneWay" />
      <button type="reset">Reset</button>
    </form>
  `,
})
class UnboundResetComponent {
  twoWay = signal('');
  oneWay = signal('');
}

const nativeOf = (host: HTMLElement, name: string) => {
  const element = host.querySelector(`.${name}`)!;

  return element.matches('input, textarea')
    ? (element as HTMLInputElement)
    : element.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!;
};

const textsOf = (host: HTMLElement, names: string[]) =>
  Object.fromEntries(names.map((name) => [name, nativeOf(host, name).value]));

const typeInto = (element: HTMLInputElement | HTMLTextAreaElement, text: string) => {
  element.value = text;
  element.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('native form reset scenarios', () => {
  const scenario = useScenario({ providers: [provideColorThemesWithTailwind4([...TEST_COLOR_THEMES])] });

  it('shows the values of a signal form again after its reset button cleared the native controls', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(SignalResetComponent);
    const app = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;

    s.tick();
    typeInto(nativeOf(host, 'name'), 'Bellingham');
    s.tick();

    const names = ['name', 'secret', 'bio', 'goals', 'birthday', 'assists'];
    const model = app.model();
    const shown = {
      name: 'Bellingham',
      secret: 'hunter2',
      bio: 'Striker',
      goals: '12',
      birthday: '01.02.2000',
      assists: '3',
    };

    expect(textsOf(host, names)).toEqual(shown);

    for (let press = 0; press < 2; press++) {
      host.querySelector<HTMLButtonElement>('button[type="reset"]')!.click();
      s.tick();

      expect(textsOf(host, names)).toEqual(shown);
      expect(app.model()).toEqual(model);
      expect(app.player().touched()).toBe(false);
    }

    s.flush();
  });

  it('shows the values a reactive form went back to', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(ReactiveResetComponent);
    const host = fixture.nativeElement as HTMLElement;

    s.tick();
    typeInto(nativeOf(host, 'name'), 'Bellingham');
    s.tick();

    host.querySelector<HTMLButtonElement>('button[type="reset"]')!.click();
    s.tick();

    expect(fixture.componentInstance.player.getRawValue()).toEqual({ name: 'Kane', bio: 'Striker', goals: 12 });
    expect(textsOf(host, ['name', 'bio', 'goals'])).toEqual({ name: 'Kane', bio: 'Striker', goals: '12' });
    s.flush();
  });

  it('resets fields nobody binds like native ones, and keeps the text of bound ones', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(UnboundResetComponent);
    const host = fixture.nativeElement as HTMLElement;
    const typed = {
      city: 'Paris',
      country: 'Paris',
      birthday: '01.02.2000',
      goals: '4',
      bio: 'Striker',
      name: 'Kane',
      team: 'Kane',
      secret: 'hunter2',
      assists: '5',
      notes: 'Captain',
      twoWay: 'cup',
      oneWay: 'league',
    };
    const names = Object.keys(typed);

    s.tick();

    for (let round = 0; round < 2; round++) {
      for (const [name, text] of Object.entries(typed)) typeInto(nativeOf(host, name), text);
      s.tick();
      expect(textsOf(host, names)).toEqual(typed);

      host.querySelector<HTMLButtonElement>('button[type="reset"]')!.click();
      s.tick();

      const afterReset = {
        city: '',
        country: 'Berlin',
        birthday: '',
        goals: '',
        bio: '',
        name: '',
        team: 'Ethlete',
        secret: '',
        assists: '',
        notes: '',
        twoWay: 'cup',
        oneWay: 'league',
      };

      expect(textsOf(host, names)).toEqual(afterReset);

      for (const name of names) {
        nativeOf(host, name).dispatchEvent(new FocusEvent('focus'));
        s.tick();
        nativeOf(host, name).dispatchEvent(new FocusEvent('blur'));
        s.tick();
      }

      expect(textsOf(host, names)).toEqual(afterReset);
    }

    expect(fixture.componentInstance.twoWay()).toBe('cup');

    typeInto(nativeOf(host, 'city'), 'Rome');
    s.tick();
    host.querySelector('form')!.addEventListener('reset', (event) => event.preventDefault());
    host.querySelector('form')!.reset();
    s.tick();
    expect(nativeOf(host, 'city').value).toBe('Rome');
    s.flush();
  });

  it('follows a field into another form, and leaves one without a form alone', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(SignalResetComponent);
    const app = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;

    s.tick();

    const other = host.querySelector<HTMLFormElement>('form.other')!;

    other.append(host.querySelector('.name')!);
    other.reset();
    s.tick();

    expect(nativeOf(host, 'name').value).toBe('Kane');

    host.append(host.querySelector('.name')!);
    other.reset();
    host.querySelector('form')!.reset();
    s.tick();

    expect(textsOf(host, ['name', 'search'])).toEqual({ name: 'Kane', search: 'cup' });

    typeInto(nativeOf(host, 'name'), 'Rice');
    s.tick();
    expect(app.model().name).toBe('Rice');

    const removed = nativeOf(host, 'extra');

    app.extra.set(false);
    s.tick();
    other.append(removed);
    other.reset();
    s.tick();

    expect(removed.value).toBe('');
    s.flush();
  });

  it('shows the values of formatted fields again, and a later blur keeps them', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(FormattedResetComponent);
    const app = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;
    const inputs = () => Array.from(host.querySelectorAll<HTMLInputElement>('form input'));
    const texts = () => inputs().map((element) => element.value);

    s.tick();

    const model = app.model();
    const shown = texts();

    expect(shown).toHaveLength(14);
    expect(shown).not.toContain('');

    host.querySelector<HTMLButtonElement>('button[type="reset"]')!.click();
    s.tick();

    expect(texts()).toEqual(shown);
    expect(app.match().touched()).toBe(false);
    expect(app.match().dirty()).toBe(false);

    for (const element of inputs()) {
      element.dispatchEvent(new FocusEvent('focus'));
      s.tick();
      host.querySelector('form')!.reset();
      s.tick();
      element.dispatchEvent(new FocusEvent('blur'));
      s.tick();
    }

    expect(texts()).toEqual(shown);
    expect(app.model()).toEqual(model);
    s.flush();
  });
});
