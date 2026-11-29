import { Component, computed, effect, provideZonelessChangeDetection, signal, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import { concatMap, defer, from, ignoreElements, range, switchMap, tap } from 'rxjs';
import { THEMES } from './themes';

@Component({
  selector: 'ethlete-warm-render',
  template: `
    <div [class.ethlete-warm-render-open]="open()" [attr.data-count]="count()" class="ethlete-warm-render">
      @for (item of items(); track item) {
        <button (click)="add()" et-button type="button">{{ item }}</button>
      }
      @if (open()) {
        <span>open</span>
      } @else {
        <span>closed</span>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
  styles: '.ethlete-warm-render { display: flex; gap: 0.4rem; color: var(--et-surface-on, #000); }',
})
class WarmRenderComponent {
  protected items = signal([1, 2]);
  protected open = signal(false);
  protected count = computed(() => this.items().length);

  constructor() {
    effect(() => this.count());
  }

  protected add() {
    this.open.update((open) => !open);
    this.items.update((items) => [...items, items.length + 1]);
  }
}

const RENDERS = 3;

const renderOnce$ = () =>
  defer(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), ...provideColorThemesWithTailwind4(THEMES)],
    });

    const fixture = TestBed.createComponent(WarmRenderComponent);

    fixture.autoDetectChanges();

    return from(fixture.whenStable()).pipe(
      tap(() => fixture.debugElement.query(By.css('button'))?.nativeElement.click()),
      switchMap(() => from(fixture.whenStable())),
      tap(() => {
        getComputedStyle(fixture.debugElement.query(By.css('div')).nativeElement).getPropertyValue('color');
        TestBed.resetTestingModule();
      }),
    );
  });

/**
 * Renders a small component tree a few times, so the Angular runtime and jsdom code paths every render takes run
 * once before the first case instead of inside it. Completes without a value.
 */
export const warmAngularRuntime$ = () => range(0, RENDERS).pipe(concatMap(renderOnce$), ignoreElements());
