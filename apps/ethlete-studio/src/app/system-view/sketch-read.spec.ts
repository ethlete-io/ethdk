import { BehaviorSubject, firstValueFrom, toArray } from 'rxjs';
import { sketchRead$ } from './sketch-read';
import type { ListedSketch } from '../../host/design';

const sketch = { target: 'a' };

describe('sketchRead$', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('carries the error and keeps the quick items when the full listing fails', async () => {
    let calls = 0;

    vi.stubGlobal('fetch', async () => {
      if (++calls === 2) throw new TypeError('Failed to fetch');

      return new Response(JSON.stringify({ sketches: [sketch], unreadable: [] }));
    });

    const reads = await firstValueFrom(sketchRead$({ port: 1, product: 'p' }).pipe(toArray()));

    expect(reads).toEqual([
      { product: 'p', items: [sketch], error: null },
      { product: 'p', items: [sketch], error: 'Failed to fetch' },
    ]);
  });

  it('carries the error of a full listing that failed after the server held the request open', async () => {
    let calls = 0;

    vi.stubGlobal('fetch', async () =>
      ++calls === 2
        ? new Response(`   ${JSON.stringify({ error: 'product "p" is gone' })}`)
        : new Response(JSON.stringify({ sketches: [sketch], unreadable: [] })),
    );

    const reads = await firstValueFrom(sketchRead$({ port: 1, product: 'p' }).pipe(toArray()));

    expect(reads.at(-1)).toEqual({ product: 'p', items: [sketch], error: 'product "p" is gone' });
  });

  it('compares the picked sketch alone after the quick listing and before the full one', async () => {
    const asked: string[] = [];
    const other = { target: 'b' };
    const compared = { ...sketch, compared: true };

    vi.stubGlobal('fetch', async (url: string) => {
      const query = new URL(url).searchParams;
      const kind = query.get('sketch') ?? (query.get('targets') ? 'names' : query.get('unchanged') ? 'quick' : 'full');

      asked.push(kind);

      return new Response(JSON.stringify({ sketches: kind === 'a' ? [compared] : [sketch, other], unreadable: [] }));
    });

    const reads = await firstValueFrom(sketchRead$({ port: 1, product: 'p', picked: 'sketch:a' }).pipe(toArray()));

    expect(asked).toEqual(['names', 'quick', 'a', 'full']);
    expect(reads.map(({ items }) => items)).toEqual([
      [sketch, other],
      [sketch, other],
      [compared, other],
      [sketch, other],
    ]);
  });

  it('asks for the names, the quick listing and the compare of the picked sketch without waiting on each other', async () => {
    const asked: string[] = [];

    vi.stubGlobal('fetch', (url: string) => {
      asked.push(new URL(url).search);

      return new Promise(() => undefined);
    });

    const read = sketchRead$({ port: 1, product: 'p', picked: 'sketch:a' }).subscribe();

    expect(asked).toEqual(['?product=p&unchanged=no&targets=no', '?product=p&unchanged=no', '?product=p&sketch=a']);
    read.unsubscribe();
  });

  it('answers the compare of the picked sketch while the quick listing runs, and keeps it over the quick entry', async () => {
    const other = { target: 'b' };
    const compared = { ...sketch, compared: true };
    let answerQuick = () => undefined as void;

    vi.stubGlobal('fetch', async (url: string) => {
      const query = new URL(url).searchParams;
      const kind = query.get('sketch') ?? (query.get('targets') ? 'names' : query.get('unchanged') ? 'quick' : 'full');

      if (kind === 'quick') await new Promise<void>((done) => (answerQuick = done));
      if (kind === 'a') setTimeout(() => answerQuick());

      return new Response(JSON.stringify({ sketches: kind === 'a' ? [compared] : [sketch, other], unreadable: [] }));
    });

    const reads = await firstValueFrom(sketchRead$({ port: 1, product: 'p', picked: 'sketch:a' }).pipe(toArray()));

    expect(reads.map(({ items }) => items)).toEqual([
      [sketch, other],
      [compared, other],
      [compared, other],
      [sketch, other],
    ]);
  });

  it('keeps the kept entry of the picked sketch when the quick listing answers before its compare', async () => {
    const other = { target: 'b' };
    const kept = { ...sketch, unchanged: ['rest'] };
    const compared = { ...sketch, compared: true };

    vi.stubGlobal('fetch', async (url: string) => {
      const query = new URL(url).searchParams;
      const kind = query.get('sketch') ?? (query.get('targets') ? 'names' : query.get('unchanged') ? 'quick' : 'full');

      if (kind === 'a') await new Promise((done) => setTimeout(done, 10));

      return new Response(JSON.stringify({ sketches: kind === 'a' ? [compared] : [sketch, other], unreadable: [] }));
    });

    const reads = await firstValueFrom(
      sketchRead$({ port: 1, product: 'p', kept: [kept, other] as unknown as ListedSketch[], picked: 'sketch:a' }).pipe(
        toArray(),
      ),
    );

    expect(reads.map(({ items }) => items).slice(0, 3)).toEqual([
      [kept, other],
      [kept, other],
      [compared, other],
    ]);
  });

  it('compares a sketch picked after the start alone while the full listing runs', async () => {
    const asked: string[] = [];
    const other = { target: 'b' };
    const compared = { ...other, compared: true };
    const picks = new BehaviorSubject<string | null>('sketch:a');
    let answerFull = () => undefined as void;

    vi.stubGlobal('fetch', async (url: string) => {
      const query = new URL(url).searchParams;
      const kind = query.get('sketch') ?? (query.get('targets') ? 'names' : query.get('unchanged') ? 'quick' : 'full');

      asked.push(kind);
      if (kind === 'full') {
        picks.next('sketch:b');
        await new Promise<void>((done) => (answerFull = done));
      }
      if (kind === 'b') setTimeout(() => answerFull());

      return new Response(JSON.stringify({ sketches: kind === 'b' ? [compared] : [sketch, other], unreadable: [] }));
    });

    const reads = await firstValueFrom(
      sketchRead$({ port: 1, product: 'p', picked: 'sketch:a', picks }).pipe(toArray()),
    );

    expect(asked).toEqual(['names', 'quick', 'a', 'full', 'b']);
    expect(reads.map(({ items }) => items).slice(3)).toEqual([
      [sketch, compared],
      [sketch, other],
    ]);
  });

  it('keeps a shot size the compare of the picked sketch listed when the full listing leaves it out', async () => {
    const frame = (state: string) => ({
      part: 'c/x',
      variant: null,
      state,
      preset: null,
      width: null,
      frame: { width: 202, height: 40 },
    });

    vi.stubGlobal('fetch', async (url: string) => {
      const query = new URL(url).searchParams;
      const listed =
        query.get('sketch') === 'a'
          ? { target: 'a', shotFrames: [frame('one'), frame('two')] }
          : { target: 'a', shotFrames: [frame('one')] };

      return new Response(JSON.stringify({ sketches: [listed], unreadable: [] }));
    });

    const reads = await firstValueFrom(sketchRead$({ port: 1, product: 'p', picked: 'sketch:a' }).pipe(toArray()));

    expect(reads.at(-1)?.items[0]?.shotFrames?.map(({ state }) => state)).toEqual(['one', 'two']);
  });

  describe('the kept product listing', () => {
    const fullListings = (answers: object[]) => {
      let full = 0;

      vi.stubGlobal('fetch', async (url: string) => {
        const query = new URL(url).searchParams;
        const isFull = !query.get('targets') && !query.get('unchanged') && !query.get('sketch');
        const answer = isFull ? answers[Math.min(full++, answers.length - 1)] : { sketches: [sketch], unreadable: [] };

        return new Response(JSON.stringify(answer));
      });

      return () => full;
    };
    const kept = (...targets: object[]) => ({
      sketches: [{ target: 'a', targets }],
      unreadable: [],
      comparisons: 'kept',
    });

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('asks again while a target waits for its comparison and stops once every target has one', async () => {
      const asked = fullListings([
        kept({ part: 'c/x', variant: 'a' }),
        kept({ part: 'c/x', variant: 'a', unchanged: [] }),
      ]);
      const subscription = sketchRead$({ port: 1, product: 'p' }).subscribe();

      await vi.advanceTimersByTimeAsync(30_000);
      subscription.unsubscribe();

      expect(asked()).toBe(2);
    });

    it('does not ask again when every target is compared or failed to draw', async () => {
      const asked = fullListings([
        kept({ part: 'c/x', variant: 'a', unchanged: ['rest'] }, { part: 'c/y', variant: 'a', error: 'boom' }),
      ]);
      const subscription = sketchRead$({ port: 1, product: 'p' }).subscribe();

      await vi.advanceTimersByTimeAsync(30_000);
      subscription.unsubscribe();

      expect(asked()).toBe(1);
    });
  });
});
