import {
  BracketRoundType,
  COMMON_BRACKET_ROUND_TYPE,
  DOUBLE_ELIMINATION_BRACKET_ROUND_TYPE,
  SINGLE_ELIMINATION_BRACKET_ROUND_TYPE,
  SWISS_BRACKET_ROUND_TYPE,
  TOURNAMENT_MODE,
  TournamentMode,
  BracketMatch,
  BracketRuntimeError,
} from '@ethlete/components/bracket';
import { BracketDataSource, BracketMatchSource, BracketRoundSource } from './base';
import {
  EthleteMatchInput,
  EthleteMatchStatusInput,
  NormalizedMatch,
  normalizeEthleteMatch,
  normalizeEthleteMatchStatus,
} from '../../match';
import { BRACKET_ERROR_CODES } from '../bracket-errors';

/** The round kinds of the Ethlete API. */
export type EthleteRoundTypeInput =
  'normal' | 'third_place' | 'final' | 'reverse_final' | 'winner_bracket' | 'loser_bracket';

/** The stage kinds of the Ethlete API, carried on each match as `matchType`. */
export type EthleteStageTypeInput =
  'single_elimination' | 'double_elimination' | 'league' | 'pools' | 'groups' | 'fifa_swiss';

/** The round fields {@link generateBracketDataForEthlete} reads. */
export type EthleteRoundInput = {
  id: string;
  name: string | null;
  type: EthleteRoundTypeInput;
};

/** The match fields {@link generateBracketDataForEthlete} reads. */
export type EthleteBracketMatchInput = {
  id: string;
  home: { id: string } | null;
  away: { id: string } | null;
  winningSide: 'home' | 'away' | null;
  status: EthleteMatchStatusInput | null;
  matchType: EthleteStageTypeInput | null;
};

/** One round with its matches, as the Ethlete API returns a stage. Your own round and match types flow through to the bracket's `data`. */
export type EthleteRoundWithMatchesInput<
  TRound extends EthleteRoundInput = EthleteRoundInput,
  TMatch extends EthleteBracketMatchInput = EthleteBracketMatchInput,
> = {
  round: TRound;
  matches: readonly TMatch[];
};

/**
 * Maps an Ethlete round kind onto a bracket round type. A single elimination `normal` round is the
 * `FINAL` only when `isLastRound` says it has no later round other than a third place one.
 */
export const generateRoundTypeFromEthleteRoundType = (
  type: EthleteRoundTypeInput,
  tournamentMode: TournamentMode,
  isLastRound: boolean,
  // eslint-disable-next-line max-params -- round-type derivation keyed on three independent facts (type, mode, position)
): BracketRoundType => {
  switch (type) {
    case 'normal':
      switch (tournamentMode) {
        case 'single-elimination':
          return isLastRound
            ? COMMON_BRACKET_ROUND_TYPE.FINAL
            : SINGLE_ELIMINATION_BRACKET_ROUND_TYPE.SINGLE_ELIMINATION_BRACKET;
        case 'swiss-with-elimination':
        case 'swiss':
          return SWISS_BRACKET_ROUND_TYPE.SWISS;
        default:
          throw new BracketRuntimeError(
            BRACKET_ERROR_CODES.MODE_UNSUPPORTED,
            `Unsupported tournament mode for a normal type round: ${tournamentMode}`,
          );
      }
    case 'third_place':
      return COMMON_BRACKET_ROUND_TYPE.THIRD_PLACE;
    case 'final':
      return COMMON_BRACKET_ROUND_TYPE.FINAL;
    case 'reverse_final':
      return DOUBLE_ELIMINATION_BRACKET_ROUND_TYPE.REVERSE_FINAL;
    case 'winner_bracket':
      return DOUBLE_ELIMINATION_BRACKET_ROUND_TYPE.UPPER_BRACKET;
    case 'loser_bracket':
      return DOUBLE_ELIMINATION_BRACKET_ROUND_TYPE.LOWER_BRACKET;
  }
};

/** Options for {@link generateBracketDataForEthlete}. */
export type GenerateBracketDataForEthleteOptions = {
  /** The stage's tournament mode. Wins over the mode read from the matches and round types. */
  mode?: TournamentMode;
};

const tournamentModeFromStageType = (matchType: EthleteStageTypeInput): TournamentMode => {
  switch (matchType) {
    case 'fifa_swiss':
      return TOURNAMENT_MODE.SWISS_WITH_ELIMINATION;
    case 'double_elimination':
      return TOURNAMENT_MODE.DOUBLE_ELIMINATION;
    case 'single_elimination':
      return TOURNAMENT_MODE.SINGLE_ELIMINATION;
    default:
      throw new BracketRuntimeError(
        BRACKET_ERROR_CODES.MODE_UNSUPPORTED,
        `Unsupported tournament mode: ${matchType}. Pass { mode } to generateBracketDataForEthlete for a stage the bracket can draw.`,
      );
  }
};

const DOUBLE_ELIMINATION_ROUND_TYPES: readonly EthleteRoundTypeInput[] = [
  'winner_bracket',
  'loser_bracket',
  'reverse_final',
];

/**
 * Reads the tournament mode of a stage: `options.mode` when given, else the `matchType` of the first
 * match that has one, else the round types - `winner_bracket`, `loser_bracket` or `reverse_final` make it
 * double elimination, anything else single elimination. A swiss stage without matches needs `options.mode`.
 */
export const generateTournamentModeFromEthleteRounds = (
  source: readonly EthleteRoundWithMatchesInput[],
  options: GenerateBracketDataForEthleteOptions = {},
): TournamentMode => {
  if (!source.length) {
    throw new BracketRuntimeError(
      BRACKET_ERROR_CODES.SOURCE_EMPTY,
      'No rounds found. Render <et-bracket-skeleton> until the stage has rounds.',
    );
  }

  if (options.mode) return options.mode;

  const stageType = source.flatMap((round) => round.matches).find((match) => match.matchType)?.matchType;

  if (stageType) return tournamentModeFromStageType(stageType);

  return source.some((item) => DOUBLE_ELIMINATION_ROUND_TYPES.includes(item.round.type))
    ? TOURNAMENT_MODE.DOUBLE_ELIMINATION
    : TOURNAMENT_MODE.SINGLE_ELIMINATION;
};

/**
 * Builds a bracket source from an Ethlete stage. A stage published with its rounds but no matches yet
 * draws empty rounds; pass `{ mode }` when the round types cannot tell the mode (a swiss stage before its draw).
 */
export const generateBracketDataForEthlete = <
  TRound extends EthleteRoundInput,
  TMatch extends EthleteBracketMatchInput,
>(
  source: readonly EthleteRoundWithMatchesInput<TRound, TMatch>[],
  options: GenerateBracketDataForEthleteOptions = {},
): BracketDataSource<TRound, TMatch> => {
  const tournamentMode = generateTournamentModeFromEthleteRounds(source, options);

  const bracketData: BracketDataSource<TRound, TMatch> = {
    rounds: [],
    matches: [],
    mode: tournamentMode,
  };

  const roundIds = new Set<string>();
  const matchIds = new Set<string>();

  const lastRound = source.filter((item) => item.round.type !== 'third_place').at(-1);

  for (const currentItem of source) {
    if (roundIds.has(currentItem.round.id)) {
      throw new BracketRuntimeError(
        BRACKET_ERROR_CODES.DUPLICATE_ROUND,
        `Round with id ${currentItem.round.id} already exists in the bracket data.`,
      );
    }

    const roundType = generateRoundTypeFromEthleteRoundType(
      currentItem.round.type,
      tournamentMode,
      currentItem === lastRound,
    );

    const bracketRound: BracketRoundSource<TRound> = {
      type: roundType,
      id: currentItem.round.id,
      data: currentItem.round,
      name: currentItem.round.name || currentItem.round.type,
    };

    roundIds.add(currentItem.round.id);
    bracketData.rounds.push(bracketRound);

    for (const match of currentItem.matches) {
      if (matchIds.has(match.id)) {
        throw new BracketRuntimeError(
          BRACKET_ERROR_CODES.DUPLICATE_MATCH,
          `Match with id ${match.id} already exists in the bracket data.`,
        );
      }

      const bracketMatch: BracketMatchSource<TMatch> = {
        id: match.id,
        data: match,
        roundId: currentItem.round.id,
        home: match.home?.id || null,
        away: match.away?.id || null,
        winner: match.winningSide,
        status: normalizeEthleteMatchStatus(match.status) === 'finished' ? 'completed' : 'pending',
      };

      matchIds.add(match.id);
      bracketData.matches.push(bracketMatch);
    }
  }

  return bracketData;
};

/**
 * The normalizer the bracket's default cards need, for a source built by
 * {@link generateBracketDataForEthlete} - the two halves of the same integration, kept apart because the
 * layout engine has no business knowing what a `MatchListView` is.
 *
 * @example
 * provideBracketConfig({ matchNormalizer: normalizeEthleteBracketMatch });
 */
export const normalizeEthleteBracketMatch = <TRound, TMatch extends EthleteMatchInput>(
  match: BracketMatch<TRound, TMatch>,
): NormalizedMatch => normalizeEthleteMatch(match.data);
