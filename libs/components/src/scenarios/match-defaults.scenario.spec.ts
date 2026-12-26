import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import {
  BRACKET_DATA_LAYOUT,
  BRACKET_DEFAULT_CARDS,
  BRACKET_IMPORTS,
  BRACKET_PICK_CARD_IMPORTS,
  BracketDataSource,
  BracketMatchId,
  BracketMatchNormalizer,
  COMMON_BRACKET_ROUND_TYPE,
  createBracket,
  DEFAULT_MATCH_DEFAULTS,
  MATCH_CARD_IMPORTS,
  MATCH_PARTICIPANT_IMPORTS,
  NormalizedMatch,
  NormalizedMatchParticipant,
  NormalizedStandingRow,
  provideBracketConfig,
  provideMatchDefaults,
  SINGLE_ELIMINATION_BRACKET_ROUND_TYPE,
  singleEliminationBracketLayout,
  STANDINGS_IMPORTS,
  STANDINGS_PICK_IMPORTS,
  TOURNAMENT_MODE,
} from '../index';
import { TEST_COLOR_THEMES } from '../lib/testing/color-themes';
import '../test-helpers';
import { Scenario, useScenario } from './harness';

const team = (id: string): NormalizedMatchParticipant => ({
  id,
  name: `Team ${id}`,
  code: id.toUpperCase(),
  subtitle: null,
  emblem: { defaultSrc: `/${id}.png` },
  country: { code: 'XX', name: 'Country', flag: { defaultSrc: `/${id}-flag.png` } },
  seed: null,
});

const HOME = team('a');
const AWAY = team('b');

const MATCH: NormalizedMatch = {
  id: 'match',
  status: 'scheduled',
  startTime: null,
  home: HOME,
  away: AWAY,
  homeScore: null,
  awayScore: null,
  resultKind: 'score',
  gameScores: null,
  winnerSide: null,
  label: null,
};

const pending = (id: string, roundId: string) => ({
  id,
  roundId,
  home: 'a',
  away: 'b',
  winner: null,
  status: 'pending' as const,
  data: null,
});

const SOURCE: BracketDataSource<null, null> = {
  mode: TOURNAMENT_MODE.SINGLE_ELIMINATION,
  rounds: [
    {
      id: 'semi',
      name: 'Semi finals',
      type: SINGLE_ELIMINATION_BRACKET_ROUND_TYPE.SINGLE_ELIMINATION_BRACKET,
      data: null,
    },
    { id: 'final', name: 'Final', type: COMMON_BRACKET_ROUND_TYPE.FINAL, data: null },
  ],
  matches: [pending('semi-1', 'semi'), pending('semi-2', 'semi'), pending('final-1', 'final')],
};

const FIRST_BRACKET_MATCH = createBracket(SOURCE, { layout: BRACKET_DATA_LAYOUT.LEFT_TO_RIGHT }).matches.getOrThrow(
  'semi-1' as BracketMatchId,
);

const standingRow = (participant: NormalizedMatchParticipant, position: number): NormalizedStandingRow => ({
  id: participant.id,
  participant,
  position,
  played: 3,
  wins: 1,
  ties: 1,
  losses: 1,
  difference: null,
  points: 4,
  form: null,
});

const TEMPLATE = `
  <section class="bracket"><et-bracket [source]="source" [matchNormalizer]="normalizer" /></section>
  <et-bracket-pick-card [bracketMatch]="bracketMatch" [normalized]="match" />
  <et-standings [rows]="rows" />
  <et-standings-pick [participants]="participants" [advancingCount]="1" />
  <et-match-card [match]="match" class="follows" />
  <et-match-card [match]="match" class="pinned" emblemFit="contain" flagPlacement="line" />
  <et-match-participant [participant]="match.home" class="pinned-participant" emblemFit="cover" flagPlacement="line" />
`;

const IMPORTS = [
  BRACKET_IMPORTS,
  BRACKET_PICK_CARD_IMPORTS,
  STANDINGS_IMPORTS,
  STANDINGS_PICK_IMPORTS,
  MATCH_CARD_IMPORTS,
  MATCH_PARTICIPANT_IMPORTS,
];

const BRACKET_CONFIG = provideBracketConfig({
  ...BRACKET_DEFAULT_CARDS,
  layouts: [singleEliminationBracketLayout()],
});

class CompetitionPage {
  source = SOURCE;
  match = MATCH;
  bracketMatch = FIRST_BRACKET_MATCH;
  normalizer: BracketMatchNormalizer = () => MATCH;
  rows = [standingRow(HOME, 1), standingRow(AWAY, 2)];
  participants = [HOME, AWAY];
}

@Component({ selector: 'et-scenario-plain-page', imports: IMPORTS, providers: [BRACKET_CONFIG], template: TEMPLATE })
class PlainPageComponent extends CompetitionPage {}

@Component({
  selector: 'et-scenario-national-page',
  imports: IMPORTS,
  providers: [BRACKET_CONFIG, provideMatchDefaults({ emblemFit: 'natural', flagPlacement: 'emblem' })],
  template: TEMPLATE,
})
class NationalPageComponent extends CompetitionPage {}

const FOLLOWERS = [
  'et-bracket-default-match',
  'et-bracket-default-final-match',
  'et-bracket-pick-card',
  'et-standings',
  'et-standings-pick',
  'et-match-card.follows',
];

describe('match defaults scenarios', () => {
  const scenario = useScenario({ providers: [provideColorThemesWithTailwind4(TEST_COLOR_THEMES)] });

  const render = (s: Scenario, page: typeof PlainPageComponent) => {
    const fixture = TestBed.createComponent(page);

    s.tick();

    return (selector: string) => {
      const emblems = [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
          `${selector} .et-match-participant-emblem`,
        ),
      ];

      expect(emblems.length).toBeGreaterThan(0);

      return [...new Set(emblems.map((emblem) => `${emblem.dataset['fit'] ?? 'contain'}/${'flag' in emblem.dataset}`))];
    };
  };

  it.each(FOLLOWERS)('draws the emblems of %s as the app-wide defaults say', (selector) => {
    expect(render(scenario(), NationalPageComponent)(selector)).toEqual(['natural/true']);
  });

  it.each(FOLLOWERS)('leaves %s as it was without app-wide defaults', (selector) => {
    expect(DEFAULT_MATCH_DEFAULTS).toMatchObject({ emblemFit: 'contain', flagPlacement: 'line' });
    expect(render(scenario(), PlainPageComponent)(selector)).toEqual(['contain/false']);
  });

  it('lets an input on a component win over the app-wide defaults', () => {
    const drawn = render(scenario(), NationalPageComponent);

    expect(drawn('.pinned')).toEqual(['contain/false']);
    expect(drawn('.pinned-participant')).toEqual(['cover/false']);
  });
});
