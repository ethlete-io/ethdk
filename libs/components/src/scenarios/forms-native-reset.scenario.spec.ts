import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { form, FormField } from '@angular/forms/signals';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import {
  FORM_IMPORTS,
  INPUT_IMPORTS,
  MASKED_INPUT_IMPORTS,
  NUMBER_INPUT_IMPORTS,
  NumberInputDirective,
  PASSWORD_INPUT_IMPORTS,
  TEXTAREA_IMPORTS,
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
});
