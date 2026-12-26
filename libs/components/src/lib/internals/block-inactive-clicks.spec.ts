import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import '../../test-helpers';
import { SELECT_IMPORTS } from '../forms/select/select.imports';
import { OVERLAY_IMPORTS } from '../overlay/overlay.imports';
import { TEST_COLOR_THEMES } from '../testing/color-themes';

@Component({
  template: `
    <div [disabled]="disabled()" etOverlay>
      <button (click)="countClick()" class="target" etOverlayTrigger type="button">Filters</button>
      <ng-template etOverlaySurface>Panel</ng-template>
    </div>
  `,
  imports: [OVERLAY_IMPORTS],
})
class OverlayTriggerHost {
  public disabled = signal(true);
  public clicks = signal(0);

  protected countClick() {
    this.clicks.update((clicks) => clicks + 1);
  }
}

@Component({
  template: `
    <div etSelect>
      <div etSelectTrigger></div>
      <ng-template etSelectSurface />
      <button [disabled]="disabled()" (click)="countClick()" class="target" etSelectOption type="button" value="a">
        A
      </button>
    </div>
  `,
  imports: [SELECT_IMPORTS],
})
class SelectOptionHost {
  public disabled = signal(true);
  public clicks = signal(0);

  protected countClick() {
    this.clicks.update((clicks) => clicks + 1);
  }
}

describe('blockInactiveClicks', () => {
  for (const [name, host] of [
    ['overlay trigger', OverlayTriggerHost],
    ['select option', SelectOptionHost],
  ] as const) {
    it(`keeps a click on a disabled ${name} from a template (click) on it`, () => {
      TestBed.configureTestingModule({ providers: [provideColorThemesWithTailwind4([...TEST_COLOR_THEMES])] });

      const fixture = TestBed.createComponent<OverlayTriggerHost | SelectOptionHost>(host);

      fixture.detectChanges();

      const target = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.target');

      target?.click();
      expect(fixture.componentInstance.clicks()).toBe(0);

      fixture.componentInstance.disabled.set(false);
      fixture.detectChanges();
      target?.click();
      expect(fixture.componentInstance.clicks()).toBe(1);
    });
  }
});
