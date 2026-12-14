import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lastValueFrom, Observable } from 'rxjs';
import { freshFontFaces, printedAfterFontsSettle } from './fonts-settled.mts';

const fakeFonts = () => {
  const listeners = new Set<() => void>();
  const face = { status: 'unloaded' };
  const fonts = {
    status: 'loaded',
    ready: Promise.resolve() as Promise<unknown>,
    addEventListener: (_type: 'loadingdone', listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: 'loadingdone', listener: () => void) => listeners.delete(listener),
  };
  const load = () => {
    if (face.status !== 'unloaded') return;

    face.status = 'loading';
    fonts.status = 'loading';
    fonts.ready = new Promise<void>((resolve) =>
      setTimeout(() => {
        face.status = 'loaded';
        fonts.status = 'loaded';
        listeners.forEach((listener) => listener());
        resolve();
      }, 20),
    );
  };

  return { fonts, face, load };
};

const printItems = (count: number, print: (index: number) => string) =>
  new Observable<string[]>((subscriber) => {
    subscriber.next(Array.from({ length: count }, (_, index) => print(index)));
    subscriber.complete();
  });

test('a font only a later case uses is loaded before that case is printed', async () => {
  const { fonts, face, load } = fakeFonts();
  const print = (index: number) => {
    if (index === 1) load();

    return face.status === 'loaded' ? 'web' : 'fallback';
  };

  const prints = await lastValueFrom(printedAfterFontsSettle({ fonts, run: () => printItems(3, print) }));

  assert.deepEqual(prints, ['web', 'web', 'web']);
});

test('without a font load the run happens once', async () => {
  const { fonts } = fakeFonts();
  let runs = 0;

  await lastValueFrom(
    printedAfterFontsSettle({
      fonts,
      run: () => {
        runs++;

        return printItems(2, () => 'plain');
      },
    }),
  );

  assert.equal(runs, 1);
});

test('a loadingdone for faces that are already loaded is not fresh', () => {
  const face = (family: string, weight = '400') => ({
    family,
    weight,
    style: 'normal',
    stretch: 'normal',
    unicodeRange: 'U+0-10FFFF',
  });
  const fresh = freshFontFaces();

  assert.equal(fresh([face('Nunito'), face('Studio Sans', '100 900')]), true);
  assert.equal(fresh([face('Nunito'), face('Studio Sans', '100 900')]), false);
  assert.equal(fresh([face('Nunito', '700')]), true);
  assert.equal(fresh([]), false);
});
