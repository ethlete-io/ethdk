import { Pipe, PipeTransform } from '@angular/core';

const LEADING_SIGN = /^\s*[-+\u2212][^\p{L}\p{N}]*\p{N}/u;

/**
 * `'auto'` for a text that starts with a signed number. A right-to-left page draws its sign at the wrong
 * end unless the text decides its own direction.
 */
export const signedNumberTextDir = (text: unknown) => (LEADING_SIGN.test(String(text ?? '')) ? 'auto' : null);

@Pipe({ name: 'etSignedNumberTextDir' })
export class SignedNumberTextDirPipe implements PipeTransform {
  public transform = signedNumberTextDir;
}
