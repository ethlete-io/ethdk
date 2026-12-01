import { resolveBracketComponents } from './bracket-components';
import { BRACKET_DEFAULT_CARDS } from './bracket-default-cards';
import { createBracketGridConfig, resolveBracketLayoutSettings } from './bracket-grid';
import { BracketLayoutConfig } from './bracket.config';
import {
  MatchParticipantSide,
  SWISS_BRACKET_ROUND_TYPE,
  TOURNAMENT_MODE,
  TournamentMode,
  createBracket,
  generateBracketRoundSwissGroupMaps,
  resolveBracketLayout,
} from '@ethlete/components/bracket';
import { createBracketJourneyParticipants } from './journey-highlight';
import { ET_DUMMY_DATA_SWISS_NO_ELIMINATION } from './stories/dummy-data';
import { BracketDataSource } from './integrations';
import { swissBracketLayout } from './layouts';

type SwissMatchInput = [id: string, home: string, away: string, winner: MatchParticipantSide | null];

const swissSource = (
  rounds: SwissMatchInput[][],
  mode: TournamentMode = TOURNAMENT_MODE.SWISS_WITH_ELIMINATION,
): BracketDataSource<null, null> => ({
  mode,
  rounds: rounds.map((_, index) => ({
    id: `r${index}`,
    type: SWISS_BRACKET_ROUND_TYPE.SWISS,
    name: `Round ${index + 1}`,
    data: null,
  })),
  matches: rounds.flatMap((matches, index) =>
    matches.map(([id, home, away, winner]) => ({
      id,
      roundId: `r${index}`,
      home,
      away,
      winner,
      status: winner ? ('completed' as const) : ('pending' as const),
      data: null,
    })),
  ),
});

// a and c win round 1, a wins round 2 - so round 3 pairs the two 1-1 records and leaves the
// theoretically available 2-0 and 0-2 groups without a match.
const DECIDED_SWISS = swissSource([
  [
    ['r0-m0', 'a', 'b', 'home'],
    ['r0-m1', 'c', 'd', 'home'],
  ],
  [
    ['r1-m0', 'a', 'c', 'home'],
    ['r1-m1', 'b', 'd', 'home'],
  ],
  [['r2-m0', 'c', 'b', null]],
]);

const groupMaps = (source: BracketDataSource<null, null>) => {
  const groups = generateBracketRoundSwissGroupMaps(createBracket(source, { layout: 'left-to-right' }));

  if (!groups) throw new Error('not a swiss source');

  return Array.from(groups.values()).map((round) =>
    Object.fromEntries(Array.from(round.groups.values()).map((group) => [group.id, Array.from(group.matches.keys())])),
  );
};

const swissGrid = (source: BracketDataSource<null, null>, config: BracketLayoutConfig = {}) => {
  const layout = swissBracketLayout();
  const settings = resolveBracketLayoutSettings(config);

  return layout.createGrid(
    createBracket(source, { layout: layout.dataLayout }),
    createBracketGridConfig(settings, layout.dataLayout),
    resolveBracketComponents({
      overrides: {},
      config: BRACKET_DEFAULT_CARDS,
      layout: undefined,
      showsContinueElement: false,
    }),
  );
};

const drawSwiss = (source: BracketDataSource<null, null>, colors: Record<string, string>) => {
  const layout = swissBracketLayout();
  const settings = resolveBracketLayoutSettings({});

  return layout.drawEdges({ grid: swissGrid(source), settings, idPrefix: 'et-bracket-1', colors });
};

describe('swiss grouping', () => {
  it('groups a decided match by the record its participants brought into the round', () => {
    expect(groupMaps(DECIDED_SWISS)).toEqual([
      { '0-0': ['r0-m0', 'r0-m1'] },
      { '1-0': ['r1-m0'], '0-1': ['r1-m1'] },
      { '1-1': ['r2-m0'] },
    ]);
  });

  it('still fills the groups of a source whose matches carry no participants', () => {
    expect(
      groupMaps(
        swissSource([
          [
            ['r0-m0', '', '', null],
            ['r0-m1', '', '', null],
          ],
        ]),
      ),
    ).toEqual([{ '0-0': ['r0-m0', 'r0-m1'] }]);
  });
});

describe('a swiss stage without elimination', () => {
  const STAGE = swissSource(ET_DUMMY_DATA_SWISS_NO_ELIMINATION, TOURNAMENT_MODE.SWISS);

  it('groups every match of all five rounds by its record, up to 4-0 and 0-4', () => {
    const rounds = groupMaps(STAGE);

    expect(rounds.map((groups) => Object.values(groups).flat().length)).toEqual([24, 24, 24, 24, 24]);
    expect(rounds.map((groups) => Object.keys(groups))).toEqual([
      ['0-0'],
      ['1-0', '0-1'],
      ['2-0', '1-1', '0-2'],
      ['3-0', '2-1', '1-2', '0-3'],
      ['4-0', '3-1', '2-2', '1-3', '0-4'],
    ]);
  });

  it('eliminates nobody, also after a third loss', () => {
    const bracket = createBracket(STAGE, { layout: 'left-to-right' });
    const matches = Array.from(bracket.matches.values());

    expect(matches.some((match) => match.home?.isEliminated || match.away?.isEliminated)).toBe(false);
    expect(createBracketJourneyParticipants(bracket).filter((participant) => participant.eliminatedAtMatchId)).toEqual(
      [],
    );
  });

  it('gives no group the one-loss-from-out tone', () => {
    const groups = generateBracketRoundSwissGroupMaps(createBracket(STAGE, { layout: 'left-to-right' }));
    const tones = Array.from(groups?.values() ?? []).flatMap((round) =>
      Array.from(round.groups.values()).map((group) => group.colorType),
    );

    expect(tones).not.toContain('negative');
  });

  it('draws with the swiss layout', () => {
    expect(resolveBracketLayout([swissBracketLayout()], TOURNAMENT_MODE.SWISS).name).toBe('swiss-with-elimination');
  });
});

describe('the swiss grid', () => {
  it('draws the same matches with round headers on and off', () => {
    const matchesOf = (config: BracketLayoutConfig) =>
      swissGrid(DECIDED_SWISS, config)
        .columns.flatMap((column) => column.elements)
        .filter((element) => element.type === 'match')
        .map((element) => element.match.id);

    expect(matchesOf({})).toEqual(['r0-m0', 'r0-m1', 'r1-m0', 'r1-m1', 'r2-m0']);
    expect(matchesOf({ hideRoundHeaders: true })).toEqual(matchesOf({}));
  });

  it('heads every group it draws, so no header is left without a round', () => {
    const elements = swissGrid(DECIDED_SWISS).columns.flatMap((column) => column.elements);
    const headers = elements.filter((element) => element.type === 'header');

    expect(headers.map((header) => header.roundSwissGroup?.id)).toEqual(['0-0', '1-0', '0-1', '1-1']);
    expect(headers.every((header) => !!header.round)).toBe(true);
  });
});

describe('the swiss drawing', () => {
  // The drawing is data the host binds, never markup it parses, so a color carrying a quote is just a
  // color - there is no attribute for it to close.
  it('hands a color through verbatim, however it is written', () => {
    const drawing = drawSwiss(DECIDED_SWISS, { neutral: '#fff" onload="alert(1)', positive: '#0f0' });

    expect(drawing.rects.map((rect) => rect.stroke)).toContain('#fff" onload="alert(1)');
    expect(drawing.gradients.flatMap((gradient) => gradient.stops.map((stop) => stop.color))).toContain(
      '#fff" onload="alert(1)',
    );
  });

  it('names every group border and connector uniquely', () => {
    const drawing = drawSwiss(DECIDED_SWISS, { neutral: '#888', positive: '#0f0' });
    const ids = [...drawing.rects, ...drawing.edges].map((shape) => shape.id);

    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
