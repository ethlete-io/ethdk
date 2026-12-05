import { TestBed } from '@angular/core/testing';
import { inject, InjectionToken } from '@angular/core';
import { defineLabels } from './labels';
import { injectLocale } from './locale';

type Labels = { close: string; open: string };

describe('defineLabels', () => {
  const labels = defineLabels<Labels>('TEST_LABELS', { close: 'Close', open: 'Open' });

  const read = () => TestBed.runInInjectionContext(() => labels.inject());

  it('returns the defaults when nothing is provided', () => {
    expect(read()()).toEqual({ close: 'Close', open: 'Open' });
  });

  it('layers a partial override over the defaults', () => {
    TestBed.configureTestingModule({ providers: [labels.provide({ close: 'Zu' })] });

    expect(read()()).toEqual({ close: 'Zu', open: 'Open' });
  });

  it('re-resolves a function source when the locale changes', () => {
    TestBed.configureTestingModule({
      providers: [labels.provide((locale) => ({ close: `close-${locale}` }))],
    });

    const result = read();
    expect(result().close).toBe('close-en');

    TestBed.runInInjectionContext(() => injectLocale()).currentLocale.set('de');

    expect(result().close).toBe('close-de');
  });

  // Decision: a labels source is a value or a function that runs in an injection context.
  it('runs a function source in an injection context', () => {
    const WORD = new InjectionToken<string>('WORD');

    TestBed.configureTestingModule({
      providers: [{ provide: WORD, useValue: 'Fermer' }, labels.provide(() => ({ close: inject(WORD) }))],
    });

    expect(read()().close).toBe('Fermer');
  });

  it('resolves locale-derived defaults', () => {
    const localized = defineLabels<Labels>('LOCALIZED_LABELS', (locale) => ({
      close: locale === 'de' ? 'Schließen' : 'Close',
      open: 'Open',
    }));

    TestBed.runInInjectionContext(() => injectLocale()).currentLocale.set('de');

    expect(TestBed.runInInjectionContext(() => localized.inject())().close).toBe('Schließen');
  });
});
