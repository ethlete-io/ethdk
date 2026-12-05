import { InjectionToken, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { injectLocale, provideLocale } from './locale';

describe('provideLocale', () => {
  // Decision: provideLocale accepts a value or an injection-context factory.
  it('accepts a plain value', () => {
    TestBed.configureTestingModule({ providers: [provideLocale('de')] });

    expect(TestBed.runInInjectionContext(() => injectLocale()).currentLocale()).toBe('de');
  });

  it('accepts a factory that injects a token', () => {
    const START = new InjectionToken<string>('START');

    TestBed.configureTestingModule({
      providers: [{ provide: START, useValue: 'fr' }, provideLocale(() => inject(START))],
    });

    expect(TestBed.runInInjectionContext(() => injectLocale()).currentLocale()).toBe('fr');
  });
});
