import { BRACKET_DATA_LAYOUT, BracketDataLayout, TOURNAMENT_MODE } from '../core';
import { BracketDataSource } from '../integrations';
import { createNewBracket } from '../linked';
import { drawMan } from './draw-man';
import { BracketComponents, createSingleEliminationGrid, CreateBracketGridConfig } from './grid';

const config = (layout: BracketDataLayout): CreateBracketGridConfig => ({
  includeRoundHeaders: false,
  columnWidth: 200,
  matchHeight: 80,
  roundHeaderHeight: 0,
  roundHeaderGap: 0,
  columnGap: 50,
  rowRoundGap: 0,
  rowGap: 10,
  finalMatchHeight: 80,
  finalColumnWidth: 200,
  swissGroupPadding: 0,
  swissGroupBorderWidth: 0,
  layout,
});

const COMPONENTS = {
  roundHeader: class {},
  match: class {},
  finalMatch: class {},
  continue: class {},
} as unknown as BracketComponents<null, null>;

const match = (id: string, roundId: string, home: string, away: string, winner: 'home' | null) => ({
  id,
  roundId,
  home,
  away,
  winner,
  status: winner ? ('completed' as const) : ('pending' as const),
  data: null,
});

const knockout: BracketDataSource<null, null> = {
  mode: TOURNAMENT_MODE.SINGLE_ELIMINATION,
  rounds: [
    { id: 'qf', name: 'qf', type: 'single-elimination-bracket', data: null },
    { id: 'sf', name: 'sf', type: 'single-elimination-bracket', data: null },
    { id: 'f', name: 'f', type: 'final', data: null },
  ],
  matches: [
    match('qfa', 'qf', 'a', 'b', 'home'),
    match('qfb', 'qf', 'c', 'd', 'home'),
    match('qfc', 'qf', 'e', 'f', 'home'),
    match('qfd', 'qf', 'g', 'h', 'home'),
    match('sfa', 'sf', 'a', 'c', 'home'),
    match('sfb', 'sf', 'e', 'g', 'home'),
    match('fa', 'f', 'a', 'e', null),
  ],
};

const drawKnockout = (layout: BracketDataLayout) =>
  drawMan({
    columnWidth: 200,
    matchHeight: 80,
    roundHeaderHeight: 0,
    columnGap: 50,
    upperLowerGap: 30,
    rowGap: 10,
    path: { width: 1, dashArray: 0, dashOffset: 0 },
    curve: { lineStartingCurveAmount: 10, lineEndingCurveAmount: 10 },
    bracketGrid: createSingleEliminationGrid(createNewBracket(knockout, { layout }), config(layout), COMPONENTS),
  });

const horizontalRuns = (d: string) => {
  const runs: { block: number; start: number; end: number }[] = [];
  const tokens = d.replace(/,/g, ' ').trim().split(/\s+/);
  let inline = 0;
  let block = 0;

  for (let i = 0; i < tokens.length;) {
    const command = tokens[i++];
    const read = () => Number(tokens[i++]);

    if (command === 'M' || command === 'L') {
      const [nextInline, nextBlock] = [read(), read()];

      if (command === 'L' && nextBlock === block) {
        runs.push({ block, start: Math.min(inline, nextInline), end: Math.max(inline, nextInline) });
      }
      [inline, block] = [nextInline, nextBlock];
    } else if (command === 'H') {
      const nextInline = read();

      runs.push({ block, start: Math.min(inline, nextInline), end: Math.max(inline, nextInline) });
      inline = nextInline;
    } else if (command === 'V') {
      block = read();
    } else if (command === 'Q') {
      i += 2;
      [inline, block] = [read(), read()];
    }
  }

  return runs;
};

const overlappingRuns = (svg: string) => {
  const runs = [...svg.matchAll(/ d="([^"]+)"/g)].flatMap((found, pathIndex) =>
    horizontalRuns(found[1] ?? '').map((run) => ({ ...run, pathIndex })),
  );

  return runs.flatMap((a, index) =>
    runs
      .slice(index + 1)
      .filter(
        (b) =>
          a.pathIndex !== b.pathIndex && a.block === b.block && Math.min(a.end, b.end) - Math.max(a.start, b.start) > 0,
      )
      .map((b) => `paths ${a.pathIndex} & ${b.pathIndex} at ${a.block}`),
  );
};

describe('drawMan', () => {
  it.each([BRACKET_DATA_LAYOUT.LEFT_TO_RIGHT, BRACKET_DATA_LAYOUT.MIRRORED])(
    'draws the straight run into a %s merged match once',
    (layout) => {
      expect(overlappingRuns(drawKnockout(layout))).toEqual([]);
    },
  );

  it('lights the shared run into a merged match for the winner of either feeder', () => {
    const svg = drawKnockout(BRACKET_DATA_LAYOUT.LEFT_TO_RIGHT);
    const shared = [...svg.matchAll(/ d="(M [\d.]+ [\d.]+ H [\d.]+)"[^>]* class="([^"]*)"/g)].map((found) => found[2]);

    expect(shared.length).toBe(3);
    expect(shared.every((className) => className?.split(' ').length === 2)).toBe(true);
  });
});
