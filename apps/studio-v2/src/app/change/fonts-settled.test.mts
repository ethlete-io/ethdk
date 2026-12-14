import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lastValueFrom, Observable } from 'rxjs';
import { freshFontFaces, printedAfterFontsSettle } from './fonts-settled.mts';

const fakeFonts = () => {
  const face = { status: 'unloaded' };
  const fonts = { status: 'loaded', ready: Promise.resolve() as Promise<unknown> };
  const load = () => {
    face.status = 'loading';
    fonts.status = 'loading';
    fonts.ready = new Promise<void>((resolve) =>
      setTimeout(() => {
        face.status = 'loaded';
        fonts.status = 'loaded';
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

test('prints wait for the fonts the first render starts to load', async () => {
  const { fonts, face, load } = fakeFonts();
  const print = () => (face.status === 'loaded' ? 'web' : 'fallback');

  const prints = await lastValueFrom(printedAfterFontsSettle({ fonts, warm: load, run: () => printItems(3, print) }));

  assert.deepEqual(prints, ['web', 'web', 'web']);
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
