import { coverageGapsOf, statusesTwiceOf } from './design-coverage';

const gaps = (drawn: Record<string, string>) =>
  coverageGapsOf({ file: 'pages/sketches/sketches.ts', part: 'pages/sketches', drawn }).map(
    ({ rule, message }) => `${rule} ${message}`,
  );

describe('coverageGapsOf', () => {
  it('warns on the same status twice in one view', () => {
    expect(
      gaps({
        drawing:
          '<section data-et-view><p data-et-status="drawing">zeichnet</p><div><p data-et-status="drawing">Opus zeichnet</p></div></section>',
        rest: '<section data-et-view><p data-et-status="drawing"></p></section><section data-et-view><p data-et-status="drawing"></p></section>',
      }),
    ).toEqual(['STATUS-TWICE state drawing: shows the status "drawing" twice in one view']);
  });
});

describe('statusesTwiceOf', () => {
  it('counts a status once per view region and closes regions at their end tag', () => {
    expect(
      statusesTwiceOf(
        '<div data-et-view><br><img src="x"><i data-et-status="failed"></i></div><div data-et-view><i data-et-status="failed"></i></div>',
      ),
    ).toEqual([]);
    expect(statusesTwiceOf('<i data-et-status="paused"></i><b data-et-status="paused"></b>')).toEqual(['paused']);
  });
});
