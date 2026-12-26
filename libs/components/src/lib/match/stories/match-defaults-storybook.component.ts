import { Component, input, ViewEncapsulation } from '@angular/core';
import { BRACKET_DATA_LAYOUT, BracketDataSource, BracketMatchId, createBracket } from '@ethlete/components/bracket';
import { ProvideSurfaceDirective } from '@ethlete/core';
import { BRACKET_DEFAULT_CARDS, BRACKET_IMPORTS, BRACKET_PICK_CARD_IMPORTS, provideBracketConfig } from '../../bracket';
import { BracketMatchNormalizer } from '../../bracket/bracket-card-context';
import { singleEliminationBracketLayout } from '../../bracket/layouts';
import { NormalizedStandingRow, STANDINGS_IMPORTS, STANDINGS_PICK_IMPORTS } from '../../standings';
import { provideMatchDefaults } from '../match-defaults';
import { NormalizedMatch, NormalizedMatchParticipant } from '../match.types';

@Component({
  selector: 'et-sb-match-defaults',
  template: `
    <div
      [etProvideSurface]="surface()"
      class="text-medium flex flex-col gap-8 p-8 font-sans"
      style="background: var(--et-surface-background); color: var(--et-surface-text)"
    >
      <p class="text-small m-0 opacity-60">
        One <code>provideMatchDefaults</code> above the page, no input on any component: the bracket's match and final
        card, the pick card, the table and the pick list draw each crest in its own ratio with the flag on it.
      </p>

      <div class="overflow-x-auto">
        <et-bracket [source]="SOURCE" [matchNormalizer]="NORMALIZER" />
      </div>

      <div class="flex flex-wrap items-start gap-8">
        <div [style.inline-size.px]="250" [style.block-size.px]="75">
          <et-bracket-pick-card [bracketMatch]="BRACKET_MATCH" [normalized]="MATCH" pickedSide="home" />
        </div>

        <div [style.inline-size]="'min(340px, 100%)'">
          <et-standings [rows]="ROWS" />
        </div>

        <div [style.inline-size]="'min(340px, 100%)'">
          <et-standings-pick [participants]="PARTICIPANTS" [advancingCount]="2" />
        </div>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BRACKET_IMPORTS,
    BRACKET_PICK_CARD_IMPORTS,
    STANDINGS_IMPORTS,
    STANDINGS_PICK_IMPORTS,
    ProvideSurfaceDirective,
  ],
  providers: [
    provideMatchDefaults({ emblemFit: 'natural', flagPlacement: 'emblem' }),
    provideBracketConfig({ ...BRACKET_DEFAULT_CARDS, layouts: [singleEliminationBracketLayout()] }),
  ],
})
export class MatchDefaultsStorybookComponent {
  public surface = input('dark');

  protected readonly SOURCE = SOURCE;
  protected readonly NORMALIZER = normalizeMatch;
  protected readonly BRACKET_MATCH = BRACKET_MATCH;
  protected readonly MATCH = MATCH;
  protected readonly ROWS = ROWS;
  protected readonly PARTICIPANTS = PARTICIPANTS;
}

const image = (body: string) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40" viewBox="0 0 60 40">${body}</svg>`,
  );

const country = (config: { code: string; name: string; colors: [string, string, string] }) => ({
  code: config.code,
  name: config.name,
  flag: {
    defaultSrc: image(
      config.colors.map((color, index) => `<path d="M${index * 20} 0h20v40H${index * 20}z" fill="${color}"/>`).join(''),
    ),
  },
});

const participant = (config: {
  id: string;
  name: string;
  code: string;
  fill: string;
  country: NormalizedMatchParticipant['country'];
}): NormalizedMatchParticipant => ({
  id: config.id,
  name: config.name,
  code: config.code,
  subtitle: null,
  emblem: { defaultSrc: image(`<path d="M0 0h60v40H0z" fill="${config.fill}"/><circle cx="30" cy="16" r="9"/>`) },
  country: config.country,
  seed: null,
});

const FRANCE = country({ code: 'FR', name: 'France', colors: ['#0055a4', '#fff', '#ef4135'] });
const ITALY = country({ code: 'IT', name: 'Italy', colors: ['#009246', '#fff', '#ce2b37'] });

const PARTICIPANTS = [
  participant({ id: 'fcb', name: 'FC Berlin', code: 'FCB', fill: '#00ffa1', country: FRANCE }),
  participant({ id: 'neo', name: 'Neon Esports', code: 'NEO', fill: '#00d0ff', country: ITALY }),
  participant({ id: 'rlp', name: 'Rote Löwen Pankow', code: 'RLP', fill: '#ffd000', country: FRANCE }),
  participant({ id: 'haf', name: 'Hafen United', code: 'HAF', fill: '#ff7a00', country: ITALY }),
];

const participantOf = (id: string | null | undefined) => PARTICIPANTS.find((entry) => entry.id === id) ?? null;

const SOURCE: BracketDataSource<null, null> = {
  mode: 'single-elimination',
  rounds: [
    { id: 'semi', name: 'Semi-finals', type: 'single-elimination-bracket', data: null },
    { id: 'final', name: 'Final', type: 'final', data: null },
  ],
  matches: [
    { id: 'semi-1', roundId: 'semi', home: 'fcb', away: 'neo', winner: 'home', status: 'completed', data: null },
    { id: 'semi-2', roundId: 'semi', home: 'rlp', away: 'haf', winner: 'away', status: 'completed', data: null },
    { id: 'final', roundId: 'final', home: 'fcb', away: 'haf', winner: 'home', status: 'completed', data: null },
  ],
};

const normalizeMatch: BracketMatchNormalizer = (match) => ({
  id: match.id,
  status: 'finished',
  startTime: null,
  home: participantOf(match.home?.id),
  away: participantOf(match.away?.id),
  homeScore: match.winnerSide === 'home' ? 2 : 1,
  awayScore: match.winnerSide === 'away' ? 2 : 1,
  resultKind: 'score',
  gameScores: null,
  winnerSide: match.winnerSide,
  label: null,
});

const BRACKET_MATCH = createBracket(SOURCE, { layout: BRACKET_DATA_LAYOUT.LEFT_TO_RIGHT }).matches.getOrThrow(
  'semi-1' as BracketMatchId,
);

const MATCH: NormalizedMatch = {
  id: 'pick',
  status: 'scheduled',
  startTime: null,
  home: participantOf('fcb'),
  away: participantOf('neo'),
  homeScore: null,
  awayScore: null,
  resultKind: 'score',
  gameScores: null,
  winnerSide: null,
  label: null,
};

const ROWS: NormalizedStandingRow[] = PARTICIPANTS.map((entry, index) => ({
  id: entry.id,
  participant: entry,
  position: index + 1,
  played: 3,
  wins: 3 - index,
  ties: 0,
  losses: index,
  difference: 4 - index * 2,
  points: 9 - index * 3,
  form: null,
}));
