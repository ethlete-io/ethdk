import { Component, provideZonelessChangeDetection, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { lastValueFrom } from 'rxjs';
import { warmAngularRuntime$ } from './test-warm-render';
import { warmAngularClasses } from './test-warm-up';
import { openedFromCode, WarmUpLeafComponent, WarmUpRootComponent } from './test-warm-up.fixture';

type Facade = { compileComponent: (...args: unknown[]) => unknown };

const spyOnComponentCompiles = () =>
  vi.spyOn((globalThis as unknown as { ng: { ɵcompilerFacade: Facade } }).ng.ɵcompilerFacade, 'compileComponent');

const compiledTypesOf = (spy: ReturnType<typeof spyOnComponentCompiles>) =>
  spy.mock.calls.map((call) => (call[2] as { type: unknown }).type);

const render = (type: unknown) => {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent(type as typeof WarmUpRootComponent);

  fixture.detectChanges();

  return fixture.nativeElement as HTMLElement;
};

@Component({
  selector: 'ethlete-local-leaf',
  template: '<b>local</b>',
  encapsulation: ViewEncapsulation.None,
})
class LocalLeafComponent {}

@Component({
  selector: 'ethlete-local-root',
  template: '<ethlete-local-leaf />',
  encapsulation: ViewEncapsulation.None,
  imports: [LocalLeafComponent],
})
class LocalRootComponent {}

describe('warmAngularClasses', () => {
  afterEach(() => vi.restoreAllMocks());

  it('compiles a component and the components it imports, so rendering compiles neither again', () => {
    expect(warmAngularClasses([LocalRootComponent]).has(LocalLeafComponent)).toBe(true);

    const compiles = spyOnComponentCompiles();

    expect(render(LocalRootComponent).textContent).toBe('local');
    expect(compiledTypesOf(compiles)).toEqual([]);
  });
});

describe('the test setup', () => {
  afterEach(() => vi.restoreAllMocks());

  it('compiled the component trees this spec imports before its first case', () => {
    const compiles = spyOnComponentCompiles();

    expect(render(WarmUpRootComponent).textContent).toBe('leaf');
    expect(compiledTypesOf(compiles)).not.toContain(WarmUpRootComponent);
    expect(compiledTypesOf(compiles)).not.toContain(WarmUpLeafComponent);
  });

  it('compiled a component an imported app module opens from code', () => {
    const compiles = spyOnComponentCompiles();

    expect(render(openedFromCode()).textContent).toBe('opened');
    expect(compiledTypesOf(compiles)).not.toContain(openedFromCode());
  });

  it('renders the warm-up tree and leaves TestBed free for the case to configure', async () => {
    await lastValueFrom(warmAngularRuntime$(), { defaultValue: undefined });

    expect(render(WarmUpRootComponent).textContent).toBe('leaf');
  });
});
