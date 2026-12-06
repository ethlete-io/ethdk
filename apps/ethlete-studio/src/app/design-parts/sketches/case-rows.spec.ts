import { caseRowsOf } from './case-rows';

describe('caseRowsOf', () => {
  const films = ['film-4k', 'film-3d', 'film-new-all-formats', 'film-new', 'series', 'long-title', 'no-poster'];

  // Tom 06.12. (B1259 Q23): the real use first, then one compact row of the remaining cases, each case once.
  it('shows each sized case once at its first size, four as the use strip and the rest in one row', () => {
    const rows = caseRowsOf(films.flatMap((film) => [`${film} · 112`, `${film} · 176`]));

    expect(rows.states).toEqual(films.map((film) => `${film} · 112`));
    expect(rows.columns).toBe(4);
    expect(rows.restStart).toBe('series · 112');
  });

  it('widens the columns to a rest row longer than the use strip', () => {
    const rows = caseRowsOf(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map((name) => `${name} · 80`));

    expect(rows.columns).toBe(5);
  });

  it('opens no second row for four cases or fewer', () => {
    expect(caseRowsOf(['a · 80', 'a · 120', 'b · 80'])).toEqual({
      states: ['a · 80', 'b · 80'],
      columns: 2,
      restStart: null,
    });
  });
});
