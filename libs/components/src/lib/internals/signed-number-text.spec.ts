import { describe, expect, it } from 'vitest';
import { signedNumberTextDir } from './signed-number-text';

describe('signedNumberTextDir', () => {
  it.each(['-150', '-$150.00', '-150,00 €', '+6.8%', '−3', '-1.5M', '-1:30'])('lets %s decide', (text) => {
    expect(signedNumberTextDir(text)).toBe('auto');
  });

  it.each(['150', 'Berlin', 'ברלין', 'TV פרסום', '5 – 10', '- Berlin', '', null, undefined])(
    'leaves %s to the page',
    (text) => {
      expect(signedNumberTextDir(text)).toBeNull();
    },
  );
});
