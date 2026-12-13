import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lastValueFrom, Observable } from 'rxjs';
import { printedAfterFontsSettle } from '../src/app/change/fonts-settled.mts';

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
